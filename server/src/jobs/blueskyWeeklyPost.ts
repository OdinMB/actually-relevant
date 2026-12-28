import { createLogger } from '../lib/logger.js'
import { countOf, reportRunResult } from '../lib/runUsage.js'
import { postWeeklyItems } from '../services/blueskyWeekly.js'

const log = createLogger('bluesky_weekly_post')

/**
 * Saturday morning: posts each newsletter issue and podcast episode published in the lookback window to
 * Bluesky, once (services/blueskyWeekly.ts). Seeded disabled, and held back while
 * `BLUESKY_AUTO_POST_ENABLED` is off. Fails, so the job-failure notice fires, when every post it tried
 * failed; a run where at least one went out succeeds, the others logged and named in its summary, as
 * are posts that went out without their record.
 */
export async function runBlueskyWeeklyPost(now: Date = new Date()): Promise<void> {
  const { posted, failed, unrecorded, skipped } = await postWeeklyItems(now)
  log.info({ posted, failed: failed.length, unrecorded: unrecorded.length, skipped }, 'weekly Bluesky posts done')
  if (skipped) {
    reportRunResult(`Nothing posted: ${skipped}`)
    return
  }
  if (posted === 0 && failed.length > 0) throw new Error(`Every weekly Bluesky post failed: ${failed.join('; ')}`)
  if (posted === 0) {
    reportRunResult('Nothing new to post')
    return
  }
  const notes = [
    failed.length > 0 ? `${failed.length} failed` : null,
    unrecorded.length > 0 ? `${unrecorded.length} not recorded (${unrecorded.join('; ')})` : null,
  ].filter(Boolean)
  reportRunResult([`Posted ${countOf(posted, 'item', 'items')}`, ...notes].join(', '))
}
