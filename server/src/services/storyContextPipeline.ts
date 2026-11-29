/**
 * One story's context (`.context/story-context.md`, "What one story goes through"): structure
 * research's facts, the figure check, the record check and the fact check on them (`checkFacts`; the
 * figure judgment is `storyContextFigures.ts`, the credit and place judgment
 * `storyContextRecordCheck.ts`), then the cards: one question per card type, its search, the checks
 * on what it found and the card's draft (`runCards`, `contextCards.ts`). On a story with earlier runs
 * (`ContextInput.earlier`) it builds on them: their facts carried over, their judged research facts,
 * queries and read pages not repeated. No I/O of its own, as `researchStory` has none: model calls,
 * search and the opt-out policy are injected (`storyContextRuns.ts` in production, the eval's deps in
 * eval:overviews). It writes nothing.
 */
import { z } from 'zod'
import { config } from '../config.js'
import { chunks } from '../lib/chunks.js'
import type { LlmCallOutcome, LlmTokenUsage } from '../lib/llmUsage.js'
import type { Prompt } from '../lib/promptCache.js'
import { unescapeXmlDeep } from '../lib/xml.js'
import { buildDraftPrompt, buildQuestionPrompt } from '../prompts/contextCards.js'
import { promptVersionOf as versionOf } from '../prompts/promptVersion.js'
import { buildFactCheckPrompt, buildFactCheckPromptParts } from '../prompts/research.js'
import {
  buildContextExtractionPrompt,
  buildFigureCheckPrompt,
  buildRecordCheckPrompt,
  buildStructurePrompt,
  buildStructurePromptParts,
  type StoryText,
} from '../prompts/storyContext.js'
import { questionSchema } from '../schemas/contextCards.js'
import { fieldText } from '../schemas/factFields.js'
import { factCheckSchema, type FactCheck } from '../schemas/research.js'
import {
  contextExtractionSchema,
  figureCheckSchema,
  recordCheckSchema,
  structureSchema,
  type ContextSlot,
  type StructuredFact,
} from '../schemas/storyContext.js'
import type { ModelTier } from './structuredCall.js'
import { CARD_TYPES } from './contextCardTypes.js'
import { runCards, type CardQuestion } from './contextCards.js'
import { publishedDay } from './researchChecks.js'
import { domainOf, type SourcePolicy } from './researchFilter.js'
import {
  factCheckItems,
  factVerdicts,
  itemTally,
  promptItems,
  renderFact,
  type BoxDrop,
  type ContextFactData,
  type DraftBox,
  type FactSource,
} from './storyContextChecks.js'
import { judgeFigures, type RemovedFigure } from './storyContextFigures.js'
import type { StoryLayout } from './storyContextLayout.js'
import { judgeRecords, type BlankedField } from './storyContextRecordCheck.js'
import { boxRefs, factKey } from './storyContextRecords.js'
import type { ContextSearchAnswer, ContextSearchRequest, SourceDrop } from './storyContextSources.js'
import { normalizeAsOf, pastAsOf } from './storyContextVisuals.js'

export const CONTEXT_STEPS = ['structure', 'question', 'extract', 'figure-check', 'record-check', 'fact-check', 'draft', 'box-check'] as const
export type ContextStep = (typeof CONTEXT_STEPS)[number]

/**
 * The starting tier of each step: small throughout, a card's question at medium and its draft at
 * large, the one strong call that writes what a reader sees (ADR-0085). The eval moves a step up.
 */
export const CONTEXT_STEP_TIERS: Record<ContextStep, ModelTier> = {
  structure: 'small',
  question: 'medium',
  extract: 'small',
  'figure-check': 'small',
  'record-check': 'small',
  'fact-check': 'small',
  draft: 'large',
  'box-check': 'small',
}

export interface ContextCallResult<T> {
  parsed: T | null
  outcome: LlmCallOutcome
  usage: LlmTokenUsage
  costUsd: number
  model: string
  /** An `error` that may pass on a later attempt (a timeout, a lost connection, a rate limit, a server error), as the caller judged it. */
  transient?: boolean
}

