/**
 * Good news for the owner (`.context/admin-notices.md`, "Push"): the real-reader totals of the
 * good-news kinds and their thresholds, each claimed once. A kind's first `earlyPings` events and its
 * milestones (25, 50, 100, 250, …) each push once, one by one; `services/noticePush.ts` asks here
 * whether an event reached one.
 *
 * The totals come from the data, never from a counter, and leave out every address that has an
 * account here (the owner, editors, viewers): the only test identities the app can recognize. Feedback
 * sent anonymously by the owner, or a signup from an address without an account, still counts.
 */
import { Prisma } from '@prisma/client'
import { NOTICE_KINDS, type GoodNewsKind } from '../lib/noticeKinds.js'
import prisma from '../lib/prisma.js'

type Tx = Prisma.TransactionClient

/** Each good-news kind's total so far, without our own accounts' addresses; a new good-news kind fails the typecheck until it has one. */
const TOTALS: Record<GoodNewsKind, (tx: Tx) => Promise<{ total: number }[]>> = {
  // Confirmed subscribers, each address once
  newsletter_signup: tx => tx.$queryRaw`
    SELECT COUNT(DISTINCT lower(p."email"))::int AS total
    FROM "pending_subscriptions" p
    WHERE p."confirmed_at" IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM "users" u WHERE lower(u."email") = lower(p."email"))`,
  // Every submission, anonymous ones included
  reader_feedback: tx => tx.$queryRaw`
    SELECT COUNT(*)::int AS total
    FROM "feedback" f
    WHERE f."email" IS NULL
       OR NOT EXISTS (SELECT 1 FROM "users" u WHERE lower(u."email") = lower(f."email"))`,
}

/** The milestone ladder above the early pings: 1, 2.5 and 5 times each power of ten (10, 25, 50, 100, 250, …). */
const LADDER_STEPS = [1, 2.5, 5]

/** Every threshold up to `total`, ascending: 1 to `earlyPings`, then the ladder's. */
export function goodNewsThresholds(total: number, earlyPings: number): number[] {
  const thresholds = new Set<number>()
  for (let n = 1; n <= Math.min(earlyPings, total); n++) thresholds.add(n)
  for (let scale = 10; scale <= total; scale *= 10) {
    for (const step of LADDER_STEPS) if (step * scale <= total && step * scale > earlyPings) thresholds.add(step * scale)
  }
  return [...thresholds].sort((a, b) => a - b)
}

/**
 * Whether the event just recorded reached a threshold of its kind no event claimed before: the
 * largest one it claimed (an early ping up to `earlyPings`, else a milestone), or null. One
 * transaction: the kind's real total, then, for a kind with no
 * rows yet, every threshold below it recorded as reached (so the first event after the deploy never
 * fires a milestone crossed long ago, and a new site still pings #1), then every threshold up to the
 * total inserted once under the unique key. Whoever inserts a row pushes it, so two processes crossing
 * one together fire it once; one skipped in a race is claimed with the next and only the largest pings.
 * A database error is thrown.
 */
export async function claimGoodNews(kind: GoodNewsKind): Promise<number | null> {
  const { earlyPings } = NOTICE_KINDS[kind].goodNews
  const reached = await prisma.$transaction(async tx => {
    const total = (await TOTALS[kind](tx))[0]?.total ?? 0
    const thresholds = goodNewsThresholds(total, earlyPings)
    if (thresholds.length === 0) return []
    const started = await tx.$queryRaw<{ started: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM "notice_push_milestones" WHERE "kind" = ${kind}) AS started`
    if (!started[0]?.started) {
      const before = thresholds.filter(t => t < total)
      if (before.length > 0) {
        await tx.$executeRaw`
          INSERT INTO "notice_push_milestones" ("kind", "reached")
          SELECT ${kind}, unnest(${before}::int[]) ON CONFLICT DO NOTHING`
      }
    }
    return tx.$queryRaw<{ reached: number }[]>`
      INSERT INTO "notice_push_milestones" ("kind", "reached")
      SELECT ${kind}, unnest(${thresholds}::int[]) ON CONFLICT DO NOTHING
      RETURNING "reached"`
  })
  return reached.length === 0 ? null : Math.max(...reached.map(r => r.reached))
}

/** Whether an address belongs to one of our own accounts, so its event is left out of the good news. */
export async function isStaffEmail(email: string | null | undefined): Promise<boolean> {
  if (!email) return false
  const rows = await prisma.$queryRaw<{ staff: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM "users" WHERE lower("email") = lower(${email})) AS staff`
  return rows[0]?.staff ?? false
}
