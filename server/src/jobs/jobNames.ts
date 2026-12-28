/**
 * Every scheduled job's name, in pipeline order: the order the boot catch-up runs overdue jobs in
 * (`handlers.ts`, `JOB_PIPELINE_ORDER`), each stage before the stages that consume its output, and the
 * admin's order (client/src/lib/constants.ts; the server does not import shared/). Also the one list
 * of job names a push may name (`lib/noticeKinds.ts`). `jobRegistry.test.ts` holds it to the handlers.
 */
export const JOB_NAMES = [
  'intake_chain',
  'crawl_feeds',
  'preassess_stories',
  'assess_stories',
  'daily_edition_chain',
  'select_stories',
  'research_stories',
  'publish_stories',
  'build_story_context',
  'research_pass',
  'link_overviews',
  'build_glossary',
  'social_auto_post',
  'bluesky_update_metrics',
  'mastodon_update_metrics',
  'newsletter_chain',
  'generate_newsletter',
  'publish_newsletter',
  'generate_uplifting_newsletter',
  'publish_uplifting_newsletter',
  'podcast_chain',
  'generate_podcast',
  'generate_uplifting_podcast',
  'publish_podcast',
  'publish_uplifting_podcast',
  'bluesky_weekly_post',
  'poll_plunk_activity',
  'send_queued_confirmations',
  'publish_push_digest',
  'cleanup_old_stories',
] as const

export type JobName = (typeof JOB_NAMES)[number]

const KNOWN: ReadonlySet<string> = new Set(JOB_NAMES)

export function isJobName(value: unknown): value is JobName {
  return typeof value === 'string' && KNOWN.has(value)
}

/** A job's name for a push fill: a job the server knows, else none, so the push says only "Job failed". */
export const jobNameFill = (jobName: string): { name?: JobName } => (isJobName(jobName) ? { name: jobName } : {})
