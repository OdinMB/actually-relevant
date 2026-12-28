/**
 * The research steps for one story (design, "The pipeline", steps 1-8; `.context/story-research.md`):
 * own sources with the neighbours production's dedup prompt confirms, queries, Tavily, publishers'
 * opt-outs and the deterministic filter, one extraction per source, earlier coverage, the
 * re-assess-and-write call, then the citation and copying checks, the fact check, the repair rounds
 * on the failing items alone and the gate. No I/O of its own: model calls, searches, the budget and the opt-out policy are injected
 * (`services/researchCalls.ts` in production, the eval context in eval:research). It writes nothing.
 */
import type { z } from 'zod'
import { config } from '../config.js'
import type { LlmCallOutcome, LlmTokenUsage } from '../lib/llmUsage.js'
import type { Prompt } from '../lib/promptCache.js'
import type { TavilyResult, TavilySearch } from '../lib/tavily.js'
import { unescapeXmlDeep } from '../lib/xml.js'
import { buildDedupPrompt } from '../prompts/dedup.js'
import {
  buildDerivePrompt,
  buildEarlierPrompt,
  buildExtractionPromptParts,
  buildFactCheckPromptParts,
  buildLeadPrompt,
  buildQueriesPrompt,
  buildRepairPromptParts,
  buildRequeryPrompt,
  buildWritePromptParts,
  queryCount,
  type CheckedItem,
  type WriteInput,
} from '../prompts/research.js'
import { structuredFactFields, type StructuredFact } from '../schemas/factFields.js'
import { dedupConfirmationSchema } from '../schemas/llm.js'
import {
  coverageExtractionSchema,
  deriveSchema,
  earlierSchema,
  extractionSchema,
  factCheckSchema,
  leadSchema,
  queriesSchema,
  repairSchema,
  writeSchema,
  type CoverageExtraction,
  type Draft,
  type Earlier,
  type Extraction,
  type FactCheck,
} from '../schemas/research.js'
import {
  checkCitations,
  checkedItems,
  decideGate,
  dropFailing,
  judgedProblems,
  LABELS,
  publishedFact,
  supportFound,
  unjudgedLabels,
  withoutWriterNotes,
  type CitationProblem,
  type FallbackCategory,
  type GateVerdict,
  type PoolFact,
} from './researchChecks.js'
import { checkCopying, sourceLines, type LongestRun } from './researchCopying.js'
import { checkedQuote, quoteProblems, withoutFailedQuote } from './researchQuote.js'
import { afterRecheck, derivableLabels, repairTargets, storyItems, withDerived, withRepairs } from './researchRepair.js'
import {
  anchorDate,
  domainOf,
  dropOptedOut,
  normalizedUrl,
  filterCandidates,
  keepExtracted,
  searchWindow,
  SOCIAL_DOMAINS,
  type CandidateSource,
  type DropReason,
  type ExtractDropReason,
  type SearchWindow,
  type SelectedSource,
  type SourcePolicy,
} from './researchFilter.js'
import type { EarlierStory, ResearchStory, SourceText } from './researchInput.js'

/**
 * The steps, each recorded with its calls. `rewrite` is a repair round (since 2026-11-13; before,
 * the one rewrite of the whole draft), `derive` a title, summary or blurb written again from the kept story.
 */
export const STEPS = ['confirm', 'queries', 'extract', 'earlier', 'write', 'fact-check', 'rewrite', 'derive'] as const
export type StepName = (typeof STEPS)[number]

/** The model tier each step runs on (production resolves it through `config.llm.models`). */
export const STEP_TIERS: Record<StepName, 'small' | 'medium'> = {
  confirm: 'small',
  queries: 'small',
  extract: 'small',
  earlier: 'small',
  write: 'medium',
  'fact-check': 'small',
  rewrite: 'medium',
  derive: 'medium',
}

export type StepOutcome = LlmCallOutcome
export type StepUsage = LlmTokenUsage

/** The article text the queries prompt reads. */
const QUERY_CONTENT_CHARS = 2000
const MAX_VOICES_PER_SOURCE = 4
const MAX_FACTS_PER_EARLIER = 3

export interface StepCall {
  step: StepName
  outcome: StepOutcome
  usage: StepUsage
  costUsd: number
  /** The model id that answered (or would have answered a skipped call). */
  model: string
}

/** What one step call returned; `parsed` is null unless the outcome is `ok`. */
export interface StepResult<T> {
  parsed: T | null
  outcome: StepOutcome
  usage: StepUsage
  costUsd: number
  model: string
}

/** One metered structured-output call for a step. A `skipped` outcome means the budget is used up. */
export type ResearchCall = <T>(step: StepName, schema: z.ZodType<T>, prompt: Prompt) => Promise<StepResult<T>>

export interface ResearchSearchAnswer {
  results: TavilyResult[]
  credits: number
  /** Answered from the eval's cache; production never caches. */
  cached?: boolean
}

/** A call a batch is about to make, for the budget check before the batch starts. */
export interface PlannedStep {
  step: StepName
  prompt: Prompt
}

/** Thrown by a search the budget refuses; the run ends as `fallback: budget`. */
export class BudgetExhaustedError extends Error {
  constructor() {
    super('budget')
    this.name = 'BudgetExhaustedError'
  }
}

export interface SearchRecord {
  query: string
  language: string
  results: number
  credits: number
  cached: boolean
  /** The second search, made because the first left no usable report besides the article (`searchAgain`). */
  second?: true
}

