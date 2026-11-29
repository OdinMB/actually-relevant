/**
 * The record check before the fact check (2026-11-29; `.context/story-context.md`, "What one story
 * goes through"), built as the figure check is (`storyContextFigures.ts`): which facts carry a credit
 * or a place, how each is put to the model in batches, and the answers applied. The model answers
 * whether each field's source states it (`CREDIT_ANSWERS`, `PLACE_ANSWERS`); code applies the rule:
 * only `stated` keeps the field, a field the answer leaves out is blanked too, and the fact stays with
 * everything else. The fact check judges every field of a fact's record as a claim, so a credit or a
 * place its support does not give rejected the whole fact before. A call that gives no answer throws
 * out of `ask`, so the caller handles it as it does the fact check's. Pure: the call is injected
 * (`checkFacts`, `storyContextPipeline.ts`).
 */
import { config } from '../config.js'
import { chunks } from '../lib/chunks.js'
import type { RecordItem } from '../prompts/storyContext.js'
import { fieldText } from '../schemas/factFields.js'
import type { CreditAnswer, PlaceAnswer, RecordCheck } from '../schemas/storyContext.js'
import { sourceWords, type ContextFactData } from './storyContextChecks.js'

export type RecordField = 'credited' | 'place'

/** What blanking each field sets: a credit goes with its kind. */
export const FIELD_BLANKS = {
  credited: { credited: '', creditedKind: null },
  place: { place: '' },
} as const satisfies Record<RecordField, Partial<ContextFactData>>

/** A field the record check blanked, as the run's record keeps it. */
export interface BlankedField {
  ref: string
  field: RecordField
  /** What the field held. */
  value: string
  /** The model's answer, or `no-answer` for a field its answer left out or answered none. */
  answer: Exclude<CreditAnswer, 'stated'> | Exclude<PlaceAnswer, 'stated'> | 'no-answer'
}

/**
 * A fact's credit and place as the check is shown them, null for a fact with neither: each field as
 * `fieldText` reads it (a filler is no field), its statement and its source's words: a credit or a
 * place the statement gives is stated, as the fields rule reads both (`FIELDS_FROM_FACT`).
 */
export function recordItemOf(fact: ContextFactData): RecordItem | null {
  const credited = fieldText(fact.credited)
  const place = fieldText(fact.place)
  if (!credited && !place) return null
  return { id: fact.ref, credited, place, statement: fact.statement.trim(), source: sourceWords(fact) }
}

/** The answer for each fact asked, by its id: answers for ids not asked ignored, the first for an id counting. */
function answersOf(batch: RecordItem[], answer: RecordCheck): Map<string, RecordCheck['facts'][number]> {
  const ids = new Set(batch.map(i => i.id))
  const answers = new Map<string, RecordCheck['facts'][number]>()
  for (const f of answer.facts) if (ids.has(f.id) && !answers.has(f.id)) answers.set(f.id, f)
  return answers
}

/** The fields of `item` its answer does not keep: each with what it held and why. */
function blanksOf(item: RecordItem, answer: RecordCheck['facts'][number] | undefined): BlankedField[] {
  const out: BlankedField[] = []
  const judged = (field: RecordField, value: string, said: CreditAnswer | PlaceAnswer | 'none' | undefined) => {
    if (!value || said === 'stated') return
    out.push({ ref: item.id, field, value, answer: said === undefined || said === 'none' ? 'no-answer' : said })
  }
  judged('credited', item.credited, answer?.credited)
  judged('place', item.place, answer?.place)
  return out
}

/**
 * Judges every credit and place of `facts` against its source, at most `checkBatchSize` facts a call,
 * one call after another; no such field, no call. Returns every fact in its order, each field its
 * source does not state blanked (`FIELD_BLANKS`), and the blanks in fact order. A call that throws
 * rejects it whole.
 */
export async function judgeRecords(
  facts: ContextFactData[],
  ask: (items: RecordItem[]) => Promise<RecordCheck>,
): Promise<{ facts: ContextFactData[]; blanked: BlankedField[] }> {
  const blankedBy = new Map<string, BlankedField[]>()
  for (const batch of chunks(
    facts.flatMap(f => recordItemOf(f) ?? []),
    config.storyContext.checkBatchSize,
  )) {
    const answers = answersOf(batch, await ask(batch))
    for (const item of batch) {
      const blanks = blanksOf(item, answers.get(item.id))
      if (blanks.length > 0) blankedBy.set(item.id, blanks)
    }
  }
  return {
    facts: facts.map(f => (blankedBy.get(f.ref) ?? []).reduce<ContextFactData>((out, b) => ({ ...out, ...FIELD_BLANKS[b.field] }), f)),
    blanked: facts.flatMap(f => blankedBy.get(f.ref) ?? []),
  }
}
