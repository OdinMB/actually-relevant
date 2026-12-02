/**
 * Backfill `stories.source_summary` for stories researched before the column existed
 * (`.context/public-website.md`, "Sources on story cards"). No model call; idempotent.
 *
 * Usage:
 *   npm run migration:backfill-source-summary --prefix server         # writes
 *   npm run migration:backfill-source-summary:test --prefix server    # counts only, no writes
 */
import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { backfillSourceSummaries } from './sourceSummaryBackfill.js'

const dryRun = process.argv.includes('--test')
const prisma = new PrismaClient()

backfillSourceSummaries(prisma, { dryRun })
  .then(r => {
    console.log(`${dryRun ? 'Test mode, no writes. ' : ''}Researched stories without a summary: ${r.found}; written: ${r.written}; unreadable: ${r.unreadable}`)
  })
  .catch(err => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