export type ResearchOrigin = 'original' | CandidateSource['origin']

/** A fact as extracted; a pass's coverage extraction also gives its structured fields (`coverageExtractionSchema`). */
export type ResearchFact = PoolFact & { found: boolean; structured?: StructuredFact }

const STRUCTURED_KEYS = Object.keys(structuredFactFields) as (keyof StructuredFact)[]

/** The structured fields an extraction gave a fact, or nothing for one without them (research's own schema). */
function structuredOf(f: object): { structured?: StructuredFact } {
  if (!STRUCTURED_KEYS.every(k => k in f)) return {}
  const fields = f as StructuredFact
  return { structured: Object.fromEntries(STRUCTURED_KEYS.map(k => [k, fields[k]])) as StructuredFact }
}

export interface ResearchSource {
  /** `S0` is the original article. */
  id: string
  origin: ResearchOrigin
  url: string
  title: string
  outlet: string
  date: string | null
  favicon: string | null
  usedRawContent: boolean
  kind: Extraction['kind']
  country: string
  relation: Extraction['relation']
  facts: ResearchFact[]
  voices: Extraction['voices']
}

export interface ResearchEarlier {
  id: string
  storyId: string
  slug: string | null
  title: string
  date: string
  relation: Earlier['stories'][number]['relation']
  facts: ResearchFact[]
}

/** `known`: a page a research pass's pool already holds or left out, not read again. */
export type DropKind = DropReason | ExtractDropReason | 'extraction-failed' | 'known'

/** What one pass of the checks found, recorded for the weekly tally (`.context/story-research.md`, "Own words"). */
export interface CheckPass {
  problems: CitationProblem[]
  /** Each item's longest run of words shared with each outside source, per kind, below the threshold too. */
  longestRuns: LongestRun[]
  /** The items the fact check's answer left out: no support or copying verdict from it, the code checks only. */
  unjudged: string[]
  /** The items whose numbers the code did not find in their evidence, each with those numbers: the hints the fact check judged (ADR-0057). */
  numberHints: { label: string; numbers: string[] }[]
  /** A repair round's or the derived fields' pass: the items it checked again, the rest kept from before. Absent on the first pass, which checks every item. */
  rechecked?: string[]
}

export interface StoryResearch {
  storyId: string
  calls: StepCall[]
  /** Tavily credits of this story's searches, cached answers included (what the research costs). */
  credits: number
  searches: SearchRecord[]
  /** Own sources and search results the filter saw. */
  candidates: number
  drops: Partial<Record<DropKind, number>>
  sources: ResearchSource[]
  earlier: ResearchEarlier[]
  /** The last draft checked, also when it failed the check. */
  draft: Draft | null
  /** Whether a repair was asked for: a repair round's or the derived fields' call ran (not skipped by the budget), whatever it answered. */
  rewritten: boolean
  /** What the checks found in each item as it stands, its last pass's problems; empty for a draft that passed. */
  problems: CitationProblem[]
  /** One entry per check pass: the first draft's, then each repair round's and the derived fields', which recheck their items alone. */
  checks: CheckPass[]
  /** The item a `draft_failed_check` fallback failed on (`dropFailing`); null otherwise. */
  failedOn: string | null
  /** Supporting sentences found in their source text, of all facts. */
  support: { facts: number; found: number }
  /** Whether publishers' AI opt-outs were checked (a `sourcePolicy` was given). */
  optOutChecked: boolean
  verdict: GateVerdict
}

export interface ResearchDeps {
  call: ResearchCall
  tavily: { search(request: TavilySearch): Promise<ResearchSearchAnswer> }
  /**
   * Whether a batch of parallel calls (the extractions beside the earlier-coverage call) may start,
   * judged against the batch's estimate. Unset: always. Refused, the run ends as `fallback: budget`.
   */
  admit?: (batch: PlannedStep[]) => Promise<boolean>
  /** Publish bar for the gate (`config.selection.relevanceMin`). */
  relevanceMin: number
  /** Caps the search window's end (the eval's sampling time). */
  latestDate?: string
  /** Publishers' AI opt-outs, applied to own and search candidates before the filter. Unset: not checked. */
  sourcePolicy?: SourcePolicy
}

/** Ends a story's research early; its message is the fallback reason, recorded with its category (`technical` unless the stop says otherwise). */
class Stop extends Error {
  constructor(
    reason: string,
    readonly category: FallbackCategory = 'technical',
  ) {
    super(reason)
  }
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err))

interface StepAnswer<T> {
  parsed: T | null
  outcome: StepOutcome
}

type Call = <T>(step: StepName, schema: z.ZodType<T>, prompt: Prompt) => Promise<StepAnswer<T>>

/** A budget skip ends the story; any other failure of a step the story cannot do without does too. */
function required<T>(res: StepAnswer<T>, step: StepName): T {
  if (res.outcome === 'skipped') throw new Stop('budget')
  if (res.parsed === null) throw new Stop(`${step}: ${res.outcome}`)
  return res.parsed
}

function optional<T>(res: StepAnswer<T>): T | null {
  if (res.outcome === 'skipped') throw new Stop('budget')
  return res.parsed
}

