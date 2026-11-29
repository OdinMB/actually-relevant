/**
 * The context cards' one runner (`.context/story-context.md`, "The cards"; ADR-0085): for each
 * registered card type (`contextCardTypes.ts`) it frames one question about the story, searches for
 * its answer, extracts and checks what it finds, and drafts the card from that, then runs the box
 * code checks and the box check over every card. It knows no type: a type's question, search hint,
 * draft rules, visuals and limits are its definition's. Used by the context step
 * (`buildStoryContext`) and a research pass's cards (`researchPassCards.ts`), each injecting its
 * search, its opt-out policy and its fact check (`checkFacts` over its own record). No I/O of its
 * own; it writes nothing.
 */
import { config } from '../config.js'
import { chunks } from '../lib/chunks.js'
import { buildDraftPromptParts, buildQuestionPromptParts, type CardFact } from '../prompts/contextCards.js'
import { buildContextExtractionPromptParts, type StoryText } from '../prompts/storyContext.js'
import { buildFactCheckPromptParts } from '../prompts/research.js'
import { questionSchema, writtenBoxOf, type CardDraft } from '../schemas/contextCards.js'
import { factCheckSchema, type FactCheck } from '../schemas/research.js'
import { contextExtractionSchema, type ContextSlot } from '../schemas/storyContext.js'
import { publishedDay, supportFound } from './researchChecks.js'
import { sourceLines, type WordingSource } from './researchCopying.js'
import { domainOf, dropOptedOut, type CandidateSource } from './researchFilter.js'
import { CARD_TYPES, type CardType } from './contextCardTypes.js'
import {
  applyBoxVerdicts,
  boxCheckItems,
  boxCopying,
  promptItems,
  renderFact,
  resolveVisuals,
  structuralBoxes,
  wordingSources,
  type BoxItem,
  type ContextFactData,
  type DraftBox,
  type FactSource,
} from './storyContextChecks.js'
import { layoutSpots, type StoryLayout } from './storyContextLayout.js'
import {
  CONTEXT_PROMPT_VERSIONS,
  required,
  structured,
  type ContextDeps,
  type ContextRunRecord,
  type ContextStepCall,
  type SearchRecord,
} from './storyContextPipeline.js'
import { factKey } from './storyContextRecords.js'
import { normalizedQuery, passageAround, pickNewSources, type ContextSearchAnswer } from './storyContextSources.js'
import { isCurrent, type ValidityWindows } from './storyContextVisuals.js'

/** What one card type's question came to, as the run's record keeps it (`ContextRunRecord.questions`). */
export interface CardQuestion {
  /** The type's name: `explainer`, `comparison` … */
  card: string
  slot: ContextSlot
  asked: boolean
  question: string
  subject: string
  query: string
  /** Searched this run; false when not asked, or when an earlier run or pass made the query (`skippedSearches`). */
  searched: boolean
  /** Facts the search found that the fact check supported. */
  found: number
  /** Facts held before the run that the question named as answering part of it. */
  held: number
  /** A draft call was made: some fact was there to draft from. */
  drafted: boolean
  /** The draft answered the question; null without a draft. */
  answered: boolean | null
}

export interface CardsInput {
  story: StoryText
  title: string
  summary: string
  /** `YYYY-MM-DD`: facts are judged current on it. */
  storyDay: string
  layout: StoryLayout
  /** The facts already held and supported, which a question may name and a card cite. */
  held: ContextFactData[]
  /** Pages not picked again: those known, their domains, and those read before. */
  known: { urls: string[]; domains: string[]; read: string[] }
  /** The number the first new source takes (`S<n>`). */
  firstSource: number
  /** Each held source's voices, by source id, for the copying check. */
  voices: ReadonlyMap<string, WordingSource['voices']>
  /** Queries an earlier run or pass made (`normalizedQuery`): not made again. */
  madeQueries: readonly string[]
}

export interface CardsDeps extends Pick<ContextDeps, 'search' | 'sourcePolicy'> {
  /** The figure, record and fact check on the facts the searches found (`checkFacts`): each fact with its verdict. */
  check(facts: ContextFactData[]): Promise<ContextFactData[]>
}

