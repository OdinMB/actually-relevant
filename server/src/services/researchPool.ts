/**
 * A story's evidence pool as a research pass holds it (`.context/research-passes.md`, "The pool"):
 * its sources, its facts with their verdicts and status, the searches made and the pages read, and
 * the story's current article version. The types the pass pipeline reads and returns, a fact's
 * identity in the pool (`poolFactKey`), the story-level refs a new source or fact takes, and a pool
 * fact seen as research's and context's code reads a fact. No I/O: `passRecords.ts` maps the rows.
 */
import type { Extraction } from '../schemas/research.js'
import type { BackgroundItem, ResearchedStory, CitedText } from './researchedStory.js'
import type { ContextSlot } from '../schemas/storyContext.js'
import type { ContextFactData, FactVerdict } from './storyContextChecks.js'
import { normalizedUrl } from './researchFilter.js'
import type { ResearchEarlier, ResearchSource } from './researchPipeline.js'
import type { AppliedDraft } from './researchSwap.js'
import { factKey, oneOf } from './storyContextRecords.js'

export type PoolOrigin = 'original' | 'cluster' | 'neighbour' | 'search' | 'earlier'

/** A person a source quotes: the quote word for word, and their position as the extraction read it. */
export interface Voice {
  name: string
  role: string
  quote: string
  stance: string
}

export interface PoolSource {
  /** The row's id; null for a source this pass found. */
  id: string | null
  /** `S0` (the original), `S1`…, or `E1`… for our earlier stories: stable within the story. */
  ref: string
  origin: PoolOrigin
  /** The earlier story an `earlier` source stands for. */
  earlierStoryId: string | null
  /** Empty for an earlier story. */
  url: string
  outlet: string
  title: string
  /** `YYYY-MM-DD`, or null. */
  date: string | null
  kind: string
  country: string
  relation: string
  favicon: string | null
  usedRawContent: boolean
  voices: Voice[]
  optOutChecked: boolean
  firstPassId: string | null
}

/** The fields the structure call (or a gap search's extraction) gives a fact, as context stores them. */
export type StructuredFields = Pick<
  ContextFactData,
  'value' | 'valueHigh' | 'unit' | 'approx' | 'provisional' | 'counted' | 'place' | 'asOf' | 'credited' | 'creditedKind' | 'validity'
>

/** Which model and prompt version gave a judgment. */
export interface Judge {
  model: string
  promptVersion: string
}

export type FactStatus = 'unreviewed' | 'reviewed' | 'demoted'

export interface PoolFact {
  /** The row's id; null for a fact this pass found. */
  id: string | null
  /** `S2F3`: its source's ref and its number within that source, stable within the story. */
  ref: string
  sourceRef: string
  /** A fact offered from a linked earlier story: that story's pool fact. */
  reusedFromId: string | null
  supportingSentence: string
  passage: string | null
  supportFound: boolean
  statement: string
  measures: string
  /** The card slot a gap search's fact was extracted for. */
  slot: ContextSlot | null
  /** Null until a pass structured it. */
  structured: (StructuredFields & { by: Judge }) | null
  extractedBy: Judge
  verdict: FactVerdict
  verdictProblem: string | null
  /** Null while unjudged; a fact is checked once. */
  checkedBy: (Judge & { passId: string | null }) | null
  status: FactStatus
  firstPassId: string | null
  drop: { passId: string | null; reason: 'contradicted' | 'editor'; contradictedBy: string[] } | null
}

export interface PoolSearch {
  kind: 'coverage' | 'gap'
  slot: string | null
  angle: string | null
  query: string
  normalizedQuery: string
  windowStart: string | null
  windowEnd: string | null
  depth: string | null
  credits: number
  results: number
  cached: boolean
  /** Null for a search imported from a legacy run. */
  passId: string | null
}

/** A page a pass read and left out, never read again. */
export interface DroppedSource {
  url: string
  reason: string
  passId: string | null
}

export interface Pool {
  sources: PoolSource[]
  facts: PoolFact[]
  searches: PoolSearch[]
  dropped: DroppedSource[]
}

export const EMPTY_POOL: Pool = { sources: [], facts: [], searches: [], dropped: [] }

/** The text fields a researched version writes into the story's columns. */
export interface VersionFields {
  title: string | null
  titleLabel: string | null
  summary: string | null
  marketingBlurb: string | null
  quote: string | null
  quoteAttribution: string | null
  relevanceReasons: string | null
  antifactors: string | null
  emotionTag: string | null
}

/**
 * One changed section: `section` is where it is now (a dropped one: where it was), `from` where it
 * was in the version before, whose text `before` is. `from` is unique among a version's changes, where
 * `section` is not: a section rewritten after a dropped one moves up into the dropped one's label.
 */
export interface VersionChange {
  section: string
  from: string
  before: CitedText | null
  after: CitedText | null
}

/**
 * A version's article with each section's cited pool facts (the draft's fact ids, every one of them,
 * where the reader projection keeps one per source): what a later pass judges and rewrites.
 */
export type Article = AppliedDraft

export interface ArticleVersionData extends VersionFields {
  id: string | null
  number: number
  kind: 'first' | 'update' | 'legacy'
  status: 'current' | 'superseded' | 'reverted'
  passId: string | null
  research: ResearchedStory
  /** Null for a legacy version: its sections' facts are read from the projection's citations (`versionArticle`). */
  article: Article | null
  changes: VersionChange[]
  note: CitedText | null
  /**
   * The Background items the pass's background step kept, each sentence with every fact it cites
   * (`article_versions.background`): what a later pass keeps or writes again. Null (or absent) when
   * none was written: a legacy version, one made before 2026-12-03, or a step that failed; empty when
   * none passed. The projection (`research.background`) is what readers get of them.
   */
  background?: BackgroundItem[] | null
}