const ownCandidate =
  (origin: 'cluster' | 'neighbour') =>
  (s: SourceText): CandidateSource => ({
    origin,
    url: s.url,
    title: s.title,
    outlet: s.outlet,
    date: s.datePublished ?? s.dateCrawled,
    passages: s.content,
    rawContent: null,
    favicon: null,
    storyId: s.storyId,
  })

/** The coverage steps whose answers make a story's plan: the neighbour confirmation and the queries. */
export type PlanStep = 'confirm' | 'queries'

/** What the plan keeps of each step's answer: the neighbours confirmed (candidate numbers, in the prompt's order), the queries written. */
export interface PlanAnswers {
  confirm: number[]
  queries: { query: string; language: string }[]
}

/**
 * Answers a plan step: `ask` makes its call, null for no answer to keep. A research pass may answer
 * from its last pass's plan instead (`planSteps`); research's own run always asks.
 */
export type PlanCall = <S extends PlanStep>(
  step: S,
  prompt: Prompt,
  schema: z.ZodType,
  ask: () => Promise<PlanAnswers[S] | null>,
) => Promise<PlanAnswers[S] | null>

const askAlways: PlanCall = (_step, _prompt, _schema, ask) => ask()

/** Step 1: the cluster members, and the ±14-day neighbours that production's dedup prompt confirms. */
async function ownSources(story: ResearchStory, call: Call, plan: PlanCall): Promise<CandidateSource[]> {
  const cluster = story.clusterMembers.map(ownCandidate('cluster'))
  if (story.neighbours.length === 0) return cluster
  const prompt = buildDedupPrompt(
    { title: story.published.title, summary: story.published.summary },
    story.neighbours.map(n => ({ id: n.storyId, ...n.assessed })),
  )
  const answer = await plan('confirm', prompt, dedupConfirmationSchema, async () => {
    const parsed = optional(await call('confirm', dedupConfirmationSchema, prompt))
    return parsed ? parsed.assessments.filter(a => a.isDuplicate).map(a => a.candidateNumber) : null
  })
  const confirmed = new Set(answer ?? [])
  return [...cluster, ...story.neighbours.filter((_, i) => confirmed.has(i + 1)).map(ownCandidate('neighbour'))]
}

/** Steps 2-3: the queries, and one Tavily search each. */
async function searchCoverage(
  story: ResearchStory,
  articleDate: string,
  window: SearchWindow,
  call: Call,
  deps: ResearchDeps,
  r: StoryResearch,
  plan: PlanCall,
  pickQueries: CoverageOptions['pickQueries'] = q => q,
): Promise<{ found: CandidateSource[]; queries: { query: string; language: string }[] }> {
  const o = story.original
  const prompt = buildQueriesPrompt({
    title: o.title,
    content: o.content.slice(0, QUERY_CONTENT_CHARS),
    publisher: o.outlet,
    date: articleDate,
    language: o.language,
  })
  const written = await plan('queries', prompt, queriesSchema, async () => {
    const answer = required(await call('queries', queriesSchema, prompt), 'queries')
      .queries.map(q => ({ query: q.query.trim(), language: q.language }))
      .filter(q => q.query !== '')
    // None written is no answer to keep, so the next pass asks again
    return answer.length > 0 ? answer : null
  })
  const queries = (written ?? []).slice(0, queryCount(o.language))
  if (queries.length === 0) throw new Stop('queries: none written')

  const found: CandidateSource[] = []
  for (const q of pickQueries(queries, window)) found.push(...(await searchOne(q, { startDate: window.start, endDate: window.end }, deps, r)))
  return { found, queries }
}

/** One coverage search, recorded in `r`; its results as candidates. */
async function searchOne(
  q: { query: string; language: string },
  request: Omit<TavilySearch, 'query'>,
  deps: ResearchDeps,
  r: StoryResearch,
  second = false,
): Promise<CandidateSource[]> {
  let res: ResearchSearchAnswer
  try {
    res = await deps.tavily.search({ query: q.query, ...request })
  } catch (err) {
    throw new Stop(err instanceof BudgetExhaustedError ? 'budget' : `tavily: ${messageOf(err)}`)
  }
  r.credits += res.credits
  r.searches.push({ ...q, results: res.results.length, credits: res.credits, cached: res.cached ?? false, ...(second ? { second: true as const } : {}) })
  return res.results.map(x => ({
    origin: 'search' as const,
    url: x.url,
    title: x.title,
    outlet: domainOf(x.url) || x.url,
    date: x.publishedDate,
    passages: x.content,
    rawContent: x.rawContent,
    favicon: x.favicon,
  }))
}

const queryKey = (q: string) => q.toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * The second search, made only when the first left no usable report besides the article: one query
 * written from our story's development and the queries tried (`buildRequeryPrompt`), searched over the
 * same window with social and profile sites left out (`SOCIAL_DOMAINS`). Only the pages the first
 * search did not find come back. No query written, or one tried before, searches nothing.
 */
async function searchAgain(
  story: ResearchStory,
  articleDate: string,
  window: SearchWindow,
  tried: { query: string; language: string }[],
  seen: ReadonlySet<string>,
  call: Call,
  deps: ResearchDeps,
  r: StoryResearch,
): Promise<CandidateSource[]> {
  const o = story.original
  const prompt = buildRequeryPrompt({
    story: { title: story.published.title, summary: story.published.summary },
    article: { title: o.title, publisher: o.outlet, language: o.language },
    tried: tried.map(q => q.query),
    date: articleDate,
  })
  const q = optional(await call('queries', queriesSchema, prompt))?.queries.map(x => ({ query: x.query.trim(), language: x.language }))[0]
  if (!q || q.query === '' || tried.some(t => queryKey(t.query) === queryKey(q.query))) return []
  const found = await searchOne(q, { startDate: window.start, endDate: window.end, excludeDomains: SOCIAL_DOMAINS }, deps, r, true)
  return found.filter(c => !seen.has(normalizedUrl(c.url)))
}

