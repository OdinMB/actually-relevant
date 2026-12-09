/**
 * The weekly push digest (`.context/admin-notices.md`, "Push"): the notices bundled in one ISO week
 * (UTC, Monday to Sunday), counted on the week ledger (`noticePushWeeks.ts`, `addToDigest`), composed
 * into one notification and published once, after the week has ended, by the `publish_push_digest`
 * job on Monday morning. Like any push it says only catalog words: each kind's label, the
 * code-defined names and counts.
 */
import { config } from '../config.js'
import { NOTICE_KIND_IDS, NOTICE_KINDS, pushNameLabel, QUIET_PRIORITY, type NoticeKind } from '../lib/noticeKinds.js'
import type { NtfyPush } from '../lib/ntfy.js'
import { reportRunResult } from '../lib/runUsage.js'
import { pauseInstead, publishPush } from './noticePush.js'
import { takePushSlot } from './noticePushDays.js'
import { claimEndedWeeks, releaseDigest } from './noticePushWeeks.js'

const DAY_MS = 24 * 60 * 60 * 1000

/** How the digest's publishes are counted on the day ledger, beside the kinds. */
const DIGEST_KIND = 'digest'

/** The ISO week starting on `monday` (`YYYY-MM-DD`) as `2026-W49`: the week, and its year, of its Thursday. */
export function isoWeekLabel(monday: string): string {
  const thursday = new Date(Date.parse(`${monday}T00:00:00Z`) + 3 * DAY_MS)
  const year = thursday.getUTCFullYear()
  const week = Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / (7 * DAY_MS)) + 1
  return `${year}-W${String(week).padStart(2, '0')}`
}

/** The stored counts by kind and name (`''` for none), in catalog order; a kind or count the catalog cannot read is left out. */
function countsOf(bundle: unknown): [NoticeKind, [string, number][]][] {
  const stored = bundle !== null && typeof bundle === 'object' ? new Map(Object.entries(bundle)) : new Map<string, unknown>()
  return NOTICE_KIND_IDS.flatMap((kind): [NoticeKind, [string, number][]][] => {
    const names: unknown = stored.get(kind)
    if (names === null || typeof names !== 'object') return []
    const counts = Object.entries(names).filter((entry): entry is [string, number] => Number.isInteger(entry[1]) && entry[1] > 0)
    return counts.length > 0 ? [[kind, counts]] : []
  })
}

/** "Job failed: 3 (Crawl Feeds 2, other 1)": the kind's label and total, split by name where it has names. */
function lineOf(kind: NoticeKind, counts: [string, number][]): string {
  const total = counts.reduce((sum, [, n]) => sum + n, 0)
  const named = counts.filter(([name]) => name !== '')
  if (named.length === 0) return `${NOTICE_KINDS[kind].label}: ${total}`
  const parts = counts.map(([name, n]) => `${pushNameLabel(name) ?? 'other'} ${n}`)
  return `${NOTICE_KINDS[kind].label}: ${total} (${parts.join(', ')})`
}

/** The week's digest as one push, at the highest priority among its notices (1 or 2), or null when it holds nothing the catalog can name. */
export function digestPush(week: string, bundle: unknown, priority: number): NtfyPush | null {
  const lines = countsOf(bundle).map(([kind, counts]) => lineOf(kind, counts))
  if (lines.length === 0) return null
  return {
    title: `Notices of the week of ${week}`,
    message: lines.join('\n'),
    priority: priority >= QUIET_PRIORITY ? QUIET_PRIORITY : 1,
    link: '/admin/notices',
    sequenceId: `actually-relevant-week-${isoWeekLabel(week)}`,
  }
}

/**
 * The Monday run: claim each ended week's digest that has not gone out (normally last week's; after
 * a missed Monday, every ended week still kept), oldest first, and publish it once. Each publish takes
 * a slot under that day's cap; a digest the cap turns away gives its claim back for the next run, and
 * may send the day's one pause message. A failed publish keeps its claim and is recorded for the
 * settings page. A week with nothing the catalog can name is claimed and sends nothing. Nothing
 * without a topic. The weeks published (`2026-W49`); a database error is thrown, for the job's run to fail on.
 */
export async function publishPushDigest(now = new Date()): Promise<string[]> {
  if (!config.notices.push.topic) {
    reportRunResult('Push is not configured: nothing to publish.')
    return []
  }
  const published: string[] = []
  const failed: string[] = []
  for (const claim of await claimEndedWeeks(now)) {
    const push = digestPush(claim.week, claim.bundle, claim.priority)
    if (!push) continue
    if (!(await takePushSlot(now, { exempt: false, kind: DIGEST_KIND }))) {
      await releaseDigest(claim)
      const paused = await pauseInstead(now, DIGEST_KIND)
      if (paused) await publishPush(paused, DIGEST_KIND, now)
      continue
    }
    const result = await publishPush(push, DIGEST_KIND, now)
    ;(result.ok ? published : failed).push(isoWeekLabel(claim.week))
  }
  const parts = [
    published.length > 0 ? `Published the digest of ${published.join(', ')}.` : 'No digest to publish.',
    ...(failed.length > 0 ? [`The publish failed for ${failed.join(', ')} and is not retried.`] : []),
  ]
  reportRunResult(parts.join(' '))
  return published
}
