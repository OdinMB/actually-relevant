/**
 * Structured outputs of the story context prompts (`prompts/storyContext.ts`) and the stored box
 * shape (`context_boxes.sentences` and `.visual`). Format guidance lives in the `.describe()`s
 * (`.context/prompting.md`, "Schema carries format guidance"); each schema is part of its step's
 * prompt version (`CONTEXT_PROMPT_VERSIONS`), so a changed description changes the version.
 * The fact and box checks reuse research's `factCheckSchema` unchanged; the figure and record checks
 * before them have their own (`figureCheckSchema`, `recordCheckSchema`).
 */
import { z } from 'zod'
import { structuredFactFields } from './factFields.js'
import { SOURCE_KINDS } from './research.js'

/** The checklist a story's context is built from (.context/story-context.md, "Slots"). */
export const CONTEXT_SLOTS = ['compared', 'why_now', 'build_up', 'who_affected', 'response', 'next', 'key_term'] as const
export type ContextSlot = (typeof CONTEXT_SLOTS)[number]

/**
 * Whether a stored box's type is a slot. The database's `ContextBoxType` still holds `figures`, the
 * In numbers box written until 2026-11-17, for its stored rows; those are never read back.
 */
export const isContextSlot = (type: string): type is ContextSlot => (CONTEXT_SLOTS as readonly string[]).includes(type)

// The structured fields live in their own module, which research's coverage extraction shares
export { APPROX, CREDITED_KINDS, VALIDITY, structuredFactFields, type Approx, type CreditedKind, type StructuredFact, type Validity } from './factFields.js'

export const structureSchema = z.object({
  facts: z
    .array(z.object({ id: z.string().describe('The id of the fact in <FACTS>, e.g. "S2F3".'), ...structuredFactFields }))
    .describe('One entry for every fact in <FACTS>, in its order.'),
})

export const contextExtractionSchema = z.object({
  usable: z
    .boolean()
    .describe('False when the text states no fact: a paywall or login notice, a cookie, error or index page, a list of links or headlines. True otherwise.'),
  kind: z
    .enum(SOURCE_KINDS)
    .describe(
      'news-report: reporting by a news outlet or agency. analysis: an explanatory or analytical piece. opinion: an editorial, column or commentary. ' +
        "press-release: an organization's own announcement, or a copy of one. official-body: a government, court, international organization or research body publishing its own findings. other: anything else.",
    ),
  outlet: z
    .string()
    .describe(
      'Name of the outlet or body that publishes the page at <URL>, in its own spelling. Empty string when neither the text nor the address shows a name.',
    ),
  facts: z
    .array(
      z.object({
        statement: z
          .string()
          .describe(
            'One fact in one plain English sentence, true to the source: a figure keeps its unit, its scope and its period, and a claim keeps who makes it and how strongly. Your own order and phrasing, never a translation of the supporting sentence.',
          ),
        supportingSentence: z
          .string()
          .describe('The sentence of the source text that states the fact, copied character for character in its original language.'),
        slot: z.enum(CONTEXT_SLOTS).describe('The slot of <WANTED> the fact answers.'),
        ...structuredFactFields,
      }),
    )
    .describe('At most 5 facts that answer an item of <WANTED>, most useful first. Empty when the source answers none or is unusable.'),
})

/**
 * A written box as the box code checks read it (`structuralBoxes`): a card's draft in this shape
 * (`writtenBoxOf`, `schemas/contextCards.ts`). The six-box write that answered in it directly was
 * replaced by the question-driven cards on 2026-11-29; its `apart` group stays for the stored shape.
 */
export interface WrittenBox {
  slot: ContextSlot
  heading: string
  teaser: string
  place: string
  sentences: { text: string; factIds: string[] }[]
  visual: {
    kind: 'none' | 'tiles' | 'bars' | 'line'
    tiles: { label: string; factIds: string[] }[]
    measure: string
    unit: string
    points: { label: string; factId: string }[]
    apart: { measure: string; unit: string; points: { label: string; factId: string }[] } | null
  }
}

export interface BoxesAnswer {
  boxes: WrittenBox[]
}

/**
 * What the figure check answers for one recorded number (`prompts/storyContext.ts`,
 * `buildFigureCheckPrompt`): whether its source gives it. Code applies the rule: only `given`
 * keeps the figure (`services/storyContextFigures.ts`).
 */
