/**
 * The push day ledger (`notice_push_days`, `.context/admin-notices.md`, "Push"): one row per UTC day
 * holding the pushes sent against the daily cap, the same pushes by kind (`kind_sent`), which a kind
 * with its own smaller cap (`config.notices.push.kindDailyCaps`) is held to, whether the one "paused"
 * message went out, and the day's last failure for the settings page. Rows older than 30 days are
 * pruned with each count. The weekly digest's notices are counted on the week ledger
 * (`noticePushWeeks.ts`); its publish takes a slot here like any push.
 *
 * While the database cannot answer, a per-process count follows the same rules, so an alert raised
 * during an outage still has a cap. Nothing here throws but `readPushDay`, the settings page's read.
 */
import { config } from '../config.js'
import { createLogger } from '../lib/logger.js'
import prisma from '../lib/prisma.js'

const log = createLogger('notice-push')

const DAY_MS = 24 * 60 * 60 * 1000
/** Day rows older than this are pruned with each count. */
const KEEP_DAYS = 30
/** The settings page shows a failure this recent. */
const FAILURE_SHOWN_DAYS = 7

/** What a push asks of the cap: exempt ones (priority 3 and above) are never turned away, some kinds have their own. */
export interface SlotRequest {
  exempt: boolean
  /** The notice's kind, counted in the day's `kind_sent`; `digest` for the weekly digest's publish. */
  kind: string
}

/** The UTC day of `now` as `YYYY-MM-DD`. */
function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10)
}

/** The UTC day of `now` as a `@db.Date` value. */
function utcDayDate(now: Date): Date {
  return new Date(`${utcDay(now)}T00:00:00.000Z`)
}

/**
 * The most pushes of a kind a day grants short of an exempt slot: its own cap, else the shared one
 * (a kind's count never passes the day's, so that bound adds nothing).
 */
function kindLimit(kind: string): number {
  const caps: Readonly<Partial<Record<string, number>>> = config.notices.push.kindDailyCaps
  return (Object.hasOwn(caps, kind) ? caps[kind] : undefined) ?? config.notices.push.dailyCap
}

interface MemoryDay {
  day: string
  sent: number
  kindSent: Map<string, number>
  pauseSent: boolean
}

const freshDay = (day: string): MemoryDay => ({ day, sent: 0, kindSent: new Map(), pauseSent: false })

/** The count while the database cannot keep it: per process, reset each UTC day. */
let memory = freshDay('')

/** Test-only: forget the in-process count. */
export function _resetPushMemory(): void {
  memory = freshDay('')
}

function memoryToday(day: string): MemoryDay {
  if (memory.day !== day) memory = freshDay(day)
  return memory
}

/** The cap's rule for the memory count; `takePushSlot`'s update states the same rule in SQL. */
function admits(today: MemoryDay, { exempt, kind }: SlotRequest): boolean {
  return exempt || (today.sent < config.notices.push.dailyCap && (today.kindSent.get(kind) ?? 0) < kindLimit(kind))
}

/**
 * Take a slot in today's count for one push: true when the push may go out. An exempt push always
 * gets one, even past the cap; a kind with its own cap only while under both; any other push while
 * under the daily cap. A refused push takes nothing. One conditional update under the row lock, so
 * two processes never both take the last slot, of the day or of a kind; the same transaction prunes
 * old days.
 */
export async function takePushSlot(now: Date, request: SlotRequest): Promise<boolean> {
  const day = utcDay(now)
  const { kind, exempt } = request
  try {
    const [, taken] = await prisma.$transaction([
      prisma.$executeRaw`INSERT INTO "notice_push_days" ("day") VALUES (${day}::date) ON CONFLICT ("day") DO NOTHING`,
      prisma.$queryRaw<{ sent: number }[]>`
        UPDATE "notice_push_days"
        SET "sent" = "sent" + 1,
            "kind_sent" = jsonb_set("kind_sent", ARRAY[${kind}::text], to_jsonb(COALESCE(("kind_sent" ->> ${kind}::text)::int, 0) + 1))
        WHERE "day" = ${day}::date
          AND (${exempt}::boolean
               OR ("sent" < ${config.notices.push.dailyCap}::int
                   AND COALESCE(("kind_sent" ->> ${kind}::text)::int, 0) < ${kindLimit(kind)}::int))
        RETURNING "sent"`,
      prisma.$executeRaw`DELETE FROM "notice_push_days" WHERE "day" < ${day}::date - ${KEEP_DAYS}::int`,
    ])
    return taken.length > 0
  } catch (err) {
    log.warn({ err }, 'push day count unavailable: counting in memory')
    const today = memoryToday(day)
    if (!admits(today, request)) return false
    today.sent += 1
    today.kindSent.set(kind, (today.kindSent.get(kind) ?? 0) + 1)
    return true
  }
}

/**
 * Claim today's one "paused" message: true for the first caller once the daily cap is full, false
 * after that and while the cap still has room (a push turned away by its kind's own cap pauses
 * nothing else).
 */
export async function claimPushPause(now: Date): Promise<boolean> {
  const day = utcDay(now)
  try {
    const claimed = await prisma.$queryRaw<{ day: Date }[]>`
      UPDATE "notice_push_days" SET "pause_sent" = true
      WHERE "day" = ${day}::date AND NOT "pause_sent" AND "sent" >= ${config.notices.push.dailyCap}::int
      RETURNING "day"`
    return claimed.length > 0
  } catch (err) {
    log.warn({ err }, 'push day record unavailable: pausing in memory')
    const today = memoryToday(day)
    if (today.pauseSent || today.sent < config.notices.push.dailyCap) return false
    today.pauseSent = true
    return true
  }
}

/** Keep a failed publish's short reason on today's row for the settings page; best effort. */
export async function recordPushFailure(reason: string, now: Date): Promise<void> {
  const day = utcDayDate(now)
  try {
    await prisma.noticePushDay.upsert({
      where: { day },
      create: { day, lastFailureAt: now, lastFailure: reason },
      update: { lastFailureAt: now, lastFailure: reason },
    })
  } catch (err) {
    log.warn({ err }, 'could not record the failed push')
  }
}

export interface PushDay {
  /** Pushes sent today; past the cap only by exempt ones (priority 3 and above). */
  sent: number
  lastFailure: { at: Date; reason: string } | null
}

/** Today's count and the newest failure within a week. A database error is thrown. */
export async function readPushDay(now: Date): Promise<PushDay> {
  const [today, failure] = await Promise.all([
    prisma.noticePushDay.findUnique({ where: { day: utcDayDate(now) }, select: { sent: true } }),
    prisma.noticePushDay.findFirst({
      where: { lastFailureAt: { gte: new Date(now.getTime() - FAILURE_SHOWN_DAYS * DAY_MS) } },
      orderBy: { lastFailureAt: 'desc' },
      select: { lastFailureAt: true, lastFailure: true },
    }),
  ])
  return {
    sent: today?.sent ?? 0,
    lastFailure: failure?.lastFailureAt ? { at: failure.lastFailureAt, reason: failure.lastFailure ?? 'unknown' } : null,
  }
}