export type ContextCall = <T>(step: ContextStep, schema: z.ZodType<T>, prompt: Prompt) => Promise<ContextCallResult<T>>

export interface ContextDeps {
  call: ContextCall
  search(request: ContextSearchRequest): Promise<ContextSearchAnswer>
  /** Publishers' AI opt-outs, checked on every search result, cached ones included. Unset: not checked (recorded). */
  sourcePolicy?: SourcePolicy
  /** Whether an error a dep threw (a search's) may pass on a later attempt. Unset: none may. */
  transient?(err: unknown): boolean
}

/** One of research's sources with its facts, as the step loads it (`loadContextInput`). */
export interface ContextResearchSource {
  /** `S0`, `S2` … */
  id: string
  url: string
  title: string
  outlet: string
  /** As research recorded it. */
  date: string | null
  kind: string
  facts: { id: string; statement: string; supportingSentence: string; measures: string; found: boolean }[]
  voices: { name: string; role: string; quote: string }[]
}

/** An earlier story's supported, current context fact, offered again (step 1); or, in `EarlierWork`, a fact of this story's own earlier run. */
export type ReusableFact = ContextFactData & { id: string }

/** One of the two angles of the `response` searches the gap list made until 2026-11-29 (ADR-0065's amendment), as old records hold them. */
export type ResponseAngle = 'action' | 'elsewhere'

/**
 * What the story's earlier completed context runs did, for a run that builds on them
 * (`.context/story-context.md`, "On demand"; `loadEarlierWork`). Production's runs load it; the eval
 * does not, so it measures a first run.
 */
export interface EarlierWork {
  /** Their supported facts no one demoted, as found (copies of reused facts left out), newest first, each once (`factKey`). */
  facts: ReusableFact[]
  /** `factKey` of every research fact they judged (supported or rejected): not structured or checked again. */
  judged: string[]
  /** Every query they made (`normalizedQuery`). */
  queries: string[]
  /** The `response` angles they searched (runs from before 2026-11-29); no longer read. */
  angles: ResponseAngle[]
  /** Every URL they picked to read, or a fact of theirs cites. */
  read: string[]
}

const NO_EARLIER_WORK: EarlierWork = { facts: [], judged: [], queries: [], angles: [], read: [] }

export interface ContextInput {
  storyId: string
  title: string
  summary: string
  /** The day the story was published, `YYYY-MM-DD`: facts are judged current on it. */
  storyDay: string
  layout: StoryLayout
  researchRunId: string
  sources: ContextResearchSource[]
  reusable: ReusableFact[]
  /** The story's earlier runs, for a run that builds on them; none for a first run. */
  earlier?: EarlierWork
}

export interface ContextCallRecord {
  step: ContextStep
  outcome: LlmCallOutcome
  usage: LlmTokenUsage
  costUsd: number
  model: string
}

export interface SearchRecord {
  slot: ContextSlot
  /** What the search was for: a card's question (since 2026-11-29), or what a gap-list slot wanted before. */
  wanted: string
  query: string
  /** A `response` search's angle; absent on the other slots' and on records stored before 2026-11-17. */
  angle?: ResponseAngle
  recent: boolean
  cached: boolean
  credits: number
  results: number
  kept: string[]
}

/**
 * What the run did, stored as `story_context_runs.result` and shown in the admin's "What the run
 * did". The gap list's fields (`slots`, `responseInStory`, `responseFallback`, `responseNotFound`)
 * are those of runs before 2026-11-29: a run since writes them empty, and `questions` instead.
 */
