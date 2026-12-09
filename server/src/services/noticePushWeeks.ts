/**
 * The push week ledger (`notice_push_weeks`, `.context/admin-notices.md`, "Push"): one row per ISO
 * week (UTC, Monday to Sunday, keyed by its Monday) holding that week's bundled notices counted by
 * kind and code-defined name, the highest priority among them, and when the week's digest was claimed
 * for its one publish (`noticePushDigest.ts`). A week no notice joined has no row, so it has no
 * digest. Each add prunes the weeks older than the current one and the 7 before it.
 */
import { Prisma } from '@prisma/client'
import { createLogger } from '../lib/logger.js'
import prisma from '../lib/prisma.js'

const log = createLogger('notice-push')

const DAY_MS = 24 * 60 * 60 * 1000
/** Weeks kept: the current one and the 7 before it, so a digest missed for weeks can still go out. */
const KEEP_WEEKS = 8

/** The database's clock in UTC, as the claim marks are kept; read at the statement, after its row lock. */
const CLOCK_UTC = Prisma.sql`(clock_timestamp() AT TIME ZONE 'UTC')`

/** The Monday (UTC) of the ISO week `now` falls in, as `YYYY-MM-DD`. */
export function weekOf(now: Date): string {
  const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const sinceMonday = (now.getUTCDay() + 6) % 7
  return new Date(midnight - sinceMonday * DAY_MS).toISOString().slice(0, 10)
}

/**
 * Count one bundled notice in the digest of `now`'s week, under its kind and name (`''` without
 * one), and raise the week's priority to `priority` if it is lower; prunes old weeks in the same
 * transaction. Never throws: a notice bundled while the database cannot answer is lost.
 */
export async function addToDigest(now: Date, kind: string, name: string, priority: number): Promise<void> {
  const week = weekOf(now)
  try {
    await prisma.$transaction([
      prisma.$executeRaw`INSERT INTO "notice_push_weeks" ("week") VALUES (${week}::date) ON CONFLICT ("week") DO NOTHING`,
      prisma.$executeRaw`
        UPDATE "notice_push_weeks"
        SET "bundle" = jsonb_set("bundle", ARRAY[${kind}::text],
              COALESCE("bundle" -> ${kind}::text, '{}'::jsonb)
                || jsonb_build_object(${name}::text, COALESCE(("bundle" -> ${kind}::text ->> ${name}::text)::int, 0) + 1)),
            "priority" = GREATEST("priority", ${priority}::int)
        WHERE "week" = ${week}::date`,
      prisma.$executeRaw`DELETE FROM "notice_push_weeks" WHERE "week" <= ${week}::date - ${KEEP_WEEKS * 7}::int`,
    ])
  } catch (err) {
    log.warn({ err, kind }, 'could not add the notice to the weekly digest: it is lost')
  }
}

/** An ended week's digest claimed for its one publish: its counts by kind and name, its priority, and the mark to put back. */
export interface DigestClaim {
  /** The week's Monday (UTC), `YYYY-MM-DD`. */
  week: string
  bundle: unknown
  priority: number
  /** The publish mark this claim wrote, as the database prints it. */
  claimed: string
}

/**
 * Claim the digest of every week that ended before `now`'s week and is not claimed yet, oldest
 * first: normally last week's, after a missed Monday every ended week still kept. A claimed week is
 * never claimed again unless its claim is released. One statement under the row locks, so two
 * processes never claim one week twice; a database error is thrown, for the job's run to fail on.
 */
export async function claimEndedWeeks(now: Date): Promise<DigestClaim[]> {
  const rows = await prisma.$queryRaw<DigestClaim[]>`
    UPDATE "notice_push_weeks" SET "published_at" = ${CLOCK_UTC}
    WHERE "week" < ${weekOf(now)}::date AND "published_at" IS NULL
    RETURNING "week"::text AS week, "bundle", "priority", "published_at"::text AS claimed`
  return rows.sort((a, b) => a.week.localeCompare(b.week))
}

/**
 * Give a claim back when its digest was not sent because the cap turned it away, so the next run
 * claims the week again. Changes nothing once the mark has moved on; best effort.
 */
export async function releaseDigest(claim: DigestClaim): Promise<void> {
  try {
    await prisma.$executeRaw`
      UPDATE "notice_push_weeks" SET "published_at" = NULL
      WHERE "week" = ${claim.week}::date AND "published_at" = ${claim.claimed}::timestamp`
  } catch (err) {
    log.warn({ err }, 'could not release the digest claim')
  }
}
