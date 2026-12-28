/**
 * `npm run db:seed:jobs --prefix server`: creates every job_runs row that does not exist yet, all
 * disabled but `research_stories`, so a new database has a row for each job in JOB_HANDLERS (README,
 * "Fresh Install"). The research step is on by default (owner decision 2026-11-14) and does nothing
 * without TAVILY_API_KEY.
 * An existing row is never changed (`update: {}`), so it is safe to rerun on any database. It has
 * no local-only guard: it writes to whatever DATABASE_URL names.
 */
import 'dotenv/config'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  const jobs = await Promise.all([
    // Intake (jobs/chains.ts): crawl, pre-assess and assess, several times a day, the last an hour
    // before the daily edition. A chain's steps run when it reaches them, never on their own schedules
    prisma.jobRun.upsert({
      where: { jobName: 'intake_chain' },
      update: {},
      create: { jobName: 'intake_chain', cronExpression: '0 4,10,16,22 * * *', enabled: false },
    }),
    // The daily edition: select, research, context, publish. It goes at standard price 4.5 hours
    // after it starts; no step has a time limit
    prisma.jobRun.upsert({
      where: { jobName: 'daily_edition_chain' },
      update: {},
      create: { jobName: 'daily_edition_chain', cronExpression: '0 23 * * *', enabled: false, flexHours: 4.5 },
    }),
    prisma.jobRun.upsert({
      where: { jobName: 'crawl_feeds' },
      update: {},
      create: { jobName: 'crawl_feeds', cronExpression: '0 4,10,16,22 * * *', enabled: false },
    }),
    prisma.jobRun.upsert({
      where: { jobName: 'preassess_stories' },
      update: {},
      create: { jobName: 'preassess_stories', cronExpression: '0 1,7,13,19 * * *', enabled: false },
    }),
    prisma.jobRun.upsert({
      where: { jobName: 'assess_stories' },
      update: {},
      create: { jobName: 'assess_stories', cronExpression: '0 9,21 * * *', enabled: false },
    }),
    prisma.jobRun.upsert({
      where: { jobName: 'select_stories' },
      update: {},
      create: { jobName: 'select_stories', cronExpression: '0 10 * * *', enabled: false },
    }),
    // Enabled: the research step is the norm, the Jobs page its off switch (.context/story-research.md)
    prisma.jobRun.upsert({
      where: { jobName: 'research_stories' },
      update: {},
      create: { jobName: 'research_stories', cronExpression: '15 10 * * *', enabled: true },
    }),
    prisma.jobRun.upsert({
      where: { jobName: 'publish_stories' },
      update: {},
      create: { jobName: 'publish_stories', cronExpression: '0 11 * * *', enabled: false },
    }),
    // Disabled until the owner switches it on, with its $20 spending warning (.context/story-context.md)
    prisma.jobRun.upsert({
      where: { jobName: 'build_story_context' },
      update: {},
      create: { jobName: 'build_story_context', cronExpression: '30 1 * * *', enabled: false },
    }),
    prisma.spendWarning.upsert({
      where: { scope: 'build_story_context' },
      update: {},
      create: { scope: 'build_story_context', levelUsd: 20 },
    }),
    // Disabled, its enabling refused until its passes are wired (.context/research-passes.md)
    prisma.jobRun.upsert({
      where: { jobName: 'research_pass' },
      update: {},
      create: { jobName: 'research_pass', cronExpression: '30 1 * * *', enabled: false },
    }),
    prisma.spendWarning.upsert({
      where: { scope: 'research_pass' },
      update: {},
      create: { scope: 'research_pass', levelUsd: 20 },
    }),
    // Disabled, its enabling refused until its evals meet their bars and research passes are on (.context/overviews.md)
    prisma.jobRun.upsert({
      where: { jobName: 'link_overviews' },
      update: {},
      create: { jobName: 'link_overviews', cronExpression: '30 1 * * *', enabled: false },
    }),
    prisma.spendWarning.upsert({
      where: { scope: 'link_overviews' },
      update: {},
      create: { scope: 'link_overviews', levelUsd: 10 },
    }),
    // Disabled: the owner switches the glossary on (.context/glossary.md)
    prisma.jobRun.upsert({
      where: { jobName: 'build_glossary' },
      update: {},
      create: { jobName: 'build_glossary', cronExpression: '30 1 * * *', enabled: false },
    }),
    prisma.spendWarning.upsert({
      where: { scope: 'build_glossary' },
      update: {},
      create: { scope: 'build_glossary', levelUsd: 10 },
    }),
    prisma.jobRun.upsert({
      where: { jobName: 'social_auto_post' },
      update: {},
      create: { jobName: 'social_auto_post', cronExpression: '30 11 * * *', enabled: false },
    }),
    prisma.jobRun.upsert({
      where: { jobName: 'bluesky_update_metrics' },
      update: {},
      create: { jobName: 'bluesky_update_metrics', cronExpression: '0 */6 * * *', enabled: false },
    }),
    prisma.jobRun.upsert({
      where: { jobName: 'mastodon_update_metrics' },
      update: {},
      create: { jobName: 'mastodon_update_metrics', cronExpression: '0 4 * * *', enabled: false },
    }),
    // Saturday 04:00 UTC: each edition's issue is built, then sent (its steps below have no schedule of their own)
    prisma.jobRun.upsert({
      where: { jobName: 'newsletter_chain' },
      update: {},
      create: { jobName: 'newsletter_chain', cronExpression: '0 4 * * 6', enabled: false },
    }),
    // Friday 02:00 UTC builds both shows' episodes, whose publish steps wait for Saturday 07:00 in Berlin
    prisma.jobRun.upsert({
      where: { jobName: 'podcast_chain' },
      update: {},
      create: { jobName: 'podcast_chain', cronExpression: '0 2 * * 5', enabled: false },
    }),
    prisma.jobRun.upsert({
      where: { jobName: 'generate_newsletter' },
      update: {},
      create: { jobName: 'generate_newsletter', cronExpression: '0 4 * * 6', enabled: false },
    }),
    prisma.jobRun.upsert({
      where: { jobName: 'publish_newsletter' },
      update: {},
      create: { jobName: 'publish_newsletter', cronExpression: '30 4 * * 6', enabled: false },
    }),
    // Actually Uplifting's weekly issue
    prisma.jobRun.upsert({
      where: { jobName: 'generate_uplifting_newsletter' },
      update: {},
      create: { jobName: 'generate_uplifting_newsletter', cronExpression: '10 4 * * 6', enabled: false },
    }),
    prisma.jobRun.upsert({
      where: { jobName: 'publish_uplifting_newsletter' },
      update: {},
      create: { jobName: 'publish_uplifting_newsletter', cronExpression: '40 4 * * 6', enabled: false },
    }),
    // The handler does nothing outside its Friday window
    prisma.jobRun.upsert({
      where: { jobName: 'generate_podcast' },
      update: {},
      create: { jobName: 'generate_podcast', cronExpression: '0 2,6,10,14,18 * * 5', enabled: false },
    }),
    // Held until Saturday 07:00 on Berlin's clock (jobs/jobTimeZones.ts), summer and winter time alike
    prisma.jobRun.upsert({
      where: { jobName: 'publish_podcast' },
      update: {},
      create: { jobName: 'publish_podcast', cronExpression: '0 7 * * 6', enabled: false, notBefore: 'Sat 07:00' },
    }),
    // The Actually Uplifting podcast; enabling either is refused while the show is closed
    prisma.jobRun.upsert({
      where: { jobName: 'generate_uplifting_podcast' },
      update: {},
      create: { jobName: 'generate_uplifting_podcast', cronExpression: '30 2,6,10,14,18 * * 5', enabled: false },
    }),
    prisma.jobRun.upsert({
      where: { jobName: 'publish_uplifting_podcast' },
      update: {},
      create: { jobName: 'publish_uplifting_podcast', cronExpression: '0 7 * * 6', enabled: false, notBefore: 'Sat 07:00' },
    }),
    // Hourly read of Plunk spam complaints and bounces (ADR-0029)
    prisma.jobRun.upsert({
      where: { jobName: 'poll_plunk_activity' },
      update: {},
      create: { jobName: 'poll_plunk_activity', cronExpression: '20 * * * *', enabled: false },
    }),
    // Every ten minutes: sends the confirmation emails of signups queued over the hourly limit
    prisma.jobRun.upsert({
      where: { jobName: 'send_queued_confirmations' },
      update: {},
      create: { jobName: 'send_queued_confirmations', cronExpression: '*/10 * * * *', enabled: false },
    }),
    // Saturday 07:30 UTC, after the newsletter chain and the podcast's Saturday publish: the week's issues and episodes on Bluesky
    prisma.jobRun.upsert({
      where: { jobName: 'bluesky_weekly_post' },
      update: {},
      create: { jobName: 'bluesky_weekly_post', cronExpression: '30 7 * * 6', enabled: false },
    }),
    // Monday 08:00 on Berlin's clock (jobs/jobTimeZones.ts): the owner's weekly push digest of each ended week (services/noticePushDigest.ts)
    prisma.jobRun.upsert({
      where: { jobName: 'publish_push_digest' },
      update: {},
      create: { jobName: 'publish_push_digest', cronExpression: '0 8 * * 1', enabled: true },
    }),
    // Monthly story retention: roll up, then delete old unkept stories (.context/story-retention.md)
    prisma.jobRun.upsert({
      where: { jobName: 'cleanup_old_stories' },
      update: {},
      create: { jobName: 'cleanup_old_stories', cronExpression: '0 3 1 * *', enabled: false },
    }),
  ])

  console.log(`Seeded ${jobs.length} job runs (all disabled but research_stories and publish_push_digest)`)
}

main()
  .catch(e => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
