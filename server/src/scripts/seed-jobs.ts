/**
 * `npm run db:seed:jobs --prefix server`: creates every job_runs row that does not exist yet, all
 * disabled but `research_stories` and `publish_push_digest` (the rows: `jobRows.ts`), so a new
 * database has a row for each job in JOB_HANDLERS (README, "Fresh Install").
 * An existing row is never changed (`update: {}`), so it is safe to rerun on any database. It has
 * no local-only guard: it writes to whatever DATABASE_URL names.
 */
import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { seedJobRows } from './jobRows.js'

const prisma = new PrismaClient()

seedJobRows(prisma)
  .then(({ jobs, spendWarnings }) => {
    console.log(`Seeded ${jobs} job runs (all disabled but research_stories and publish_push_digest) and ${spendWarnings} spending warnings`)
  })
  .catch(e => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
