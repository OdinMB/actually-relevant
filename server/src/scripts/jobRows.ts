/**
 * The job_runs row each job gets on a new database, and the spending warnings beside them: all
 * disabled but `research_stories` (owner decision 2026-11-14; it does nothing without
 * TAVILY_API_KEY) and `publish_push_digest`. `npm run db:seed:jobs` writes them (`seed-jobs.ts`), and
 * so does seeding a starter kit (`kits/index.ts`). An existing row is never changed (`update: {}`), so
 * writing them is safe on any database.
 */
import type { Prisma } from '@prisma/client'

type JobRowSeed = Pick<Prisma.JobRunUncheckedCreateInput, 'jobName' | 'cronExpression' | 'enabled' | 'flexHours' | 'notBefore'>

export const JOB_ROWS: JobRowSeed[] = [
  // Intake (jobs/chains.ts): crawl, pre-assess and assess, several times a day, the last an hour
  // before the daily edition. A chain's steps run when it reaches them, never on their own schedules
  { jobName: 'intake_chain', cronExpression: '0 4,10,16,22 * * *', enabled: false },
  // The daily edition: select, research, context, publish. It goes at standard price 4.5 hours
  // after it starts; no step has a time limit
  { jobName: 'daily_edition_chain', cronExpression: '0 23 * * *', enabled: false, flexHours: 4.5 },
  { jobName: 'crawl_feeds', cronExpression: '0 4,10,16,22 * * *', enabled: false },
  { jobName: 'preassess_stories', cronExpression: '0 1,7,13,19 * * *', enabled: false },
  { jobName: 'assess_stories', cronExpression: '0 9,21 * * *', enabled: false },
  { jobName: 'select_stories', cronExpression: '0 10 * * *', enabled: false },
  // Enabled: the research step is the norm, the Jobs page its off switch (.context/story-research.md)
  { jobName: 'research_stories', cronExpression: '15 10 * * *', enabled: true },
  { jobName: 'publish_stories', cronExpression: '0 11 * * *', enabled: false },
  // Disabled until the owner switches it on, with its $20 spending warning (.context/story-context.md)
  { jobName: 'build_story_context', cronExpression: '30 1 * * *', enabled: false },
  // Disabled, its enabling refused until its passes are wired (.context/research-passes.md)
  { jobName: 'research_pass', cronExpression: '30 1 * * *', enabled: false },
  // Disabled, its enabling refused until its evals meet their bars and research passes are on (.context/overviews.md)
  { jobName: 'link_overviews', cronExpression: '30 1 * * *', enabled: false },
  // Disabled: the owner switches the glossary on (.context/glossary.md)
  { jobName: 'build_glossary', cronExpression: '30 1 * * *', enabled: false },
  { jobName: 'social_auto_post', cronExpression: '30 11 * * *', enabled: false },
  { jobName: 'bluesky_update_metrics', cronExpression: '0 */6 * * *', enabled: false },
  { jobName: 'mastodon_update_metrics', cronExpression: '0 4 * * *', enabled: false },
  // Saturday 04:00 UTC: each edition's issue is built, then sent (its steps below have no schedule of their own)
  { jobName: 'newsletter_chain', cronExpression: '0 4 * * 6', enabled: false },
  // Friday 02:00 UTC builds both shows' episodes, whose publish steps wait for Saturday 07:00 in Berlin
  { jobName: 'podcast_chain', cronExpression: '0 2 * * 5', enabled: false },
  { jobName: 'generate_newsletter', cronExpression: '0 4 * * 6', enabled: false },
  { jobName: 'publish_newsletter', cronExpression: '30 4 * * 6', enabled: false },
  // Actually Uplifting's weekly issue
  { jobName: 'generate_uplifting_newsletter', cronExpression: '10 4 * * 6', enabled: false },
  { jobName: 'publish_uplifting_newsletter', cronExpression: '40 4 * * 6', enabled: false },
  // The handler does nothing outside its Friday window
  { jobName: 'generate_podcast', cronExpression: '0 2,6,10,14,18 * * 5', enabled: false },
  // Held until Saturday 07:00 on Berlin's clock (jobs/jobTimeZones.ts), summer and winter time alike
  { jobName: 'publish_podcast', cronExpression: '0 7 * * 6', enabled: false, notBefore: 'Sat 07:00' },
  // The Actually Uplifting podcast; enabling either is refused while the show is closed
  { jobName: 'generate_uplifting_podcast', cronExpression: '30 2,6,10,14,18 * * 5', enabled: false },
  { jobName: 'publish_uplifting_podcast', cronExpression: '0 7 * * 6', enabled: false, notBefore: 'Sat 07:00' },
  // Hourly read of Plunk spam complaints and bounces (ADR-0029)
  { jobName: 'poll_plunk_activity', cronExpression: '20 * * * *', enabled: false },
  // Every ten minutes: sends the confirmation emails of signups queued over the hourly limit
  { jobName: 'send_queued_confirmations', cronExpression: '*/10 * * * *', enabled: false },
  // Saturday 07:30 UTC, after the newsletter chain and the podcast's Saturday publish: the week's issues and episodes on Bluesky
  { jobName: 'bluesky_weekly_post', cronExpression: '30 7 * * 6', enabled: false },
  // Monday 08:00 on Berlin's clock (jobs/jobTimeZones.ts): the owner's weekly push digest of each ended week (services/noticePushDigest.ts)
  { jobName: 'publish_push_digest', cronExpression: '0 8 * * 1', enabled: true },
  // Monthly story retention: roll up, then delete old unkept stories (.context/story-retention.md)
  { jobName: 'cleanup_old_stories', cronExpression: '0 3 1 * *', enabled: false },
]

/** The spending warnings of the steps that have one (`.context/scheduler.md`, "Spending"). */
export const SPEND_WARNINGS: { scope: string; levelUsd: number }[] = [
  { scope: 'build_story_context', levelUsd: 20 },
  { scope: 'research_pass', levelUsd: 20 },
  { scope: 'link_overviews', levelUsd: 10 },
  { scope: 'build_glossary', levelUsd: 10 },
]

/** Creates every job row and spending warning that does not exist yet; changes none that does. */
export async function seedJobRows(db: Prisma.TransactionClient): Promise<{ jobs: number; spendWarnings: number }> {
  const [jobs, warnings] = await Promise.all([
    Promise.all(JOB_ROWS.map(row => db.jobRun.upsert({ where: { jobName: row.jobName }, update: {}, create: row }))),
    Promise.all(SPEND_WARNINGS.map(warning => db.spendWarning.upsert({ where: { scope: warning.scope }, update: {}, create: warning }))),
  ])
  return { jobs: jobs.length, spendWarnings: warnings.length }
}