export interface ContextRunRecord {
  slots: { slot: ContextSlot; needed: boolean; covered: 'yes' | 'partly' | 'no' }[]
  /** The story's own sentence that reports the response, when the gap list found one in it. */
  responseInStory: string | null
  /** The `response` search was added from the title, the gap list having listed none. */
  responseFallback: boolean
  /** Each card type's question and what came of it (`runCards`); absent on runs from before 2026-11-29. */
  questions?: CardQuestion[]
  searches: SearchRecord[]
  /** Searches not made because an earlier run or pass of the story made the query. */
  skippedSearches: { slot: ContextSlot; query: string }[]
  sourceDrops: SourceDrop[]
  /** Search sources whose extraction failed or found them unusable. */
  extractionDrops: { url: string; reason: 'unusable' | LlmCallOutcome }[]
  /** `research`: research facts structured this run; `carried`: facts taken over from the story's earlier runs, not checked again. */
  facts: { research: number; leftOut: number; search: number; reused: number; carried: number; supported: number; rejected: number; unjudged: number }
  /** Each fact the check rejected or left unjudged, with its problem. */
  droppedFacts: { ref: string; text: string; verdict: 'rejected' | 'unjudged'; problem: string | null }[]
  /** Each figure the figure check removed before the fact check, with its answer (`judgeFigures`); the fact went on without it. */
  removedFigures: RemovedFigure[]
  /** Each credit and place the record check blanked before the fact check, with its answer (`judgeRecords`); the fact went on without it. */
  blankedFields: BlankedField[]
  boxDrops: BoxDrop[]
  numberHints: { label: string; numbers: string[] }[]
  /** Until 2026-11-29: `response` was searched for, the story does not report it, and nothing supported answers it. */
  responseNotFound: boolean
  tally: { checked: number; failed: number }
  calls: ContextCallRecord[]
  optOutChecked: boolean
}

export type ContextOutcome = 'built' | 'none-kept' | 'no-research' | 'technical'

export interface StoryContextResult {
  status: 'completed' | 'skipped' | 'failed'
  outcome: ContextOutcome
  /** Every fact to store, with its verdict: research's and the search's, and the reused facts a kept box cites. */
  facts: ContextFactData[]
  /** The kept boxes in order. */
  boxes: DraftBox[]
  /** The model and prompt version the boxes were written with; null without a draft. */
  writer: { model: string; promptVersion: string } | null
  credits: number
  modelUsd: number
  record: ContextRunRecord
  /** Why the run failed, safe to store: our own step messages and Tavily's sanitized ones only. */
  error: string | null
  /** A technical failure that may pass on a later attempt (`ContextDeps.transient`, `ContextCallResult.transient`); false otherwise. */
  transient: boolean
}

// ---------------------------------------------------------------------------
// Prompt versions: a hash of each step's prompt on a fixed input, and its schema
// ---------------------------------------------------------------------------

const CANONICAL_STORY: StoryText = {
  title: 'Title',
  date: '2026-01-01',
  paragraphs: [{ id: 'P1', text: 'Paragraph.' }],
  points: [{ id: 'W1', text: 'Point.' }],
  caveats: ['Caveat.'],
}
const CANONICAL_ITEM = {
  label: 'Fact S1F1',
  text: 'Text.',
  facts: [{ id: 'S1F1', statement: 'Fact.', supportingSentence: 'Sentence.', measures: '' }],
  numbersNotFound: [],
}
const CANONICAL_FACT = { id: 'S1F1', text: 'Fact.', outlet: 'Outlet', date: '2026-01-01', current: true }