interface ExtractInput {
  origin: ResearchOrigin
  isOriginal: boolean
  url: string
  title: string
  outlet: string
  date: string | null
  favicon: string | null
  usedRawContent: boolean
  text: string
  /** The facts kept of its extraction, and asked for (`config.research.sourceLimits`): more for the original. */
  maxFacts: number
}

/** Longest outlet name a search source takes from its extraction; a longer answer is taken for a misreading. */
const MAX_OUTLET_CHARS = 60

/**
 * The name a source is shown under. A search result has only its address, so it takes the name the
 * extraction read from its page, else its domain; the original and our own sources keep their feed's name.
 */
function outletOf(s: ExtractInput, extracted: string): string {
  if (s.origin !== 'search') return s.outlet
  const name = extracted.replace(/\s+/g, ' ').trim()
  return name !== '' && name.length <= MAX_OUTLET_CHARS ? name : s.outlet
}

function researchSource(s: ExtractInput & { extraction: Extraction }, id: string): ResearchSource {
  const e = s.extraction
  return {
    id,
    origin: s.origin,
    url: s.url,
    title: s.title,
    outlet: outletOf(s, e.outlet),
    date: s.date,
    favicon: s.favicon,
    usedRawContent: s.usedRawContent,
    kind: e.kind,
    country: e.country,
    relation: e.relation,
    facts: e.facts.slice(0, s.maxFacts).map((f, j) => ({
      id: `${id}F${j + 1}`,
      statement: f.statement,
      supportingSentence: f.supportingSentence,
      measures: f.measures,
      found: supportFound(f.supportingSentence, s.text),
      ...structuredOf(f),
    })),
    voices: e.voices.slice(0, MAX_VOICES_PER_SOURCE),
  }
}

/** Step 6's kept stories in candidate order, numbered E1…, each with at most three facts. */
function earlierPool(candidates: EarlierStory[], parsed: Earlier | null): ResearchEarlier[] {
  const seen = new Set<number>()
  const kept = (parsed?.stories ?? [])
    .filter(s => s.relation !== 'unrelated' && s.facts.length > 0 && s.number >= 1 && s.number <= candidates.length)
    .filter(s => !seen.has(s.number) && Boolean(seen.add(s.number)))
    .sort((a, b) => a.number - b.number)
  return kept.map((s, i) => {
    const c = candidates[s.number - 1]!
    const id = `E${i + 1}`
    const text = `${c.summary}\n${c.relevanceSummary}\n${c.whyItMatters}`
    return {
      id,
      storyId: c.id,
      slug: c.slug,
      title: c.title,
      date: c.datePublished.slice(0, 10),
      relation: s.relation,
      facts: s.facts
        .slice(0, MAX_FACTS_PER_EARLIER)
        .map((f, j) => ({ id: `${id}F${j + 1}`, ...f, measures: '', found: supportFound(f.supportingSentence, text) })),
    }
  })
}

type Judged = ExtractInput & { extraction: Extraction | CoverageExtraction }

/**
 * Steps 5-6: one extraction per source (the original as S0, when `inputs` holds it) beside the
 * earlier-coverage call (`earlier`, the candidates; null when an earlier batch made it). The calls
 * run in parallel, so the batch is admitted as a whole before any starts.
 */
async function extractBatch(
  story: ResearchStory,
  inputs: ExtractInput[],
  earlier: EarlierStory[] | null,
  call: Call,
  deps: ResearchDeps,
  r: StoryResearch,
  structured: boolean,
): Promise<{ judged: Judged[]; earlier: Earlier | null }> {
  const brief = { title: story.published.title, summary: story.published.summary }
  const candidates = earlier ?? []
  const earlierPrompt = buildEarlierPrompt({
    story: { ...brief, date: story.datePublished.slice(0, 10) },
    candidates: candidates.map(c => ({ ...c, date: c.datePublished.slice(0, 10) })),
  })
  const extractPrompts = inputs.map(s => buildExtractionPromptParts({ story: brief, source: s, maxFacts: s.maxFacts }, { structured }))
  const extractSchema: z.ZodType<Extraction | CoverageExtraction> = structured ? coverageExtractionSchema : extractionSchema
  const batch: PlannedStep[] = [
    ...extractPrompts.map(prompt => ({ step: 'extract' as const, prompt })),
    ...(candidates.length > 0 ? [{ step: 'earlier' as const, prompt: earlierPrompt }] : []),
  ]
  if (deps.admit && !(await deps.admit(batch))) throw new Stop('budget')
  const [extractions, earlierAnswer] = await Promise.all([
    Promise.all(extractPrompts.map(prompt => call('extract', extractSchema, prompt))),
    candidates.length > 0 ? call('earlier', earlierSchema, earlierPrompt) : Promise.resolve<StepAnswer<Earlier>>({ parsed: null, outcome: 'ok' }),
  ])
  if ([...extractions, earlierAnswer].some(e => e.outcome === 'skipped')) throw new Stop('budget')
  if (inputs[0]?.isOriginal === true) required(extractions[0]!, 'extract')

  const judged = inputs.flatMap((s, i) => {
    const extraction = extractions[i]?.parsed
    if (extraction) return [{ ...s, extraction }]
    r.drops['extraction-failed'] = (r.drops['extraction-failed'] ?? 0) + 1
    return []
  })
  return { judged, earlier: optional(earlierAnswer) }
}

