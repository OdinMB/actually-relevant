/**
 * Jobs whose cron expression is read on a fixed time zone's clock rather than the server's own
 * (UTC on Render). A job not listed here runs on the server's clock.
 */
import { config } from '../config.js'
import { PUBLISH_PODCAST_JOB, PUBLISH_UPLIFTING_PODCAST_JOB } from '../services/podcastEdition.js'

const JOB_TIME_ZONES: Readonly<Record<string, string>> = {
  [PUBLISH_PODCAST_JOB]: config.podcast.publishTimeZone,
  [PUBLISH_UPLIFTING_PODCAST_JOB]: config.podcast.publishTimeZone,
  publish_push_digest: config.notices.push.digestTimeZone,
}

/** The IANA zone the job's cron expression is read in, or null for the server's own. */
export function jobTimeZone(jobName: string): string | null {
  return JOB_TIME_ZONES[jobName] ?? null
}
