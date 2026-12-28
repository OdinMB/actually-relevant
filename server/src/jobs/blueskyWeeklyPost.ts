import { createLogger } from '../lib/logger.js'
import { countOf, reportRunResult } from '../lib/runUsage.js'
import { postWeeklyItems } from '../services/blueskyWeekly.js'

const log = createLogger('bluesky_weekly_post')

/**
 * Saturday morning: posts each newsletter issue and podcast episode published in the last week to
 * Bluesky, once (services/blueskyWeekly.ts). Seeded disabled. Fails, so the job-failure notice fires,
 * when every post it tried failed; a run where at least one went out succeeds, the others logged.
 */
export async function runBlueskyWeeklyPost(now: Date = new Date()): Promise<void> {
  const { posted, failed } = await postWeeklyItems(now)
  log.info({ posted, failed: failed.length }, 'weekly Bluesky posts done')
  if (posted === 0 && failed.length > 0) throw new Error(`Every weekly Bluesky post failed: ${failed.join('; ')}`)
  const failedNote = failed.length > 0 ? `, ${failed.length} failed` : ''
  reportRunResult(posted === 0 && failed.length === 0 ? 'Nothing new to post' : `Posted ${countOf(posted, 'item', 'items')}${failedNote}`)
}