/** Computed once at load, so a changed template or `.describe()` changes the version with no hand-kept number. The card steps' versions cover every registered type. */
export const CONTEXT_PROMPT_VERSIONS: Record<ContextStep, string> = {
  structure: versionOf(
    buildStructurePrompt({
      facts: [
        {
          id: 'S1F1',
          statement: 'Fact.',
          supportingSentence: 'Sentence.',
          measures: '',
          source: { outlet: 'Outlet', date: '2026-01-01', kind: 'news-report' },
        },
      ],
    }),
    structureSchema,
  ),
  question: versionOf(CARD_TYPES.map(t => buildQuestionPrompt(t, { story: CANONICAL_STORY, facts: [CANONICAL_FACT] })).join('\n'), questionSchema),
  extract: versionOf(
    buildContextExtractionPrompt({
      story: { title: 'Title', summary: 'Summary.' },
      wanted: [{ slot: 'compared', wanted: 'Wanted.' }],
      source: { outlet: 'Outlet', url: 'https://example.com/', date: '2026-01-01', title: 'Title', text: 'Text.' },
    }),
    contextExtractionSchema,
  ),
  'figure-check': versionOf(buildFigureCheckPrompt([{ id: 'S1F1', number: '1 unit', counts: 'Thing.', source: 'Sentence.' }]), figureCheckSchema),
  'record-check': versionOf(
    buildRecordCheckPrompt([{ id: 'S1F1', credited: 'Body', place: 'Place', statement: 'Fact.', source: 'Sentence.' }]),
    recordCheckSchema,
  ),
  'fact-check': versionOf(buildFactCheckPrompt([CANONICAL_ITEM], [], []), factCheckSchema),
  draft: versionOf(
    CARD_TYPES.map(t => buildDraftPrompt(t, { story: CANONICAL_STORY, question: 'Question?', facts: [CANONICAL_FACT] })).join('\n'),
    z.object(Object.fromEntries(CARD_TYPES.map(t => [t.name, t.schema]))),
  ),
  'box-check': versionOf(buildFactCheckPrompt([CANONICAL_ITEM], [{ id: 'S1T', sourceId: 'S1', role: 'title', text: 'Title' }], []), factCheckSchema),
}

// ---------------------------------------------------------------------------
// The steps
// ---------------------------------------------------------------------------

/** Ends a story's run as a technical failure; its message is safe to store. */
class Stop extends Error {
  constructor(
    message: string,
    readonly transient = false,
  ) {
    super(message)
  }
}

/** A failure safe to store: our own step messages and Tavily's sanitized ones, else the error's name. */
function errorText(err: unknown): string {
  if (err instanceof Stop) return err.message
  if (err instanceof Error && err.name === 'TavilyError') return err.message
  if (!(err instanceof Error)) return 'unexpected error'
  const code = (err as { code?: unknown }).code
  return `unexpected error (${err.name}${typeof code === 'string' ? ` ${code}` : ''})`
}

/** A required call's answer; none ends the run as a technical failure (`Stop`, with its transient flag). */
export function required<T>(res: { parsed: T | null; outcome: LlmCallOutcome; transient?: boolean }, step: ContextStep): T {
  if (res.parsed === null) throw new Stop(`${step}: ${res.outcome}`, res.transient === true)
  return res.parsed
}

const sourceNumber = (id: string) => Number(/^S(\d+)$/.exec(id)?.[1] ?? -1)

/**
 * The structured fields as stored: an as-of read only when valid, nobody credited as null, and a
 * range whose ends are equal as a single value (a chart draws no range). The model fills the nullable
 * numbers instead of leaving them null (0, -1, a day of the month; measured 2026-11-24: no null among
 * 1,205 extracted facts), so code reads them: a number with neither a unit nor a thing counted is no
 * figure, and a range's upper end counts only above its lower one. Kept as given, they rendered as
 * "at least 800,000 to 0 people" or "(0, according to …)", and the fact check rejected the fact. It
 * fills the text fields with "none", "unknown" or "n/a" in the same way, so a field that is only
 * such a filler reads as empty (`fieldText`), before either rule. An as-of later than the source's
 * publication day (`sourceDate`, in any form `publishedDay` reads) reads as none (`pastAsOf`): a
 * source cannot date a state after it was published, and the fact falls back to the source's day.
 */
export function structured(
  a: StructuredFact,
  sourceDate: string | null,
): Pick<ContextFactData, 'value' | 'valueHigh' | 'unit' | 'approx' | 'provisional' | 'counted' | 'place' | 'asOf' | 'credited' | 'creditedKind' | 'validity'> {
  const unit = fieldText(a.unit)
  const counted = fieldText(a.counted)
  const credited = fieldText(a.credited)
  const value = unit || counted ? a.value : null
  return {
    value,
    valueHigh: value !== null && a.valueHigh !== null && a.valueHigh > value ? a.valueHigh : null,
    unit,
    approx: a.approx,
    provisional: a.provisional,
    counted,
    place: fieldText(a.place),
    asOf: pastAsOf(normalizeAsOf(a.asOf), publishedDay(sourceDate)),
    credited,
    creditedKind: credited && a.creditedKind !== 'none' ? a.creditedKind : null,
    validity: a.validity,
  }
}

