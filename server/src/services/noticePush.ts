/**
 * Whether and how an owner alert goes out as a push (`.context/admin-notices.md`, "Push"), the third
 * step of `notify()`: the kind's setting, the claim on the notice (the noise rule), the daily cap,
 * then the ntfy publish. Also the day record behind the cap and the settings page's status (pushes
 * sent today, the last failure) and the test push.
 *
 * Never throws and never waits long (`lib/ntfy.ts` bounds the publish), so `notify()` keeps its
 * contract. A database error falls back on the kind's default, an unclaimed push and an in-process
 * count, so an alert raised while the database is down still reaches the owner.
 */
import { config } from '../config.js'
import { createLogger } from '../lib/logger.js'
import prisma from '../lib/prisma.js'
import { isNoticeKind, kindDefault, severityDefault, type PushPriority, type PushSetting } from '../lib/noticeKinds.js'
import { publishNtfy, type NtfyPush, type PublishResult } from '../lib/ntfy.js'
import { BadRequestError } from '../utils/errors.js'
import { claimNoticePush, type NoticeInput } from './adminNotices.js'
import { pushSettingFor } from './noticePushSettings.js'

const log = createLogger('notice-push')

const DAY_MS = 24 * 60 * 60 * 1000
/** Day rows older than this are pruned with each count. */
const KEEP_DAYS = 30
/** The settings page shows a failure this recent. */
const FAILURE_SHOWN_DAYS = 7

const PAUSED: NtfyPush = {
  title: 'Push paused until tomorrow (UTC)',
  message: `${config.notices.push.dailyCap} pushes went out today, the daily limit. Notices are still recorded on the Notices page; pushes resume at midnight UTC.`,
  severity: 'warning',
  priority: 4,
  link: '/admin/notices',
}

const TEST: NtfyPush = {
  title: 'Test notification',
  message: 'Push notifications from Actually Relevant reach this device.',
  severity: 'info',
  priority: 3,
  link: '/admin/notices/push',
}

/** The UTC day of `now` as `YYYY-MM-DD`. */
function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10)
}

/** The UTC day of `now` as a `@db.Date` value. */
function utcDayDate(now: Date): Date {
  return new Date(`${utcDay(now)}T00:00:00.000Z`)
}

/** The count while the database cannot keep it: per process, reset each UTC day. */
const memory = { day: '', sent: 0 }

/** Test-only: forget the in-process count. */
export function _resetPushMemory(): void {
  memory.day = ''
  memory.sent = 0
}

/** The kind's setting; its default when the database cannot answer, its severity's for a kind outside the catalog. */
async function settingFor({ kind, severity }: NoticeInput): Promise<PushSetting> {
  if (!isNoticeKind(kind)) {
    log.warn({ kind: String(kind) }, 'unknown notice kind: pushing by its severity')
    return severityDefault(severity)
  }
  try {
    return await pushSettingFor(kind)
  } catch (err) {
    log.warn({ err, kind }, 'push settings unavailable: using the default')
    return kindDefault(kind)
  }
}

/** Claim the notice's push; a claim that cannot be made pushes anyway, as without a notice. */
async function claim(noticeId: string): Promise<boolean> {
  try {
    return await claimNoticePush(noticeId, config.notices.push.repushAfterHours)
  } catch (err) {
    log.warn({ err }, 'could not claim the push: pushing unclaimed')
    return true
  }
}

/**
 * Take today's next slot: its number, counting from 1. One upsert, so two processes never share a
 * slot; the same transaction prunes old days. In process memory while the database cannot.
 */