export const FIGURE_ANSWERS = ['given', 'computed', 'other-thing', 'not-stated'] as const
export type FigureAnswer = (typeof FIGURE_ANSWERS)[number]

export const figureCheckSchema = z.object({
  figures: z
    .array(
      z.object({
        id: z.string().describe('The id of the figure in <FIGURES>, e.g. "S2F3".'),
        inSource: z
          .enum(FIGURE_ANSWERS)
          .describe(
            'given: SOURCE itself states the number for the thing COUNTS names, as <GIVEN> defines it. Otherwise the one of <NOT_GIVEN> that applies: computed, other-thing or not-stated.',
          ),
      }),
    )
    .describe('One entry for every figure in <FIGURES>, in its order.'),
})

/**
 * What the record check answers for a fact's credit and place (`prompts/storyContext.ts`,
 * `buildRecordCheckPrompt`): whether its source states each as recorded. Code applies the rule: only
 * `stated` keeps the field (`services/storyContextRecordCheck.ts`).
 */
export const CREDIT_ANSWERS = ['stated', 'actor', 'own-voice', 'not-stated'] as const
export type CreditAnswer = (typeof CREDIT_ANSWERS)[number]
export const PLACE_ANSWERS = ['stated', 'other-place', 'not-a-place', 'not-stated'] as const
export type PlaceAnswer = (typeof PLACE_ANSWERS)[number]

export const recordCheckSchema = z.object({
  facts: z
    .array(
      z.object({
        id: z.string().describe('The id of the fact in <FACTS>, e.g. "S2F3".'),
        credited: z
          .enum([...CREDIT_ANSWERS, 'none'])
          .describe('For a fact with CREDITED, the one of <CREDIT> that applies: stated, actor, own-voice or not-stated. none for a fact without CREDITED.'),
        place: z
          .enum([...PLACE_ANSWERS, 'none'])
          .describe('For a fact with PLACE, the one of <PLACE> that applies: stated, other-place, not-a-place or not-stated. none for a fact without PLACE.'),
      }),
    )
    .describe('One entry for every fact in <FACTS>, in its order.'),
})

export type StructureAnswer = z.infer<typeof structureSchema>
export type FigureCheck = z.infer<typeof figureCheckSchema>
export type RecordCheck = z.infer<typeof recordCheckSchema>
export type ContextExtraction = z.infer<typeof contextExtractionSchema>

// ---------------------------------------------------------------------------
// The stored box shape: sentences and visuals cite their run's facts by ref
// ---------------------------------------------------------------------------

export const storedSentencesSchema = z.array(z.object({ text: z.string(), factIds: z.array(z.string()) }))
export type StoredSentence = z.infer<typeof storedSentencesSchema>[number]

const storedPoint = z.object({ label: z.string(), factId: z.string() })
const storedTile = z.object({ label: z.string(), factIds: z.array(z.string()) })

export const storedTilesSchema = z.object({ kind: z.literal('tiles'), tiles: z.array(storedTile) })

export const storedChartSchema = z.object({
  kind: z.enum(['bars', 'line']),
  measure: z.string(),
  unit: z.string(),
  points: z.array(storedPoint),
  apart: z.object({ measure: z.string(), unit: z.string(), points: z.array(storedPoint) }).nullable(),
})

/** `context_boxes.visual`: a validated tiles, bars or line spec, citing fact refs. */
export const storedVisualSchema = z.union([storedTilesSchema, storedChartSchema])

export type StoredTiles = z.infer<typeof storedTilesSchema>
export type StoredChart = z.infer<typeof storedChartSchema>
export type StoredVisual = z.infer<typeof storedVisualSchema>
export type StoredTile = StoredTiles['tiles'][number]
export type StoredPoint = StoredChart['points'][number]

// ---------------------------------------------------------------------------
// The admin's requests (routes/admin/storyContext.ts)
// ---------------------------------------------------------------------------

export const contextHiddenSchema = z.object({ hidden: z.boolean() }).strict()

export const contextBoxUpdateSchema = z
  .object({
    hidden: z.boolean().optional(),
    place: z
      .string()
      .regex(/^(?:[PW][1-9]\d*|section)$/, 'P<n>, W<n> or section')
      .optional(),
  })
  .strict()
  .refine(b => b.hidden !== undefined || b.place !== undefined, 'Give hidden, place or both')