/** The pool from every source extracted: the sources kept (`keepExtracted`), numbered S0…, and our earlier stories. */
function settlePool(judged: Judged[], candidates: EarlierStory[], earlier: Earlier | null, r: StoryResearch): void {
  const { kept, dropped } = keepExtracted(judged)
  for (const d of dropped) r.drops[d.reason] = (r.drops[d.reason] ?? 0) + 1
  r.sources = kept.map((s, i) => researchSource(s, `S${i}`))
  r.earlier = earlierPool(candidates, earlier)
  const facts = [...r.sources.flatMap(s => s.facts), ...r.earlier.flatMap(e => e.facts)]
  r.support = { facts: facts.length, found: facts.filter(f => f.found).length }
}

/** Whether the sources extracted keep a report besides the original. */
const confirmed = (judged: Judged[]) => keepExtracted(judged).kept.some(s => !s.isOriginal)

/** What step 8's checks read besides the draft. */
export interface CheckContext {
  facts: ReadonlyMap<string, PoolFact>
  sources: ResearchSource[]
  call: Call
}

/** The fields the checks and repairs read: every published field of a draft (a later pass's article has no gate fields). */
export type ArticleText = Pick<
  Draft,
  'titleLabel' | 'title' | 'story' | 'whyThisMatters' | 'caveats' | 'summary' | 'marketingBlurb' | 'quote' | 'quoteAttribution' | 'quoteSourceId'
>

/** What the checks and repairs record as they go: research's run, or a later pass's update. */
export interface CheckState<D extends ArticleText> {
  /** The last draft checked. */
  draft: D | null
  checks: CheckPass[]
  /** What the checks found in each item as it stands. */
  problems: CitationProblem[]
  /** Whether a repair was asked for. */
  rewritten: boolean
}

/**
 * Step 8's checks: on the first draft every item, on a repair round's draft the rewritten items
 * alone (`labels`), so each failing item carries the fact check's key judgment. The deterministic
 * citation and copying checks, and one fact-check call that judges each item for support (those with
 * evidence or number hints; the title, summary and blurb against every fact of the pool, which the
 * prompt then holds once) and for copying against the outside sources' own words, and the key
 * quote, its last item, for faithfulness to the source it names (never for copying; one naming no
 * source of the run fails in code instead, and no call is made when nothing is left to judge). A
 * number the code does not find in an item's evidence, and a key quote whose words it does not find
 * in its source, are hints for that call, never problems by themselves. A problem only code finds is
 * never key. An item the answer leaves out is recorded as unjudged, and fails nothing. `skipped`
 * when the budget skipped the fact check. Exported for a later pass, which checks its rewritten sections alone.
 */
export async function checkDraft(draft: ArticleText, ctx: CheckContext, labels?: ReadonlySet<string>): Promise<CheckPass | 'skipped'> {
  const lines = sourceLines(ctx.sources)
  const sourceIds = new Set(ctx.sources.map(s => s.id))
  const inScope = (label: string) => !labels || labels.has(label)
  const quote = checkedQuote(draft, lines, sourceIds)
  const items = [...checkedItems(draft, ctx.facts), ...(quote ? [quote] : [])].filter(c => inScope(c.item.label))
  // The article's names and figures are the facts', not a source's expression: they do not count toward a run
  const copying = checkCopying(
    items.map(({ item }) => item),
    ctx.sources,
    config.research.copiedRunWords,
    { namesFree: true },
  )
  const prompt = () =>
    buildFactCheckPromptParts(
      items.map(({ item, evidence, againstPool, numberHints, quote }): CheckedItem => ({
        label: item.label,
        text: item.text,
        facts: againstPool ? 'pool' : evidence,
        numbersNotFound: numberHints,
        quote,
      })),
      lines,
      [...ctx.facts.values()],
      { article: true },
    )
  const res: StepAnswer<FactCheck> = items.length === 0 ? { parsed: { items: [] }, outcome: 'ok' } : await ctx.call('fact-check', factCheckSchema, prompt())
  if (res.outcome === 'skipped') return 'skipped'
  const answer = required(res, 'fact-check')
  const coded = [...checkCitations(draft, ctx.facts), ...quoteProblems(draft, sourceIds)].filter(p => inScope(p.label))
  return {
    problems: [...coded, ...copying.problems, ...judgedProblems(answer, items, lines)],
    longestRuns: copying.longestRuns,
    unjudged: unjudgedLabels(answer, items),
    numberHints: items.filter(c => c.numberHints.length > 0).map(c => ({ label: c.item.label, numbers: c.numberHints })),
    ...(labels ? { rechecked: [...labels] } : {}),
  }
}

/** Keeps a rewritten draft once its `rewritten` items were checked again; false, keeping nothing, when the budget skipped that check. */
export async function recheck<D extends ArticleText>(draft: D, rewritten: string[], ctx: CheckContext, r: CheckState<D>): Promise<boolean> {
  const pass = await checkDraft(draft, ctx, new Set(rewritten))
  if (pass === 'skipped') return false
  r.draft = draft
  r.checks.push(pass)
  r.problems = afterRecheck(r.problems, { problems: pass.problems, rechecked: rewritten })
  return true
}