export interface CardsResult {
  /** The kept cards, in the types' order. */
  boxes: DraftBox[]
  /** The facts the searches found, with their verdicts (rejected and unjudged included). */
  found: ContextFactData[]
  /** Every fact a card was offered, by ref: the found ones supported and the held ones named. */
  offered: Map<string, ContextFactData>
  writer: { model: string; promptVersion: string } | null
  structural: number
  judged: number
  failed: number
}

const WINDOWS = (): ValidityWindows => ({ fastDays: config.storyContext.fastValidDays, slowDays: config.storyContext.slowValidDays })

const asCandidate = (r: ContextSearchAnswer['results'][number]): CandidateSource => ({
  origin: 'search',
  url: r.url,
  title: r.title,
  outlet: '',
  date: r.date,
  passages: r.text,
  rawContent: null,
  favicon: null,
})

const cardFact = (f: ContextFactData, storyDay: string, windows: ValidityWindows): CardFact => ({
  id: f.ref,
  text: renderFact(f),
  outlet: f.source.outlet,
  date: f.source.date,
  current: isCurrent({ ...f, sourceDate: f.source.date }, storyDay, windows),
})

interface Asked {
  type: CardType
  record: CardQuestion
  /** The held facts the question named. */
  named: ContextFactData[]
}

/**
 * Steps 1-3: one question per type, all at once. A call that gives no answer throws once every
 * question has answered, so each call is recorded.
 */
async function askQuestions(input: CardsInput, types: readonly CardType[], call: ContextStepCall, windows: ValidityWindows): Promise<Asked[]> {
  const facts = input.held.map(f => cardFact(f, input.storyDay, windows))
  const byRef = new Map(input.held.map(f => [f.ref, f]))
  const answers = await Promise.all(types.map(type => call('question', questionSchema, buildQuestionPromptParts(type, { story: input.story, facts }))))
  return types.map((type, i) => {
    const q = required(answers[i]!, 'question')
    const asked = q.ask && q.question.trim() !== '' && q.query.trim() !== ''
    const named = asked ? [...new Set(q.factIds)].flatMap(id => byRef.get(id) ?? []) : []
    return {
      type,
      named,
      record: {
        card: type.name,
        slot: type.slot,
        asked,
        question: asked ? q.question.trim() : '',
        subject: asked ? q.subject.trim() : '',
        query: asked ? q.query.trim() : '',
        searched: false,
        found: 0,
        held: named.length,
        drafted: false,
        answered: null,
      },
    }
  })
}

/**
 * Steps 4-6 of the cards: each asked question's search, unless an earlier run or pass made the
 * query; the opt-out and source filter; one extraction per new source, for that source's question.
 * Every search is waited for: one that failed after its retries throws, but those that completed
 * were billed, so their credits are added to `spent` and their records kept first.
 */
