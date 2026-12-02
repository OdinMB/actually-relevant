/**
 * The context card types (`.context/story-context.md`, "The cards"; ADR-0086): each a small
 * declarative definition, registered in `CARD_TYPES`, which the one runner (`runCards`,
 * `contextCards.ts`) takes through question, search, draft and checks without knowing any of them.
 * Adding a type is a definition here and its two prompt blocks in `prompts/contextCards.ts`; the
 * runner, the record and the stored shape do not change. The box a type writes is one of the slots
 * (`ContextSlot`), so the stored rows, the public route and the client read it as they read every
 * box; two types never share a slot (a test holds it), since the run tells a found fact's type by it.
 */
import { COMPARISON_DRAFT, COMPARISON_QUESTION, EXPLAINER_DRAFT, EXPLAINER_QUESTION, type CardPromptType } from '../prompts/contextCards.js'
import { draftSchemaOf, type CardVisual, type DraftLimits } from '../schemas/contextCards.js'
import type { ContextSlot } from '../schemas/storyContext.js'

export interface CardType extends CardPromptType {
  /** The box type the card is stored and served as. */
  slot: ContextSlot
  /** Search hints: whether only the 30 days before the story can answer the question (`recentDays`). */
  search: { recent: boolean }
  /** The visuals the card may carry; none for sentences only. */
  visuals: readonly CardVisual[]
  limits: DraftLimits
  /** The draft's output schema, built from `visuals` and `limits`. */
  schema: ReturnType<typeof draftSchemaOf>
}

/** A card type from its declarative parts, its draft schema built from them. */
export function cardType(t: Omit<CardType, 'schema'>): CardType {
  return { ...t, schema: draftSchemaOf(t.visuals, t.limits) }
}

export const EXPLAINER = cardType({
  name: 'explainer',
  slot: 'key_term',
  question: EXPLAINER_QUESTION,
  draft: EXPLAINER_DRAFT,
  search: { recent: false },
  visuals: [],
  limits: { sentences: 3, tiles: 0 },
})

export const COMPARISON = cardType({
  name: 'comparison',
  slot: 'compared',
  question: COMPARISON_QUESTION,
  draft: COMPARISON_DRAFT,
  search: { recent: false },
  visuals: ['bars', 'line'],
  limits: { sentences: 2, tiles: 0 },
})

/** Every card type, in the order a story's cards are shown. */
export const CARD_TYPES: readonly CardType[] = [EXPLAINER, COMPARISON]