/**
 * A summary or blurb still failing after the rounds, for any reason, or a title still failing on
 * copying alone (`derivableLabels`), written again from the kept story paragraphs alone, which hold
 * no source's words and passed the fact check, and checked once more; only when nothing else ends
 * the run. The draft as last checked.
 */
async function deriveFields<D extends ArticleText>(draft: D, ctx: CheckContext, r: CheckState<D>): Promise<D> {
  const labels = derivableLabels(r.problems)
  if (labels.length === 0) return draft
  const rest = dropFailing(
    draft,
    r.problems.filter(p => !labels.includes(p.label)),
  )
  if ('failed' in rest) return draft
  const res = await ctx.call('derive', deriveSchema, buildDerivePrompt({ titleLabel: draft.titleLabel, paragraphs: rest.draft.story.map(p => p.text) }))
  if (res.outcome === 'skipped') return draft
  r.rewritten = true
  const derived = withDerived(draft, withoutWriterNotes(required(res, 'derive')), labels)
  return derived.rewritten.length > 0 && (await recheck(derived.draft, derived.rewritten, ctx, r)) ? derived.draft : draft
}

/**
 * The opening paragraph still failing after the rounds, for any reason, written again from the facts
 * it cited, as their statements give them (never their sources' sentences), beside the kept later
 * paragraphs, and checked once more (since 2026-12-01); only when nothing else ends the run, the
 * title, summary or blurb that `deriveFields` may still write again aside. It keeps only ids of the
 * facts it was given and must cite one; an answer that does neither, or a call that fails, leaves the
 * draft as it was. The draft as last checked.
 */
async function rewriteLead<D extends ArticleText>(draft: D, ctx: CheckContext, r: CheckState<D>): Promise<D> {
  const label = LABELS.story(0)
  const opening = draft.story[0]
  if (!opening || !r.problems.some(p => p.label === label)) return draft
  const derivable = derivableLabels(r.problems)
  const rest = dropFailing(
    draft,
    r.problems.filter(p => p.label !== label && !derivable.includes(p.label)),
  )
  if ('failed' in rest) return draft
  const facts = opening.factIds.flatMap(id => ctx.facts.get(id) ?? [])
  if (facts.length === 0) return draft
  const prompt = buildLeadPrompt({ titleLabel: draft.titleLabel, facts, paragraphs: rest.draft.story.slice(1).map(p => p.text) })
  const res = await ctx.call('derive', leadSchema, prompt)
  if (res.outcome === 'skipped' || res.parsed === null) return draft
  r.rewritten = true
  const answer = withoutWriterNotes(res.parsed)
  const text = answer.text.trim()
  const factIds = answer.factIds.filter(id => facts.some(f => f.id === id))
  if (text === '' || factIds.length === 0) return draft
  const next: D = { ...draft, story: [{ ...opening, text, factIds }, ...draft.story.slice(1)] }
  return (await recheck(next, [label], ctx, r)) ? next : draft
}

/**
 * Targeted repair (owner decision 2026-11-13, ADR-0058): up to `config.research.repairRounds`
 * rounds, each rewriting only the items still failing, with their problems, and checking those
 * alone; an item that passed is frozen. A round whose answer changes nothing ends the rounds; a
 * call the budget skips ends the repair, and a repair it left unchecked is never kept. Then the
 * derived fields (`deriveFields`). The draft as last checked. Exported for a later pass, whose
 * rewritten sections take the same rounds.
 */
export async function repairDraft<D extends ArticleText>(
  draft: D,
  input: Pick<WriteInput, 'sources' | 'earlier'>,
  ctx: CheckContext,
  r: CheckState<D>,
): Promise<D> {
  let current = draft
  for (let round = 0; round < config.research.repairRounds && r.problems.length > 0; round++) {
    const targets = repairTargets(current, r.problems)
    const prompt = buildRepairPromptParts({ sources: input.sources, earlier: input.earlier, story: storyItems(current), repairs: targets })
    const res = await ctx.call('rewrite', repairSchema, prompt)
    if (res.outcome === 'skipped') return current
    // Asked for once the call ran, whatever its answer: empty, unchanged or unparseable
    r.rewritten = true
    const repaired = withRepairs(current, withoutWriterNotes(required(res, 'rewrite')), targets)
    if (repaired.rewritten.length === 0) break
    if (!(await recheck(repaired.draft, repaired.rewritten, ctx, r))) return current
    current = repaired.draft
  }
  return deriveFields(await rewriteLead(current, ctx, r), ctx, r)
}

/**
 * Steps 7-8: write and check every item, then repair the failing ones (`repair`). Paragraphs and
 * bullets that still fail are dropped (`r.problems` keeps them), unless `dropFailing` refuses, as it
 * does for a draft with nothing in a part even when it passed, for which no repair is asked; a key
 * quote that still fails is dropped too, and never ends the run. Each pass is kept in `r.checks`.
 */
