/**
 * The development seed: this site's issue taxonomy, read from the `actually-relevant` starter kit
 * (`kits/actually-relevant/kit.json`), and five disabled job runs, written with upserts so a second
 * run updates the issues in place. `prisma/seed.ts` runs it (`npm run db:seed`, Prisma's
 * `migrations.seed`); `src/test/db/seed.db.test.ts` runs it against the test database, and
 * `npm run typecheck` checks this file against the generated client (`prisma/tsconfig.json`).
 * `npm run db:seed:kit -- actually-relevant` seeds the same issues with every job row instead.
 */
import type { PrismaClient } from '@prisma/client'
import { kitDir, loadKit } from '../src/scripts/kits/kit.js'
import { writeKitIssues } from '../src/scripts/kits/seedKit.js'

interface SeedIssue {
  id: string
  name: string
  slug: string
  description: string
  promptFactors: string
  promptAntifactors: string
  promptRatings: string
  parentId: string | null
  intro: string
  evaluationIntro: string
  evaluationCriteria: string
  makeADifference: string
}

const kit = loadKit(kitDir('actually-relevant'))

const fixedId = (slug: string): string => {
  const id = kit.issues.find(i => i.slug === slug)?.id
  if (!id) throw new Error(`the actually-relevant kit's issue "${slug}" has no id; this site's issues keep fixed ids`)
  return id
}

/** The issues as the rows the seed writes, each parent named by its id. */
export const seedIssues: SeedIssue[] = kit.issues.map(issue => ({
  id: fixedId(issue.slug),
  name: issue.name,
  slug: issue.slug,
  description: issue.description,
  promptFactors: issue.promptFactors,
  promptAntifactors: issue.promptAntifactors,
  promptRatings: issue.promptRatings,
  parentId: issue.parentSlug === null ? null : fixedId(issue.parentSlug),
  intro: issue.intro,
  evaluationIntro: issue.evaluationIntro,
  evaluationCriteria: issue.evaluationCriteria,
  makeADifference: issue.makeADifference,
}))

const SEEDED_JOBS = [
  { jobName: 'crawl_feeds', cronExpression: '0 */6 * * *' },
  { jobName: 'preassess_stories', cronExpression: '0 1,7,13,19 * * *' },
  { jobName: 'assess_stories', cronExpression: '0 9,21 * * *' },
  { jobName: 'select_stories', cronExpression: '0 10 * * *' },
  { jobName: 'publish_stories', cronExpression: '0 11 * * *' },
]

export async function seedDatabase(prisma: PrismaClient): Promise<void> {
  console.log('Seeding database...')

  // Top-level issues first (no parent), then child issues
  await writeKitIssues(prisma, kit.issues, issue => console.log(`  Upserted issue: ${issue.name}${issue.parentSlug ? ' (child)' : ''}`))
  console.log(`Seeded ${kit.issues.length} issues`)

  // Create default job runs (all disabled)
  const jobs = await Promise.all(
    SEEDED_JOBS.map(({ jobName, cronExpression }) =>
      prisma.jobRun.upsert({ where: { jobName }, update: {}, create: { jobName, cronExpression, enabled: false } }),
    ),
  )

  console.log(`Seeded ${jobs.length} job runs`)
  console.log('Seeding complete!')
}