async function findAnswers(
  input: CardsInput,
  asked: Asked[],
  deps: CardsDeps,
  call: ContextStepCall,
  record: ContextRunRecord,
  spent: { credits: number },
): Promise<ContextFactData[]> {
  const made = new Set(input.madeQueries.map(normalizedQuery))
  const seen = new Set<string>()
  const toSearch: Asked[] = []
  for (const a of asked.filter(a => a.record.asked)) {
    const key = normalizedQuery(a.record.query)
    if (!key || seen.has(key)) continue
    seen.add(key)
    if (made.has(key)) record.skippedSearches.push({ slot: a.type.slot, query: a.record.query })
    else toSearch.push(a)
  }
  if (toSearch.length === 0) return []
  for (const a of toSearch) a.record.searched = true

  const settled = await Promise.allSettled(toSearch.map(a => deps.search({ query: a.record.query, recent: a.type.search.recent, endDate: input.storyDay })))
  const searchRecord = (a: Asked, answer: ContextSearchAnswer, kept: string[]): SearchRecord => ({
    slot: a.type.slot,
    wanted: a.record.question,
    query: a.record.query,
    recent: a.type.search.recent,
    cached: answer.cached,
    credits: answer.credits,
    results: answer.results.length,
    kept,
  })
  const completed = settled.flatMap((r, i) => (r.status === 'fulfilled' ? [{ a: toSearch[i]!, answer: r.value }] : []))
  spent.credits += completed.reduce((sum, { answer }) => sum + answer.credits, 0)
  record.searches.push(...completed.map(({ a, answer }) => searchRecord(a, answer, [])))
  const failure = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected')
  if (failure) throw failure.reason

  const first = record.searches.length - completed.length
  const allowed = await Promise.all(
    completed.map(async ({ answer }, i) => {
      const { search, dropped } = await dropOptedOut({ own: [], search: answer.results.map(asCandidate) }, deps.sourcePolicy)
      record.sourceDrops.push(...dropped.map(d => ({ url: d.url, search: first + i, reason: 'opt-out' as const })))
      const urls = new Set(search.map(c => c.url))
      return { results: answer.results.filter(r => urls.has(r.url)) }
    }),
  )
  const { picked, drops } = pickNewSources(allowed, input.known)
  record.sourceDrops.push(...drops.map(d => ({ ...d, search: first + d.search })))
  completed.forEach(({ a, answer }, i) => {
    record.searches[first + i] = searchRecord(
      a,
      answer,
      picked.filter(p => p.search === i).map(p => p.result.url),
    )
  })

  const extracted = await Promise.all(
    picked.map(async (p, k) => {
      const a = completed[p.search]!.a
      const id = `S${input.firstSource + k}`
      const res = await call(
        'extract',
        contextExtractionSchema,
        buildContextExtractionPromptParts({
          story: { title: input.title, summary: input.summary },
          wanted: [{ slot: a.type.slot, wanted: a.record.question }],
          source: { outlet: domainOf(p.result.url), url: p.result.url, date: publishedDay(p.result.date), title: p.result.title, text: p.result.text },
        }),
      )
      return { id, p, a, res }
    }),
  )
  const facts: ContextFactData[] = []
  for (const { id, p, a, res } of extracted) {
    if (res.parsed === null) {
      record.extractionDrops.push({ url: p.result.url, reason: res.outcome })
      continue
    }
    if (!res.parsed.usable) {
      record.extractionDrops.push({ url: p.result.url, reason: 'unusable' })
      continue
    }
    const source: FactSource = {
      id,
      url: p.result.url,
      outlet: res.parsed.outlet.trim() || domainOf(p.result.url),
      title: p.result.title,
      date: publishedDay(p.result.date),
      kind: res.parsed.kind,
    }
    const same = new Set<string>()
    let n = 0
    for (const f of res.parsed.facts.slice(0, 5)) {
      // A fact without a statement or a sentence fails its structure; one the page gave twice counts once, by the key a pool holds it under
      const key = factKey({ url: p.result.url, supportingSentence: f.supportingSentence, statement: f.statement })
      if (!f.statement.trim() || !f.supportingSentence.trim() || same.has(key)) {
        record.facts.leftOut++
        continue
      }
      same.add(key)
      facts.push({
        ref: `${id}F${++n}`,
        origin: 'search',
        reusedFromId: null,
        // The question's slot, whatever the extraction named: it tells which card a fact was found for
        slot: a.type.slot,
        source,
        supportingSentence: f.supportingSentence,
        passage: passageAround(p.result.text, f.supportingSentence),
        supportFound: supportFound(f.supportingSentence, p.result.text),
        statement: f.statement,
        ...structured(f, source.date),
        verdict: 'unjudged',
        verdictProblem: null,
        model: res.model,
        promptVersion: CONTEXT_PROMPT_VERSIONS.extract,
      })
    }
  }
  record.facts.search += facts.length
  return facts
}

/**
 * The box code checks and the box check over every drafted card (as the write's were): the caps
 * and citations (`structuralBoxes`, each card under its type's limits and only its own offered
 * facts), the visuals as they would be shown, the box check's verdicts and the copying check. No
 * repair (ADR-0061).
 */