async function writeChecked(input: WriteInput, facts: ReadonlyMap<string, PoolFact>, call: Call, r: StoryResearch): Promise<Draft> {
  const ctx: CheckContext = { facts, sources: r.sources, call }
  const draft = withoutWriterNotes(required(await call('write', writeSchema, buildWritePromptParts(input)), 'write'))
  r.draft = draft
  const first = await checkDraft(draft, ctx)
  if (first === 'skipped') throw new Stop('budget')
  r.checks.push(first)
  r.problems = first.problems
  // No repair gives a draft the part it has nothing in, and the run ends on it anyway
  const repaired = 'failed' in dropFailing(draft, []) ? draft : await repairDraft(draft, input, ctx, r)
  const kept = dropFailing(repaired, r.problems)
  if ('failed' in kept) {
    r.failedOn = kept.failedOn
    throw new Stop(kept.failed, 'draft_failed_check')
  }
  r.draft = withoutFailedQuote(kept.draft, r.problems)
  return r.draft
}

/** What a research pass tells the coverage steps (`extractCoverage`); research's own run tells them nothing. */
export interface CoverageOptions {
  /** Pages not read again (`normalizedUrl`): those the story's pool holds or left out. */
  known?: ReadonlySet<string>
  /** The queries to search over `window` of those written, in order (a pass skips those made before over the same days). */
  pickQueries?: (queries: { query: string; language: string }[], window: SearchWindow) => { query: string; language: string }[]
  /**
   * A later pass's window, from the last pass's day to now: what other outlets reported since. The
   * original article, which the pool holds, is not read again, and finding nothing new is no stop.
   */
  since?: SearchWindow
  /** A research pass's extraction: each fact with its structured fields (`coverageExtractionSchema`), so the pass makes no structure call for it. */
  structured?: boolean
  /** A research pass's plan steps, which a later pass may answer from its last pass's plan (`planSteps`). Unset: always asked. */
  plan?: PlanCall
}

/** What the coverage steps settled, which the write reads. */
export interface Coverage {
  articleDate: string
  window: SearchWindow
}

/**
 * Steps 1-6: own sources, queries, search, opt-outs and filter, one extraction per source and
 * earlier coverage, into `r.sources` and `r.earlier`. Throws research's stop on a fallback
 * (`fallbackOf` reads it): the facts already extracted stay in `r`.
 */
export async function extractCoverage(
  story: ResearchStory,
  deps: ResearchDeps,
  call: Call,
  r: StoryResearch,
  options: CoverageOptions = {},
): Promise<Coverage> {
  const o = story.original
  const articleDate = anchorDate(o.datePublished, o.dateCrawled).slice(0, 10)
  const window = options.since ?? searchWindow(articleDate, deps.latestDate)
  const plan = options.plan ?? askAlways
  const own = await ownSources(story, call, plan)
  const { found, queries } = await searchCoverage(story, articleDate, window, call, deps, r, plan, options.pickQueries)

  const known = options.known ?? new Set<string>()
  const isKnown = (c: CandidateSource) => known.has(normalizedUrl(c.url))
  const limits = config.research.sourceLimits
  // The syndication comparison, like the queries prompt (`QUERY_CONTENT_CHARS`), keeps the length it
  // read before the original was read further (2026-11-25): its first `other.textChars` characters
  const compared = o.content.slice(0, limits.other.textChars)
  /** Known pages, opt-outs and the filter over one search's candidates: the sources it selects. */
  const screen = async (ownFound: CandidateSource[], searchFound: CandidateSource[]) => {
    const fresh = { own: ownFound.filter(c => !isKnown(c)), search: searchFound.filter(c => !isKnown(c)) }
    const knownCount = ownFound.length + searchFound.length - fresh.own.length - fresh.search.length
    if (knownCount > 0) r.drops.known = (r.drops.known ?? 0) + knownCount
    const allowed = await dropOptedOut(fresh, deps.sourcePolicy)
    const filtered = filterCandidates({ original: { url: o.url, text: compared }, own: allowed.own, search: allowed.search, window })
    r.candidates += ownFound.length + searchFound.length
    for (const d of [...allowed.dropped, ...filtered.dropped]) r.drops[d.reason] = (r.drops[d.reason] ?? 0) + 1
    return filtered.selected
  }
  const selected = await screen(own, found)

  const original: ExtractInput = {
    origin: 'original',
    isOriginal: true,
    url: o.url,
    title: o.title,
    outlet: o.outlet,
    // The anchored date, so S0 shows the same day the window and the old-news cutoff use.
    date: articleDate,
    favicon: null,
    usedRawContent: false,
    text: o.content,
    maxFacts: limits.original.facts,
  }
  const used = new Set([story.id, ...selected.flatMap(s => (s.storyId ? [s.storyId] : []))])
  const earlierCandidates = story.earlier.filter(e => !used.has(e.id))
  const got = { judged: [] as Judged[], earlier: null as Earlier | null, extracted: false }
  /** Extracts these sources; the first batch also the original (a later pass reads none: its pool holds it) and our earlier stories. */
  const extract = async (sources: SelectedSource[]) => {
    const first = !got.extracted
    got.extracted = true
    const inputs: ExtractInput[] = [
      ...(first && !options.since ? [original] : []),
      ...sources.map(s => ({ ...s, isOriginal: false, maxFacts: limits.other.facts })),
    ]
    const res = await extractBatch(story, inputs, first ? earlierCandidates : null, call, deps, r, options.structured === true)
    got.judged.push(...res.judged)
    if (first) got.earlier = res.earlier
  }

  // A later pass takes whatever other outlets reported since, nothing included
  if (options.since) {
    await extract(selected)
    settlePool(got.judged, earlierCandidates, got.earlier, r)
    return { articleDate, window }
  }
  if (selected.length > 0) await extract(selected)
  // Nothing usable besides the article: one more search from another angle, its new pages extracted
  let reached = selected.length > 0
  if (!confirmed(got.judged)) {
    const seen = new Set([...own, ...found].map(c => normalizedUrl(c.url)))
    const more = await searchAgain(story, articleDate, window, queries, seen, call, deps, r)
    const extra = more.length > 0 ? await screen([], more) : []
    if (extra.length > 0) {
      reached = true
      await extract(extra)
    }
  }
  settlePool(got.judged, earlierCandidates, got.earlier, r)
  if (!reached) throw new Stop('no usable source', 'no_other_coverage')
  // Other reports passed the filter; the extraction read and dropped them, unless every one of its calls failed
  if (r.sources.length < 2) throw new Stop('no usable source', got.judged.some(s => !s.isOriginal) ? 'not_confirmed' : 'technical')
  return { articleDate, window }
}