const unverified = { verdict: 'unjudged' as const, verdictProblem: null }

function sourceOf(s: { id: string; url: string; outlet: string; title: string; date: string | null; kind: string }): FactSource {
  return { id: s.id, url: s.url, outlet: s.outlet, title: s.title, date: publishedDay(s.date), kind: s.kind }
}

/**
 * The two angles of the `response` searches the gap list made until 2026-11-29 (owner decision
 * 2026-11-17, ADR-0065), kept to read the angle of a search an old record stored without one
 * (`legacyPool.ts`, `storyContextInput.ts`).
 */
export const RESPONSE_ANGLES: { angle: ResponseAngle; wanted: string }[] = [
  { angle: 'action', wanted: 'Who is responding to the problem and what is being done about it: responses under way and solutions being tried.' },
  { angle: 'elsewhere', wanted: 'What has worked against the same problem in other places or at other times.' },
]

/** A step call as the stages make it, recorded and its answer unescaped (`stepCaller`). */
export type ContextStepCall = <T>(
  step: ContextStep,
  schema: z.ZodType<T>,
  prompt: Prompt,
) => Promise<{ parsed: T | null; outcome: LlmCallOutcome; model: string; transient?: boolean }>

/** The stages' caller: each call recorded in `calls`, its answer unescaped (the prompts escape every fetched text, and the model copies the escapes). */
export function stepCaller(call: ContextCall, calls: ContextCallRecord[]): ContextStepCall {
  return async (step, schema, prompt) => {
    const res = await call(step, schema, prompt)
    calls.push({ step, outcome: res.outcome, usage: res.usage, costUsd: res.costUsd, model: res.model })
    return { parsed: res.parsed === null ? null : unescapeXmlDeep(res.parsed), outcome: res.outcome, model: res.model, transient: res.transient }
  }
}

/** A run's record before its first step. */
export function emptyContextRecord(optOutChecked: boolean): ContextRunRecord {
  return {
    slots: [],
    responseInStory: null,
    responseFallback: false,
    questions: [],
    searches: [],
    skippedSearches: [],
    sourceDrops: [],
    extractionDrops: [],
    facts: { research: 0, leftOut: 0, search: 0, reused: 0, carried: 0, supported: 0, rejected: 0, unjudged: 0 },
    droppedFacts: [],
    removedFigures: [],
    blankedFields: [],
    boxDrops: [],
    numberHints: [],
    responseNotFound: false,
    tally: { checked: 0, failed: 0 },
    calls: [],
    optOutChecked,
  }
}

/** What a failed stage leaves to store: our own step messages and Tavily's sanitized ones, and whether a later attempt may pass. */
export function contextFailure(err: unknown, transient?: (err: unknown) => boolean): { error: string; transient: boolean } {
  return { error: errorText(err), transient: err instanceof Stop ? err.transient : (transient?.(err) ?? false) }
}

/** A fact to structure (step 2): research's statement and sentence, and its source as the prompt shows it. */
export interface FactToStructure {
  id: string
  statement: string
  supportingSentence: string
  measures: string
  source: { outlet: string; date: string | null; kind: string }
}

/** Step 2: each fact's structured fields, by its id, answers for ids not asked ignored; no call for none. A failed call throws. */
export async function structureFacts(
  facts: FactToStructure[],
  call: ContextStepCall,
): Promise<{ answers: Map<string, ReturnType<typeof structured>>; model: string }> {
  const answers = new Map<string, ReturnType<typeof structured>>()
  if (facts.length === 0) return { answers, model: '' }
  const sourceDate = new Map(facts.map(f => [f.id, f.source.date]))
  const res = await call('structure', structureSchema, buildStructurePromptParts({ facts }))
  for (const a of required(res, 'structure').facts) {
    const date = sourceDate.get(a.id)
    if (date !== undefined && !answers.has(a.id)) answers.set(a.id, structured(a, date))
  }
  return { answers, model: res.model }
}

