/**
 * The day's push bundle (`.context/admin-notices.md`, "Push"): composes the bundled notices counted on
 * the day ledger (`noticePushDays.ts`, `addToBundle`) into one notification and publishes it on the
 * hourly tick (the `publish_push_bundle` job), only when something joined it since its last publish.
 * One per UTC day, under one sequence id, so the apps replace it instead of adding another. Like any
 * push it says only catalog words: each kind's label, the code-defined names and counts.
 */
import { config } from '../config.js'
import { NOTICE_KIND_IDS, NOTICE_KINDS, pushNameLabel, type NoticeKind, type PushPriority } from '../lib/noticeKinds.js'
import type { NtfyPush } from '../lib/ntfy.js'
import { reportRunResult } from '../lib/runUsage.js'
import { pauseInstead, publishPush } from './noticePush.js'
import { claimBundlePublish, releaseBundlePublish, takePushSlot } from './noticePushDays.js'

const DAY_MS = 24 * 60 * 60 * 1000

/** How the bundle's republishes are counted on the day ledger, beside the kinds. */
const BUNDLE_KIND = 'bundle'

const PRIORITIES: readonly PushPriority[] = [1, 2, 3, 4, 5]

/** The stored bundle as counts by kind and name (`''` for none), in catalog order; a kind or count the catalog cannot read is left out. */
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

/** The bundle as one push, or null when it holds nothing the catalog can name. */
export function bundlePush(day: string, bundle: unknown, priority: number): NtfyPush | null {
  const lines = countsOf(bundle).map(([kind, counts]) => lineOf(kind, counts))
  if (lines.length === 0) return null
  return {
    // Named by its day, not "today": yesterday's bundle can still be republished after midnight
    title: `Notices of ${day} (UTC)`,
    message: lines.join('\n'),
    priority: PRIORITIES.find(p => p === priority) ?? 1,
    link: '/admin/notices',
    sequenceId: `actually-relevant-${day}`,
  }
}

/**
 * The hourly tick: for yesterday and today (so what joined in the last hour of a UTC day still goes
 * out after midnight, under its own date), publish the day's bundle when something joined it since
 * its last publish. Each republish takes a slot under the daily cap; one the cap turns away gives its
 * claim back for the next tick, and may send the day's one pause message. Nothing without a topic.
 * The days published; a database error is thrown, for the job's run to fail on.
 */
export async function publishPushBundle(now = new Date()): Promise<string[]> {
  if (!config.notices.push.topic) {
    reportRunResult('Push is not configured: nothing to publish.')
    return []
  }
  const published: string[] = []
  const days = [new Date(now.getTime() - DAY_MS), now].map(d => d.toISOString().slice(0, 10))
  for (const day of days) {
    const claim = await claimBundlePublish(day)
    const push = claim && bundlePush(day, claim.bundle, claim.priority)
    if (!claim || !push) continue
    if (!(await takePushSlot(now, { exempt: false, kind: BUNDLE_KIND }))) {
      await releaseBundlePublish(claim)
      const paused = await pauseInstead(now, BUNDLE_KIND)
      if (paused) await publishPush(paused, BUNDLE_KIND, now)
      continue
    }
    await publishPush(push, BUNDLE_KIND, now)
    published.push(day)
  }
  reportRunResult(published.length > 0 ? `Published the bundle of ${published.join(' and ')} (UTC).` : 'Nothing new to publish.')
  return published
}