async function checkCards(
  drafts: { type: CardType; draft: CardDraft; offered: ContextFactData[] }[],
  input: CardsInput,
  call: ContextStepCall,
  record: ContextRunRecord,
  windows: ValidityWindows,
): Promise<{ boxes: DraftBox[]; structural: number; judged: number; failed: number }> {
  const spots = layoutSpots(input.layout)
  let structural = 0
  const written: DraftBox[] = []
  for (const { type, draft, offered } of drafts) {
    const checked = structuralBoxes({ boxes: [writtenBoxOf(draft, type.slot, type.visuals)] }, new Set(offered.map(f => f.ref)), spots, {
      boxes: 1,
      sentences: type.limits.sentences,
      tiles: type.limits.tiles,
    })
    record.boxDrops.push(...checked.drops.map(d => ({ ...d, label: d.label.replace(/^Box 1\b/, `The ${type.name} card`) })))
    structural += checked.structural
    written.push(...checked.boxes)
  }
  if (written.length === 0) return { boxes: [], structural, judged: 0, failed: 0 }
  const all = [...new Map(drafts.flatMap(d => d.offered).map(f => [f.ref, f])).values()]
  const factMap = new Map(all.map(f => [f.ref, f]))
  const resolved = resolveVisuals(written, factMap, input.storyDay, windows)
  record.boxDrops.push(...resolved.drops)
  const items = boxCheckItems(resolved.boxes, factMap, input.storyDay, windows)
  for (const it of items) if (it.checked.numberHints.length > 0) record.numberHints.push({ label: it.checked.item.label, numbers: it.checked.numberHints })
  const wording = wordingSources(all, input.voices)
  const lines = sourceLines(wording)
  const answers: { answer: FactCheck; items: BoxItem[] }[] = []
  for (const batch of chunks(items, config.storyContext.checkBatchSize)) {
    const answer = required(await call('box-check', factCheckSchema, buildFactCheckPromptParts(promptItems(batch.map(b => b.checked)), lines, [])), 'box-check')
    answers.push({ answer, items: batch })
  }
  const verdicts = applyBoxVerdicts(resolved.boxes, items, answers, lines, boxCopying(resolved.boxes, wording, config.research.copiedRunWords))
  record.boxDrops.push(...verdicts.drops)
  return { boxes: verdicts.boxes, structural, judged: verdicts.judged, failed: verdicts.failed }
}

/**
 * The cards of one story: every type's question, the searches for the questions asked, the checks
 * on what they found (`deps.check`), one draft per question that has a fact to draft from, then the
 * box checks. A type that asks nothing, finds nothing and holds nothing, or whose draft does not
 * answer its question, gets no card. A required call that gives no answer, and a failed search,
 * throw: the caller ends the cards as a technical failure.
 */
export async function runCards(
  input: CardsInput,
  deps: CardsDeps,
  call: ContextStepCall,
  record: ContextRunRecord,
  spent: { credits: number },
  types: readonly CardType[] = CARD_TYPES,
): Promise<CardsResult> {
  const windows = WINDOWS()
  const asked = await askQuestions(input, types, call, windows)
  record.questions = asked.map(a => a.record)
  const found = await findAnswers(input, asked, deps, call, record, spent)
  const checked = found.length > 0 ? await deps.check(found) : []

  const toDraft = asked.flatMap(a => {
    if (!a.record.asked) return []
    const own = checked.filter(f => f.verdict === 'supported' && f.slot === a.type.slot)
    a.record.found = own.length
    const offered = [...a.named, ...own]
    return offered.length > 0 ? [{ a, offered }] : []
  })
  const answers = await Promise.all(
    toDraft.map(({ a, offered }) =>
      call(
        'draft',
        a.type.schema,
        buildDraftPromptParts(a.type, { story: input.story, question: a.record.question, facts: offered.map(f => cardFact(f, input.storyDay, windows)) }),
      ),
    ),
  )
  const drafts = toDraft.flatMap(({ a, offered }, i) => {
    const draft = required(answers[i]!, 'draft') as CardDraft
    a.record.drafted = true
    a.record.answered = draft.answered
    return draft.answered ? [{ type: a.type, draft, offered }] : []
  })
  const model = answers.find(r => r.parsed !== null)?.model ?? null
  const cards = await checkCards(drafts, input, call, record, windows)
  return {
    boxes: cards.boxes,
    found: checked,
    offered: new Map(toDraft.flatMap(d => d.offered).map(f => [f.ref, f])),
    writer: model === null ? null : { model, promptVersion: CONTEXT_PROMPT_VERSIONS.draft },
    structural: cards.structural,
    judged: cards.judged,
    failed: cards.failed,
  }
}