/**
 * The figure check (`judgeFigures`): a figure its source does not give is removed and recorded, and
 * the fact goes on without it. Then the record check (`judgeRecords`): a credit or a place neither
 * its statement nor its source states is blanked and recorded, and the fact goes on without it. Then
 * the fact check, research's prompt, at most `checkBatchSize` items a call; each fact with its
 * verdict, counted and its drops recorded. A call of any of the three that gives no answer throws
 * (`Stop`, with its transient flag) before anything is returned, and before any removal or blank is
 * recorded: the record lists one only with the facts it returns. No fact: no call.
 */
export async function checkFacts(unjudged: ContextFactData[], call: ContextStepCall, record: ContextRunRecord): Promise<ContextFactData[]> {
  if (unjudged.length === 0) return []
  const judged = await judgeFigures(unjudged, async figures =>
    required(await call('figure-check', figureCheckSchema, buildFigureCheckPrompt(figures)), 'figure-check'),
  )
  const records = await judgeRecords(judged.facts, async items =>
    required(await call('record-check', recordCheckSchema, buildRecordCheckPrompt(items)), 'record-check'),
  )
  const toCheck = records.facts
  const verdictOf = new Map<string, { verdict: ContextFactData['verdict']; problem: string | null }>()
  const checkedTexts = new Map<string, string>()
  for (const batch of chunks(toCheck, config.storyContext.checkBatchSize)) {
    const items = factCheckItems(batch)
    for (const it of items) {
      checkedTexts.set(it.item.factIds[0]!, it.item.text)
      if (it.numberHints.length > 0) record.numberHints.push({ label: it.item.label, numbers: it.numberHints })
    }
    const answer: FactCheck = required(await call('fact-check', factCheckSchema, buildFactCheckPromptParts(promptItems(items), [], [])), 'fact-check')
    for (const [ref, v] of factVerdicts(answer, items)) verdictOf.set(ref, v)
  }
  const facts: ContextFactData[] = toCheck.map(f => {
    const v = verdictOf.get(f.ref) ?? { verdict: 'unjudged' as const, problem: null }
    return { ...f, verdict: v.verdict, verdictProblem: v.problem }
  })
  record.removedFigures.push(...judged.removed)
  record.blankedFields.push(...records.blanked)
  for (const f of facts) {
    record.facts[f.verdict]++
    if (f.verdict !== 'supported')
      record.droppedFacts.push({ ref: f.ref, text: checkedTexts.get(f.ref) ?? renderFact(f), verdict: f.verdict, problem: f.verdictProblem })
  }
  return facts
}