/** A fact's identity in its story's pool: context's `factKey` on its page, supporting sentence and statement. */
export const poolFactKey = (f: Pick<PoolFact, 'supportingSentence' | 'statement'>, source: Pick<PoolSource, 'url' | 'earlierStoryId'>): string =>
  factKey({ url: sourceKey(source), supportingSentence: f.supportingSentence, statement: f.statement })

/** A source's identity in its story's pool: its normalized address, or `story:<id>` for an earlier story. */
export const sourceKey = (s: Pick<PoolSource, 'url' | 'earlierStoryId'>): string => (s.earlierStoryId ? `story:${s.earlierStoryId}` : normalizedUrl(s.url))

const numberAfter = (prefix: string) => (ref: string) => {
  const m = new RegExp(`^${prefix}(\\d+)$`).exec(ref)
  return m ? Number(m[1]) : -1
}

/** The next free source ref of a kind: `S<n>` for a page, `E<n>` for an earlier story (`S0` is the original's). */
export function nextSourceRef(refs: readonly string[], earlier: boolean): string {
  const prefix = earlier ? 'E' : 'S'
  const top = Math.max(earlier ? 0 : -1, ...refs.map(numberAfter(prefix)))
  return `${prefix}${top + 1}`
}

/** The next free fact ref of a source: `S2F<n>`. */
export function nextFactRef(sourceRef: string, refs: readonly string[]): string {
  const top = Math.max(0, ...refs.map(numberAfter(`${sourceRef}F`)))
  return `${sourceRef}F${top + 1}`
}

/** A fact that may be shown or offered: supported by its check and not demoted. */
export const usable = (f: Pick<PoolFact, 'verdict' | 'status'>): boolean => f.verdict === 'supported' && f.status !== 'demoted'

const RELATIONS = ['same-development', 'background', 'off-topic'] as const
const KINDS = ['news-report', 'analysis', 'opinion', 'press-release', 'official-body', 'other'] as const

const researchFact = (f: PoolFact) => ({
  id: f.ref,
  statement: f.statement,
  supportingSentence: f.supportingSentence,
  measures: f.measures,
  found: f.supportFound,
})

/** A pool page with the facts given, as research's write, checks and projection read a source. */
export function asResearchSource(s: PoolSource, facts: PoolFact[]): ResearchSource {
  return {
    id: s.ref,
    origin: s.origin === 'earlier' ? 'search' : s.origin,
    url: s.url,
    title: s.title,
    outlet: s.outlet,
    date: s.date,
    favicon: s.favicon,
    usedRawContent: s.usedRawContent,
    kind: oneOf<Extraction['kind']>(s.kind, KINDS, 'other'),
    country: s.country,
    relation: oneOf<Extraction['relation']>(s.relation, RELATIONS, 'background'),
    facts: facts.map(researchFact),
    voices: s.voices,
  }
}

/** One of our earlier stories in the pool, with the facts given, as research's write reads it. */
export function asResearchEarlier(s: PoolSource, facts: PoolFact[]): ResearchEarlier {
  return {
    id: s.ref,
    storyId: s.earlierStoryId ?? '',
    slug: null,
    title: s.title,
    date: s.date ?? '',
    relation: 'background',
    facts: facts.map(researchFact),
  }
}

/** The pool's pages and earlier stories as research reads them, each with the facts `keep` lets through. */
export function researchView(
  pool: Pick<Pool, 'sources' | 'facts'>,
  keep: (f: PoolFact) => boolean = () => true,
): { sources: ResearchSource[]; earlier: ResearchEarlier[] } {
  const factsOf = (s: PoolSource) => pool.facts.filter(f => f.sourceRef === s.ref && keep(f))
  return {
    sources: pool.sources.filter(s => s.origin !== 'earlier').map(s => asResearchSource(s, factsOf(s))),
    earlier: pool.sources.filter(s => s.origin === 'earlier').map(s => asResearchEarlier(s, factsOf(s))),
  }
}

const UNSTRUCTURED = {
  value: null,
  valueHigh: null,
  unit: '',
  approx: 'exact' as const,
  provisional: false,
  counted: '',
  place: '',
  asOf: null,
  credited: '',
  creditedKind: null,
  validity: 'fixed' as const,
}

/** A pool fact as context's checks and cards read it: its structured fields, or none yet. */
export function contextFact(f: PoolFact, s: PoolSource): ContextFactData {
  const { by, ...fields } = f.structured ?? { ...UNSTRUCTURED, by: f.extractedBy }
  return {
    ref: f.ref,
    origin: f.passage !== null ? 'search' : 'research',
    reusedFromId: f.reusedFromId,
    slot: f.slot,
    source: { id: s.ref, url: s.url, outlet: s.outlet, title: s.title, date: s.date, kind: s.kind },
    supportingSentence: f.supportingSentence,
    passage: f.passage,
    supportFound: f.supportFound,
    statement: f.statement,
    ...fields,
    verdict: f.verdict,
    verdictProblem: f.verdictProblem,
    model: by.model,
    promptVersion: by.promptVersion,
  }
}

/**
 * The pool's page facts with structured fields, as context's checks and cards read them (cited
 * earlier stories' facts among them): a context run's facts, and what a pass's cards cite.
 */
export function cardFacts(pool: Pick<Pool, 'sources' | 'facts'>): ContextFactData[] {
  return pool.sources
    .filter(s => s.origin !== 'earlier')
    .flatMap(s => pool.facts.filter(f => f.sourceRef === s.ref && f.structured !== null).map(f => contextFact(f, s)))
}
