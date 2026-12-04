/**
 * The source summary of every story researched before `stories.source_summary` existed
 * (`services/storySources.ts`): read from its stored version, written by raw SQL so the story's
 * `updated_at` stays as it was (an editor's or a pass's fenced write in flight is not refused for it).
 * Also every summary stored before each outlet was kept (2026-12-04: it named the first three only),
 * so cards can show an icon per outlet. Idempotent: only stories with a version and no summary, or a
 * summary naming fewer outlets than it counts, are read, so a second run finds none.
 */
import { Prisma, type PrismaClient } from '@prisma/client'
import { sourceSummaryColumn } from '../../services/storySources.js'

export interface BackfillResult {
  /** Stories with a version and no summary. */
  found: number
  /** Summaries written (none in a dry run). */
  written: number
  /** Versions whose sources could not be read, left without a summary. */
  unreadable: number
}

export async function backfillSourceSummaries(client: PrismaClient, { dryRun = false, batchSize = 200 } = {}): Promise<BackfillResult> {
  const result: BackfillResult = { found: 0, written: 0, unreadable: 0 }
  let after = ''
  for (;;) {
    const rows = await client.$queryRaw<{ id: string; research: unknown; summary: unknown }[]>`
      SELECT id, research, source_summary AS summary FROM stories
      WHERE research IS NOT NULL AND id > ${after}
        AND (source_summary IS NULL
          OR jsonb_array_length(source_summary->'outlets') < (source_summary->>'count')::int)
      ORDER BY id LIMIT ${batchSize}`
    if (rows.length === 0) return result
    after = rows[rows.length - 1]!.id
    result.found += rows.length
    for (const row of rows) {
      const summary = sourceSummaryColumn(row.research)
      if (summary === Prisma.DbNull) {
        result.unreadable++
        continue
      }
      if (dryRun) continue
      // Written only while the version and the summary are still the ones read
      result.written += await client.$executeRaw`
        UPDATE stories SET source_summary = ${JSON.stringify(summary)}::jsonb
        WHERE id = ${row.id} AND research = ${JSON.stringify(row.research)}::jsonb
          AND source_summary IS NOT DISTINCT FROM ${row.summary === null ? null : JSON.stringify(row.summary)}::jsonb`
    }
  }
}