export async function buildStoryContext(input: ContextInput, deps: ContextDeps): Promise<StoryContextResult> {
  const record = emptyContextRecord(deps.sourcePolicy !== undefined)
  const calls = record.calls
  const spent = { credits: 0 }
  const totals = () => ({ credits: spent.credits, modelUsd: calls.reduce((sum, c) => sum + c.costUsd, 0), record })
  const call = stepCaller(deps.call, calls)

  const research = input.sources.flatMap(s => s.facts.map(f => ({ s, f })))
  if (research.length === 0)
    return { status: 'skipped', outcome: 'no-research', facts: [], boxes: [], writer: null, error: null, transient: false, ...totals() }

  const story: StoryText = {
    title: input.title,
    date: input.storyDay,
    paragraphs: input.layout.paragraphs,
    points: input.layout.points,
    caveats: input.layout.caveats,
  }

  const earlier = input.earlier ?? NO_EARLIER_WORK
  // A research fact an earlier run of the story judged is neither structured nor checked again
  const judged = new Set(earlier.judged)
  const toStructure = research.filter(({ s, f }) => !judged.has(factKey({ url: s.url, ...f })))

  try {
    // Step 2: structure research's facts; answers only for the ids asked. None left: no call
    const { answers, model: structureModel } = await structureFacts(
      toStructure.map(({ s, f }) => ({ ...f, source: { outlet: s.outlet, date: publishedDay(s.date), kind: s.kind } })),
      call,
    )
    const pass1 = toStructure.flatMap(({ s, f }): ContextFactData[] => {
      const a = answers.get(f.id)
      if (!a) return []
      return [
        {
          ref: f.id,
          origin: 'research',
          reusedFromId: null,
          slot: null,
          source: sourceOf(s),
          supportingSentence: f.supportingSentence,
          passage: null,
          supportFound: f.found,
          statement: f.statement,
          ...a,
          ...unverified,
          model: structureModel,
          promptVersion: CONTEXT_PROMPT_VERSIONS.structure,
        },
      ]
    })
    record.facts.research = toStructure.length
    record.facts.leftOut = toStructure.length - pass1.length

    // The facts this story's earlier runs found, then step 1's reusable facts: each page under a new
    // id after research's, neither checked again; stored with the run only when a kept box cites them
    let next = Math.max(...input.sources.map(s => sourceNumber(s.id)), 0) + 1
    const offeredIds = new Map<string, string>()
    const offeredCount = new Map<string, number>()
    const offered = (f: ReusableFact): ContextFactData => {
      const key = f.source.url
      if (!offeredIds.has(key)) offeredIds.set(key, `S${next++}`)
      const id = offeredIds.get(key)!
      const n = (offeredCount.get(id) ?? 0) + 1
      offeredCount.set(id, n)
      const { id: earlierId, ...rest } = f
      return { ...rest, ref: `${id}F${n}`, reusedFromId: f.reusedFromId ?? earlierId, source: { ...f.source, id }, verdict: 'supported', verdictProblem: null }
    }
    const carried = earlier.facts.map(offered)
    const reused = [...carried, ...input.reusable.map(offered)]
    record.facts.carried = carried.length
    record.facts.reused = reused.length - carried.length

    // Step 3: the figure, record and fact check on research's facts
    const facts = await checkFacts(pass1, call, record)

    // Steps 4-9: the cards, each from its question, its search and the checks on what it found
    const cards = await runCards(
      {
        story,
        title: input.title,
        summary: input.summary,
        storyDay: input.storyDay,
        layout: input.layout,
        held: [...facts.filter(f => f.verdict === 'supported'), ...reused],
        known: {
          urls: [...input.sources.map(s => s.url), ...reused.map(f => f.source.url)],
          domains: input.sources.map(s => domainOf(s.url)),
          read: earlier.read,
        },
        firstSource: next,
        voices: new Map(input.sources.map(s => [s.id, s.voices])),
        madeQueries: earlier.queries,
      },
      { search: deps.search, ...(deps.sourcePolicy ? { sourcePolicy: deps.sourcePolicy } : {}), check: found => checkFacts(found, call, record) },
      call,
      record,
      spent,
    )

    // The reused facts a kept box cites are stored with this run, so its boxes resolve within it
    const cited = new Set(cards.boxes.flatMap(boxRefs))
    const stored = [...facts, ...cards.found, ...reused.filter(f => cited.has(f.ref))]
    record.tally = itemTally({
      supported: record.facts.supported,
      rejected: record.facts.rejected,
      unjudged: record.facts.unjudged,
      leftOut: record.facts.leftOut,
      boxStructural: cards.structural,
      boxJudged: cards.judged,
      boxFailed: cards.failed,
    })
    return {
      status: 'completed',
      outcome: cards.boxes.length > 0 ? 'built' : 'none-kept',
      facts: stored,
      boxes: cards.boxes,
      writer: cards.writer,
      error: null,
      transient: false,
      ...totals(),
    }
  } catch (err) {
    return { status: 'failed', outcome: 'technical', facts: [], boxes: [], writer: null, ...contextFailure(err, deps.transient), ...totals() }
  }
}
