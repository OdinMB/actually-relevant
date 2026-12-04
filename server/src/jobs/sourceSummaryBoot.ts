/**
 * The source summary backfill at boot (`.context/story-research.md`, "Applying a run"): every story
 * researched before `stories.source_summary` existed gets its summary from its stored version, so the
 * cards, newsletter, RSS and social posts name its sources without anyone running a script after the
 * deploy; so does every story whose summary named only its first three outlets (before 2026-12-04).
 * Idempotent and cheap: only stories with a version and no summary (or a short one) are read, in batches of
 * `BATCH_SIZE`, with no model call; a later boot finds none (or only versions whose sources cannot be
 * read, which stay without one). Never throws: a failure is logged and the next boot tries again.
 * The same work by hand: `npm run migration:backfill-source-summary`.
 */
import prisma from '../lib/prisma.js'
import { createLogger } from '../lib/logger.js'
import { backfillSourceSummaries } from '../scripts/migrations/sourceSummaryBackfill.js'

const log = createLogger('source-summary-boot')

/** Stories read per query. */
export const BATCH_SIZE = 100

export async function backfillSourceSummariesAtBoot(): Promise<void> {
  try {
    const result = await backfillSourceSummaries(prisma, { batchSize: BATCH_SIZE })
    if (result.found === 0) {
      log.debug('no story owes a source summary')
      return
    }
    log.info(result, 'source summaries backfilled')
  } catch (err) {
    log.error({ err }, 'source summary backfill failed; the next start tries again')
  }
}
