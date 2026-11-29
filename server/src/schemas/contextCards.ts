/**
 * Structured outputs of the question-driven context cards (`prompts/contextCards.ts`,
 * `services/contextCards.ts`; `.context/story-context.md`, "The cards"). The question schema is
 * the same for every card type; the draft schema is built from a type's visuals and limits
 * (`draftSchemaOf`), once per type, so each type's draft version holds its own schema. Format
 * guidance lives in the `.describe()`s (`.context/prompting.md`, "Schema carries format guidance").
 */
import { z } from 'zod'
import type { WrittenBox } from './storyContext.js'

export const questionSchema = z.object({
  ask: z.boolean().describe('True when <CARD> has a question worth asking about <STORY> that <STORY> leaves open. False otherwise.'),
  question: z.string().describe('The one question, in one plain sentence ending in a question mark, specific to this story. Empty string when ask is false.'),
  subject: z.string().describe('The term, body or figure the question is about, as <STORY> names it, in at most 8 words. Empty string when ask is false.'),
  query: z
    .string()
    .describe(
      "A web search query of 4-10 words that would find the answer, as a person would type it, in the subject's own terms. No quotation marks, operators or dates. Empty string when ask is false.",
    ),
  factIds: z.array(z.string()).describe('The ids of the facts in <FACTS> that answer part of the question. Empty when none does or ask is false.'),
})

export type CardQuestionAnswer = z.infer<typeof questionSchema>

/** The visuals a card type may carry (`CardType.visuals`). */
export const CARD_VISUALS = ['tiles', 'bars', 'line'] as const
export type CardVisual = (typeof CARD_VISUALS)[number]

export interface DraftLimits {
  /** Sentences a card at most. */
  sentences: number
  /** Tiles a card at most, where it may carry tiles. */
  tiles: number
}

const citedSentence = z.object({
  text: z.string().describe('One sentence in your own words, plain text, no Markdown and no fact ids in the text.'),
  factIds: z.array(z.string()).describe('The ids of the facts in <FACTS> that state everything the sentence claims.'),
})

const pointSpec = z.object({
  label: z.string().describe('The point\'s label on the chart: a year, a date, a place or a group ("2019", "Lisbon").'),
  factId: z.string().describe('The one fact that gives the value of this point.'),
})

const tileSpec = z.object({
  label: z
    .string()
    .describe(
      "What the number counts that the card's heading does not say, with its place, in at most 8 words. Empty string for the one tile of a card whose heading already says what it counts.",
    ),
  factIds: z.array(z.string()).describe('The facts that give this number: one, or several when sources give it for the same thing.'),
})

/** A card type's draft schema: the card's fields, its visual only of the kinds it may carry (none for a type without visuals). */
export function draftSchemaOf(visuals: readonly CardVisual[], limits: DraftLimits) {
  const base = {
    answered: z
      .boolean()
      .describe('True when the facts in <FACTS> answer <QUESTION>, in full or in its main part. False otherwise: then the card is not written.'),
    heading: z.string().describe('At most 8 words.'),
    teaser: z.string().describe("The phone's one-line note under its paragraph or point: at most 8 words."),
    place: z.string().describe('The id of the story paragraph ("P2") or Why This Matters point ("W1") the card adds most to, or "section".'),
    sentences: z.array(citedSentence).describe(`1-${limits.sentences} sentences.`),
  }
  if (visuals.length === 0) return z.object(base)
  const charts = visuals.filter(v => v !== 'tiles')
  return z.object({
    ...base,
    visual: z.object({
      kind: z.enum(['none', ...visuals]),
      ...(visuals.includes('tiles')
        ? { tiles: z.array(tileSpec).describe(`For tiles: 1-${limits.tiles} tiles, each a current figure. Empty otherwise.`) }
        : {}),
      ...(charts.length > 0
        ? {
            measure: z
              .string()
              .describe('For a chart: what every point measures, with its scope ("households with broadband in Portugal"). Empty string otherwise.'),
            unit: z.string().describe('For a chart: the one unit of every point ("percent"). Empty string otherwise.'),
            points: z
              .array(pointSpec)
              .describe(
                charts.includes('line')
                  ? 'For bars: 2 or more points. For a line: 3 or more points, each at a different date. Empty otherwise.'
                  : 'For bars: 2 or more points. Empty otherwise.',
              ),
          }
        : {}),
    }),
  })
}

/** A card's draft as any type's schema parses it: the visual's fields a type lacks are absent. */
export interface CardDraft {
  answered: boolean
  heading: string
  teaser: string
  place: string
  sentences: { text: string; factIds: string[] }[]
  visual?: {
    kind: string
    tiles?: { label: string; factIds: string[] }[]
    measure?: string
    unit?: string
    points?: { label: string; factId: string }[]
  }
}

/** A draft as the box code checks read a written box (`structuralBoxes`): its slot the type's, a visual it may not carry none. */
export function writtenBoxOf(draft: CardDraft, slot: WrittenBox['slot'], visuals: readonly CardVisual[]): WrittenBox {
  const v = draft.visual
  const kind = v && (visuals as readonly string[]).includes(v.kind) ? (v.kind as CardVisual) : 'none'
  return {
    slot,
    heading: draft.heading,
    teaser: draft.teaser,
    place: draft.place,
    sentences: draft.sentences,
    visual: {
      kind,
      tiles: kind === 'tiles' ? (v?.tiles ?? []) : [],
      measure: kind === 'bars' || kind === 'line' ? (v?.measure ?? '') : '',
      unit: kind === 'bars' || kind === 'line' ? (v?.unit ?? '') : '',
      points: kind === 'bars' || kind === 'line' ? (v?.points ?? []) : [],
      apart: null,
    },
  }
}