/** Every fact the writer may cite, by id: the sources' and earlier stories' facts, and each one's publication date (`S2F0`). */
export function citableFacts(sources: ResearchSource[], earlier: ResearchEarlier[]): Map<string, PoolFact> {
  const dated = [...sources.flatMap(s => publishedFact(s.id, s.outlet, s.date)), ...earlier.flatMap(e => publishedFact(e.id, 'Actually Relevant', e.date))]
  return new Map([...sources.flatMap(s => s.facts), ...earlier.flatMap(e => e.facts), ...dated].map(f => [f.id, f]))
}

/** What a pass's article step writes from: the facts it may cite, apart from the sources the checks read (`r.sources`). */
export interface ArticleInput {
  story: ResearchStory
  coverage: Coverage
  sources: ResearchSource[]
  earlier: ResearchEarlier[]
}

/**
 * Steps 7-8 and the gate on evidence gathered before (a research pass's pool): the write from
 * `input`'s facts, the checks against every source in `r.sources`, the repair rounds, the derived
 * fields and the gate, into `r.verdict`. Never throws.
 */
export async function runPassArticle(input: ArticleInput, relevanceMin: number, call: Call, r: StoryResearch): Promise<void> {
  const write = {
    article: input.story.assess,
    articleDate: input.coverage.articleDate,
    oldBefore: input.coverage.window.start,
    sources: input.sources,
    earlier: input.earlier,
  }
  try {
    r.verdict = decideGate({ draft: await writeChecked(write, citableFacts(input.sources, input.earlier), call, r) }, relevanceMin)
  } catch (err) {
    r.verdict = decideGate(fallbackOf(err), relevanceMin)
  }
}

async function research(story: ResearchStory, deps: ResearchDeps, call: Call, r: StoryResearch): Promise<Draft> {
  const { articleDate, window } = await extractCoverage(story, deps, call, r)
  const facts = citableFacts(r.sources, r.earlier)
  return writeChecked({ article: story.assess, articleDate, oldBefore: window.start, sources: r.sources, earlier: r.earlier }, facts, call, r)
}

/** A stop's fallback reason and category; any other error is a technical fallback. */
export function fallbackOf(err: unknown): { failed: string; category: FallbackCategory } {
  return err instanceof Stop ? { failed: err.message, category: err.category } : { failed: `error: ${messageOf(err)}`, category: 'technical' }
}

/** A stop's reason, in our own words (a call that failed or that the budget skipped); null for an error thrown from outside the steps. */
export const stopReason = (err: unknown): string | null => (err instanceof Stop ? err.message : null)

/** A step call as the steps make it: recorded in `r.calls`, its answer unescaped. */
export type StepCaller = Call

export function recordingCall(call: ResearchCall, r: StoryResearch): StepCaller {
  return async (step, schema, prompt) => {
    const rec = await call(step, schema, prompt)
    r.calls.push({ step, outcome: rec.outcome, usage: rec.usage, costUsd: rec.costUsd, model: rec.model })
    // The prompts escape every fetched text, and the model copies the escapes into its answer
    return { parsed: rec.outcome === 'ok' ? unescapeXmlDeep(rec.parsed) : null, outcome: rec.outcome }
  }
}

/** A story's research before its first step. */
export function emptyResearch(storyId: string, optOutChecked: boolean): StoryResearch {
  return {
    storyId,
    calls: [],
    credits: 0,
    searches: [],
    candidates: 0,
    drops: {},
    sources: [],
    earlier: [],
    draft: null,
    rewritten: false,
    problems: [],
    checks: [],
    failedOn: null,
    support: { facts: 0, found: 0 },
    optOutChecked,
    verdict: { kind: 'fallback', reason: 'not run', category: 'technical' },
  }
}

/** Runs steps 1-8 for one story. Never throws: a failed research is the `fallback` verdict with its reason and category. */
export async function researchStory(story: ResearchStory, deps: ResearchDeps): Promise<StoryResearch> {
  const r = emptyResearch(story.id, deps.sourcePolicy !== undefined)
  const call = recordingCall(deps.call, r)
  try {
    r.verdict = decideGate({ draft: await research(story, deps, call, r) }, deps.relevanceMin)
  } catch (err) {
    r.verdict = decideGate(fallbackOf(err), deps.relevanceMin)
  }
  return r
}
