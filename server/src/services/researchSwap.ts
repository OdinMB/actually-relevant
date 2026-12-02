/**
 * Which story columns a researched version replaces, and the values an apply writes there and a
 * revert restores (`.context/story-research.md`, "Applying a run"). Pure: `researchWrites.ts` writes,
 * and the admin edit's lock (`storyWrites.ts`) reads the same list.
 *
 * The rating, its calculation and the emotion tag are not among them: a story keeps its own rating
 * whatever the research's re-evaluation gave (owner decision 2026-11-12), and the emotion tag its
 * single-source analysis gave, whatever the write step tagged the text it wrote (owner decision
 * 2026-11-30, ADR-0085). The draft's rating and tag stay in the run, recorded only.
 */
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { writeSchema } from '../schemas/research.js'

/**
 * The parts of a run's draft an apply reads, checked when it is applied: a run's stored result is
 * not parsed again on read, and a draft stored by an older version of the write step may lack one.
 * A draft from before 2026-11-13, its paragraphs lists of cited sentences, fails it too: it was
 * neither written nor checked for our own words, so it is refused as the older format. The emotion
 * tag is kept with the article a research pass's version stores, recorded only, never written to the
 * story; a draft from before 2026-11-14 has none.
 */
export const appliedDraftSchema = writeSchema
  .pick({
    titleLabel: true,
    title: true,
    story: true,
    summary: true,
    whyThisMatters: true,
    caveats: true,
    quote: true,
    quoteAttribution: true,
    quoteSourceId: true,
    marketingBlurb: true,
    emotionTag: true,
  })
  .partial({ emotionTag: true })
export type AppliedDraft = z.infer<typeof appliedDraftSchema>

const text = z.string().nullable()

/**
 * What `stories.pre_research` holds: every swapped column's value before the first apply. Its keys
 * are the swapped columns, `relevanceSummary` among them, which research writes none of. A snapshot
 * taken while applies still swapped the rating also holds `relevance` and `relevanceCalculation`,
 * and one taken while they swapped the emotion tag (2026-11-14 to 2026-11-30, before its migration
 * took the key out) `emotionTag`; reading it drops them, so a revert leaves the rating and the tag
 * alone.
 */
const snapshotSchema = z.object({
  title: text,
  titleLabel: text,
  summary: text,
  quote: text,
  quoteAttribution: text,
  marketingBlurb: text,
  relevanceReasons: text,
  relevanceSummary: text,
  antifactors: text,
})

/** The values of the swapped columns, as an apply writes them or a snapshot holds them. */
export type SwappedValues = z.infer<typeof snapshotSchema>
export type SwappedField = keyof SwappedValues

/** The story columns an applied research run writes, and an admin edit may not change while it is applied. */
export const SWAPPED_FIELDS: readonly SwappedField[] = snapshotSchema.keyof().options

/** A Prisma `select` of the swapped columns. */
export const SWAPPED_SELECT = Object.fromEntries(SWAPPED_FIELDS.map(field => [field, true])) as Record<SwappedField, true>

const orNull = (value: string) => value || null

/** Bullets as the assessment writes them: one Markdown bullet per line. */
const bullets = (items: { text: string }[]) => orNull(items.map(item => `- ${item.text}`).join('\n'))

/** The swapped columns as a run's draft writes them; `relevanceSummary` null, so its readers fall back to the researched text. */
export function researchedValues(draft: AppliedDraft): SwappedValues {
  return {
    title: orNull(draft.title),
    titleLabel: orNull(draft.titleLabel),
    summary: orNull(draft.summary),
    quote: orNull(draft.quote),
    quoteAttribution: orNull(draft.quoteAttribution),
    marketingBlurb: orNull(draft.marketingBlurb),
    relevanceReasons: bullets(draft.whyThisMatters),
    relevanceSummary: null,
    antifactors: bullets(draft.caveats),
  }
}

/** The swapped columns of a story row, for the snapshot. */
export function snapshotOf(story: SwappedValues): SwappedValues {
  return Object.fromEntries(SWAPPED_FIELDS.map(field => [field, story[field]])) as SwappedValues
}

/**
 * The snapshot an apply stores: the story's swapped columns on its first apply; the one already there
 * on a later apply, so a revert always returns to the single-source analysis.
 */
export function snapshotForApply(stored: unknown, story: SwappedValues): unknown {
  return stored ?? snapshotOf(story)
}

/** A stored snapshot read back; null when it is not a whole snapshot. */
export function restoredValues(stored: unknown): SwappedValues | null {
  const parsed = snapshotSchema.safeParse(stored)
  return parsed.success ? parsed.data : null
}

/**
 * A write's condition that the story's snapshot is still the one read: none, or the same value. An
 * apply or a revert made meanwhile then skips the write, which was decided for the other side of the
 * story (a re-assessment, which would clear a researched version an editor applied during its call).
 */
export function sameSnapshot(stored: unknown): Prisma.StoryWhereInput {
  return { preResearch: { equals: stored == null ? Prisma.AnyNull : (stored as Prisma.InputJsonValue) } }
}

/** The swapped columns an edit changes: present in it with a value other than the current one. */
export function swappedEdits(edit: Partial<Record<string, unknown>>, current: SwappedValues): SwappedField[] {
  return SWAPPED_FIELDS.filter(field => edit[field] !== undefined && edit[field] !== current[field])
}