async function takeDailySlot(now: Date): Promise<number> {
  const day = utcDay(now)
  try {
    const [rows] = await prisma.$transaction([
      prisma.$queryRaw<{ sent: number }[]>`
        INSERT INTO "notice_push_days" ("day", "sent") VALUES (${day}::date, 1)
        ON CONFLICT ("day") DO UPDATE SET "sent" = "notice_push_days"."sent" + 1
        RETURNING "sent"`,
      prisma.$executeRaw`DELETE FROM "notice_push_days" WHERE "day" < ${day}::date - ${KEEP_DAYS}::int`,
    ])
    const sent = rows[0]?.sent
    if (sent === undefined) throw new Error('the day count returned no row')
    return sent
  } catch (err) {
    log.warn({ err }, 'push day count unavailable: counting in memory')
    if (memory.day !== day) {
      memory.day = day
      memory.sent = 0
    }
    memory.sent += 1
    return memory.sent
  }
}

/** Log a failed publish and keep its short reason on today's row for the settings page; best effort. */
async function recordFailure(reason: string, kind: string, now: Date): Promise<void> {
  log.warn({ reason, kind }, 'push failed')
  const day = utcDayDate(now)
  try {
    await prisma.noticePushDay.upsert({
      where: { day },
      create: { day, sent: 0, lastFailureAt: now, lastFailure: reason },
      update: { lastFailureAt: now, lastFailure: reason },
    })
  } catch (err) {
    log.warn({ err }, 'could not record the failed push')
  }
}

function noticePush(input: NoticeInput, priority: PushPriority): NtfyPush {
  return { title: input.title, message: input.message, severity: input.severity, priority, link: input.link }
}

/**
 * Push a notice just recorded as `noticeId` (null when recording failed). Without a topic, for a kind
 * switched off, or for a notice pushed within `repushAfterHours` and still unseen, nothing goes out.
 * Past the daily cap, one "paused" push goes out and then nothing until the next UTC day.
 */
export async function pushNotice(input: NoticeInput, noticeId: string | null, now = new Date()): Promise<void> {
  try {
    if (!config.notices.push.topic) return
    const setting = await settingFor(input)
    if (!setting.enabled) return
    if (noticeId && !(await claim(noticeId))) return

    const { dailyCap } = config.notices.push
    const slot = await takeDailySlot(now)
    if (slot > dailyCap + 1) {
      log.debug({ kind: input.kind, slot }, 'push skipped: daily cap reached')
      return
    }
    const result = await publishNtfy(slot <= dailyCap ? noticePush(input, setting.priority) : PAUSED)
    if (!result.ok) await recordFailure(result.reason, input.kind, now)
  } catch (err) {
    log.warn({ err, kind: input.kind }, 'push failed unexpectedly')
  }
}

/** The settings page's test push: past settings, claim and cap; its failure is recorded like any other. */
export async function sendTestPush(now = new Date()): Promise<PublishResult> {
  if (!config.notices.push.topic) throw new BadRequestError('Push is not configured: set NTFY_TOPIC and NTFY_TOKEN on the API service.')
  const result = await publishNtfy(TEST)
  if (!result.ok) await recordFailure(result.reason, 'test', now)
  return result
}

export interface PushStatus {
  /** A topic is set; the topic and token themselves are never returned. */
  configured: boolean
  cap: { sent: number; limit: number }
  lastFailure: { at: Date; reason: string } | null
}

/** Whether push is set up, today's count against the cap, and the newest failure within a week. */
export async function pushStatus(now = new Date()): Promise<PushStatus> {
  const { topic, dailyCap } = config.notices.push
  const [today, failure] = await Promise.all([
    prisma.noticePushDay.findUnique({ where: { day: utcDayDate(now) }, select: { sent: true } }),
    prisma.noticePushDay.findFirst({
      where: { lastFailureAt: { gte: new Date(now.getTime() - FAILURE_SHOWN_DAYS * DAY_MS) } },
      orderBy: { lastFailureAt: 'desc' },
      select: { lastFailureAt: true, lastFailure: true },
    }),
  ])
  return {
    configured: Boolean(topic),
    cap: { sent: Math.min(today?.sent ?? 0, dailyCap), limit: dailyCap },
    lastFailure: failure?.lastFailureAt ? { at: failure.lastFailureAt, reason: failure.lastFailure ?? 'unknown' } : null,
  }
}
