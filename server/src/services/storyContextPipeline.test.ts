import { describe, it, expect } from 'vitest'
import { ZERO_USAGE } from '../lib/llmUsage.js'
import { promptText } from '../lib/promptCache.js'
import { TavilyError } from '../lib/tavily.js'
import type { CardDraft, CardQuestionAnswer } from '../schemas/contextCards.js'
import type { ContextExtraction, CreditAnswer, FigureAnswer, PlaceAnswer } from '../schemas/storyContext.js'
import { contextFact } from '../test/contextFixtures.js'
import {
  buildStoryContext,
  CONTEXT_PROMPT_VERSIONS,
  type ContextDeps,
  type ContextInput,
  type ContextStep,
  type EarlierWork,
  type ReusableFact,
} from './storyContextPipeline.js'
import { factKey } from './storyContextRecords.js'
import type { ContextSearchAnswer, ContextSearchRequest } from './storyContextSources.js'

const input = (over: Partial<ContextInput> = {}): ContextInput => ({
  storyId: 'story-1',
  title: 'Indonesia peat fires burn 2.88 million hectares',
  summary: 'Fires in Indonesia burned 2.88 million hectares.',
  storyDay: '2026-11-14',
  layout: {
    paragraphs: [{ id: 'P1', text: 'Fires burned 2.88 million hectares across Indonesia.', sourceUrls: ['https://orig.example/a'] }],
    points: [{ id: 'W1', text: 'Smoke reaches millions of people.', sourceUrls: ['https://orig.example/a'] }],
    caveats: ['Counts vary between agencies.'],
  },
  researchRunId: 'rr-1',
  sources: [
    {
      id: 'S0',
      url: 'https://orig.example/a',
      title: 'Fires',
      outlet: 'Orig',
      date: '2026-11-12',
      kind: 'news-report',
      facts: [
        {
          id: 'S0F1',
          statement: 'Fires burned 2.88 million hectares.',
          supportingSentence: 'Fires have burned 2.88 million hectares.',
          measures: 'area burned',
          found: true,
        },
        {
          id: 'S0F2',
          statement: 'The 2015 fires burned 2.6 million hectares.',
          supportingSentence: 'In 2015, 2.6 million hectares burned.',
          measures: '',
          found: true,
        },
      ],
      voices: [],
    },
  ],
  reusable: [],
  ...over,
})

const fields = {
  value: null,
  valueHigh: null,
  unit: '',
  approx: 'exact' as const,
  provisional: false,
  counted: '',
  place: '',
  asOf: '',
  credited: '',
  creditedKind: 'none' as const,
  validity: 'fixed' as const,
}

const NO_QUESTION: CardQuestionAnswer = { ask: false, question: '', subject: '', query: '', factIds: [] }

/** A card's question with its search. */
const ask = (question: string, query: string, factIds: string[] = []): CardQuestionAnswer => ({ ask: true, question, subject: 'peat', query, factIds })

/** A card's draft of one sentence citing `factIds`. */
const draft = (factIds: string[], over: Partial<CardDraft> = {}): CardDraft => ({
  answered: true,
  heading: 'What peat is',
  teaser: 'Peat burns underground',
  place: 'P1',
  sentences: [{ text: 'Peat is partly decayed plant soil.', factIds }],
  ...over,
})

type Card = 'explainer' | 'comparison'

interface Fakes {
  /** Each card's question; none asked for a card not named. */
  questions?: Partial<Record<Card, CardQuestionAnswer>>
  /** Each card's draft; one that does not answer for a card not named. */
  drafts?: Partial<Record<Card, CardDraft>>
  extract?: (prompt: string) => ContextExtraction | null
  /** The structure step's fields for a fact, by its id, over the figureless defaults. */
  structured?: Record<string, Partial<typeof fields>>
  /** The figure check's answer for a figure, by its id; `given` for every figure not named. */
  figures?: Record<string, FigureAnswer>
  /** The record check's answers for a fact, by its id; `stated` for every field not named, `none` where the fact has none. */
  records?: Record<string, { credited?: CreditAnswer; place?: PlaceAnswer }>
  /** Labels the checks reject. */
  reject?: string[]
  answers?: Record<string, ContextSearchAnswer>
  searchError?: Error
  optedOut?: string[]
}

const result = (url: string, text = 'Peat is soil made of partly decayed plants that can burn for months. Other text.') => ({
  url,
  title: `Title ${url}`,
  date: '2026-11-10',
  text,
})

const peatFact = {
  statement: 'Peat is partly decayed plant soil.',
  supportingSentence: 'Peat is soil made of partly decayed plants that can burn for months.',
  slot: 'response' as const,
  ...fields,
}

const cardOf = (prompt: string) => (/<CARD name="([^"]+)">/.exec(prompt)?.[1] ?? '') as Card

function fakeDeps(f: Fakes = {}) {
  const prompts: Partial<Record<ContextStep, string[]>> = {}
  const requests: ContextSearchRequest[] = []
  const deps: ContextDeps = {
    async call(step, _schema, sent) {
      const prompt = promptText(sent)
      prompts[step] = [...(prompts[step] ?? []), prompt]
      let parsed: unknown
      if (step === 'structure') parsed = { facts: [...prompt.matchAll(/<FACT id="([^"]+)"/g)].map(m => ({ id: m[1], ...fields, ...f.structured?.[m[1]!] })) }
      else if (step === 'figure-check')
        parsed = { figures: [...prompt.matchAll(/<FIGURE id="([^"]+)"/g)].map(m => ({ id: m[1], inSource: f.figures?.[m[1]!] ?? 'given' })) }
      else if (step === 'record-check')
        parsed = {
          facts: [...prompt.matchAll(/<FACT id="([^"]+)">\n(?:<STATEMENT>.*\n)?((?:<CREDITED>.*\n)?)((?:<PLACE>.*\n)?)/g)].map(m => ({
            id: m[1],
            credited: m[2] ? (f.records?.[m[1]!]?.credited ?? 'stated') : 'none',
            place: m[3] ? (f.records?.[m[1]!]?.place ?? 'stated') : 'none',
          })),
        }
      else if (step === 'question') parsed = f.questions?.[cardOf(prompt)] ?? NO_QUESTION
      else if (step === 'extract') parsed = f.extract ? f.extract(prompt) : { usable: true, kind: 'official-body', outlet: 'Agency', facts: [peatFact] }
      else if (step === 'draft') parsed = f.drafts?.[cardOf(prompt)] ?? draft([], { answered: false })
      else {
        const labels = [...prompt.matchAll(/<ITEM number="\d+" label="([^"]+)"/g)].map(m => m[1]!)
        parsed = {
          items: labels.map((label, i) => {
            const bad = (f.reject ?? []).includes(label)
            return { number: i + 1, supported: !bad, problem: bad ? 'not stated' : '', key: false, copiedSentence: '', followsSource: '' }
          }),
        }
      }
      return { parsed: parsed as never, outcome: parsed === null ? 'parse_failure' : 'ok', usage: ZERO_USAGE, costUsd: 0.001, model: `model-${step}` }
    },
    async search(request) {
      requests.push(request)
      if (f.searchError) throw f.searchError
      return f.answers?.[request.query] ?? { results: [result(`https://new-${requests.length}.example/a`)], credits: 1, cached: false }
    },
    sourcePolicy: { optedOut: async url => (f.optedOut ?? []).includes(url) },
  }
  return { deps, prompts, requests }
}

/** The explainer asks what peat is, and its search finds a page saying it. */
const explainerAsks: Fakes = { questions: { explainer: ask('What is peat, and why does it burn so long?', 'what is peat soil') } }

describe('buildStoryContext', () => {
  it('skips a story whose research run holds no facts', async () => {
    const { deps, prompts } = fakeDeps()
    const out = await buildStoryContext(input({ sources: [{ ...input().sources[0]!, facts: [] }] }), deps)
    expect(out).toMatchObject({ status: 'skipped', outcome: 'no-research', facts: [], boxes: [] })
    expect(prompts).toEqual({})
  })

  it('asks each card type its question from the checked facts, and with none asked searches and drafts nothing, storing every fact with its verdict', async () => {
    const { deps, requests, prompts } = fakeDeps({ reject: ['Fact S0F2'] })
    const out = await buildStoryContext(input(), deps)
    expect(requests).toEqual([])
    expect(prompts.draft).toBeUndefined()
    expect(out).toMatchObject({ status: 'completed', outcome: 'none-kept', boxes: [], writer: null })
    expect(out.facts.map(f => [f.ref, f.verdict, f.model, f.promptVersion])).toEqual([
      ['S0F1', 'supported', 'model-structure', CONTEXT_PROMPT_VERSIONS.structure],
      ['S0F2', 'rejected', 'model-structure', CONTEXT_PROMPT_VERSIONS.structure],
    ])
    expect(out.record.droppedFacts).toEqual([
      { ref: 'S0F2', text: 'The 2015 fires burned 2.6 million hectares.', verdict: 'rejected', problem: 'fails the fact check: not stated' },
    ])
    // One question a type, each its own card block; a rejected fact never reaches them
    expect(prompts.question!.map(cardOf)).toEqual(['explainer', 'comparison'])
    for (const p of prompts.question!) {
      expect(p).toContain('<FACT id="S0F1"')
      expect(p).not.toContain('S0F2')
    }
    expect(out.record.questions!.map(q => [q.card, q.slot, q.asked, q.searched, q.drafted, q.answered])).toEqual([
      ['explainer', 'key_term', false, false, false, null],
      ['comparison', 'compared', false, false, false, null],
    ])
    expect(out.record.calls.map(c => c.step)).toEqual(['structure', 'fact-check', 'question', 'question'])
  })

  it("searches each asked question's query at the story's day, recording the question as what it wanted", async () => {
    const { deps, requests } = fakeDeps({
      questions: {
        explainer: ask('What is peat?', 'what is peat soil'),
        comparison: ask('How does 2.88 million hectares compare with 2015?', 'indonesia fires 2015 area burned', ['S0F2']),
      },
    })
    const out = await buildStoryContext(input(), deps)
    expect(requests.map(r => [r.query, r.recent, r.endDate])).toEqual([
      ['what is peat soil', false, '2026-11-14'],
      ['indonesia fires 2015 area burned', false, '2026-11-14'],
    ])
    expect(out.record.searches.map(s => [s.slot, s.wanted, s.query])).toEqual([
      ['key_term', 'What is peat?', 'what is peat soil'],
      ['compared', 'How does 2.88 million hectares compare with 2015?', 'indonesia fires 2015 area burned'],
    ])
    // Each page is extracted for its own question only
    expect(out.record.questions!.map(q => [q.card, q.searched, q.found, q.held])).toEqual([
      ['explainer', true, 1, 0],
      ['comparison', true, 1, 1],
    ])
    // A found fact takes its question's slot, whatever the extraction named
    expect(out.facts.filter(f => f.origin === 'search').map(f => [f.ref, f.slot])).toEqual([
      ['S1F1', 'key_term'],
      ['S2F1', 'compared'],
    ])
  })

  it('searches a query two questions share once', async () => {
    const { deps, requests } = fakeDeps({ questions: { explainer: ask('What is peat?', 'Peat  Fires'), comparison: ask('How big?', 'peat fires') } })
    await buildStoryContext(input(), deps)
    expect(requests.map(r => r.query)).toEqual(['Peat  Fires'])
  })

  it('drafts a card from what its search found, checks it, and keeps it under its type’s box', async () => {
    const { deps, prompts } = fakeDeps({ ...explainerAsks, drafts: { explainer: draft(['S1F1']) } })
    const out = await buildStoryContext(input(), deps)
    expect(out.boxes).toEqual([
      {
        type: 'key_term',
        heading: 'What peat is',
        teaser: 'Peat burns underground',
        place: 'P1',
        sentences: [{ text: 'Peat is partly decayed plant soil.', factIds: ['S1F1'] }],
        visual: null,
      },
    ])
    expect(out.outcome).toBe('built')
    const s1 = out.facts.find(f => f.ref === 'S1F1')!
    expect(s1).toMatchObject({
      origin: 'search',
      slot: 'key_term',
      supportFound: true,
      verdict: 'supported',
      model: 'model-extract',
      source: { id: 'S1', outlet: 'Agency', kind: 'official-body', date: '2026-11-10' },
    })
    expect(s1.passage).toBe('Peat is soil made of partly decayed plants that can burn for months. Other text.')
    expect(out.writer).toEqual({ model: 'model-draft', promptVersion: CONTEXT_PROMPT_VERSIONS.draft })
    // The draft is shown its question and the facts found for it
    expect(prompts.draft).toHaveLength(1)
    expect(prompts.draft![0]).toContain('<QUESTION>What is peat, and why does it burn so long?</QUESTION>')
    expect(prompts.draft![0]).toContain('<FACT id="S1F1"')
    expect(prompts['box-check']![0]).toContain('Box 1 sentence 1')
    expect(out.record.questions![0]).toMatchObject({ card: 'explainer', drafted: true, answered: true })
    expect(out.record.calls.map(c => c.step)).toEqual(['structure', 'fact-check', 'question', 'question', 'extract', 'fact-check', 'draft', 'box-check'])
  })

  it('drafts from the held facts a question named when its search found nothing', async () => {
    const { deps, prompts } = fakeDeps({
      questions: { comparison: ask('How does it compare with 2015?', 'indonesia fires 2015', ['S0F2', 'S9F9']) },
      answers: { 'indonesia fires 2015': { results: [], credits: 1, cached: false } },
      drafts: { comparison: draft(['S0F2'], { heading: 'Bigger than 2015' }) },
    })
    const out = await buildStoryContext(input(), deps)
    expect(prompts.draft![0]).toContain('<FACT id="S0F2"')
    expect(prompts.draft![0]).not.toContain('<FACT id="S0F1"')
    expect(out.boxes.map(b => [b.type, b.heading])).toEqual([['compared', 'Bigger than 2015']])
    expect(out.record.questions![1]).toMatchObject({ held: 1, found: 0, drafted: true })
  })

  it('writes no card when nothing answers the question: no draft without a fact, none kept when the draft does not answer', async () => {
    const nothing = fakeDeps({ ...explainerAsks, reject: ['Fact S1F1'] })
    const none = await buildStoryContext(input(), nothing.deps)
    expect(nothing.prompts.draft).toBeUndefined()
    expect(none).toMatchObject({ outcome: 'none-kept', boxes: [], writer: null })
    expect(none.record.questions![0]).toMatchObject({ asked: true, searched: true, found: 0, drafted: false, answered: null })

    const unanswered = fakeDeps({ ...explainerAsks, drafts: { explainer: draft(['S1F1'], { answered: false }) } })
    const out = await buildStoryContext(input(), unanswered.deps)
    expect(out.boxes).toEqual([])
    expect(unanswered.prompts['box-check']).toBeUndefined()
    expect(out.record.questions![0]).toMatchObject({ drafted: true, answered: false })
  })

  it('shows a visual of a kind the card type may not carry as none', async () => {
    const tiles = { kind: 'tiles', tiles: [{ label: '', factIds: ['S0F1'] }] }
    const { deps } = fakeDeps({
      questions: { comparison: ask('How does it compare?', 'q', ['S0F1']) },
      answers: { q: { results: [], credits: 1, cached: false } },
      drafts: { comparison: draft(['S0F1'], { visual: tiles }) },
    })
    const out = await buildStoryContext(input(), deps)
    expect(out.boxes.map(b => [b.type, b.visual])).toEqual([['compared', null]])
  })

  it('costs no credits for a cached search, and totals model cost and credits apart', async () => {
    const { deps } = fakeDeps({
      questions: { explainer: ask('What is peat?', 'cached query'), comparison: ask('How big?', 'fresh query') },
      answers: {
        'cached query': { results: [result('https://cached.example/a')], credits: 0, cached: true },
        'fresh query': { results: [result('https://fresh.example/a')], credits: 1, cached: false },
      },
    })
    const out = await buildStoryContext(input(), deps)
    expect(out.credits).toBe(1)
    expect(out.record.searches.map(s => [s.query, s.cached, s.credits, s.kept])).toEqual([
      ['cached query', true, 0, ['https://cached.example/a']],
      ['fresh query', false, 1, ['https://fresh.example/a']],
    ])
    expect(out.modelUsd).toBeCloseTo(out.record.calls.length * 0.001, 10)
  })

  it("drops opted-out and blocklisted results, and the story's own sources", async () => {
    const { deps, prompts } = fakeDeps({
      questions: { comparison: ask('How big?', 'q') },
      optedOut: ['https://refuses.example/a'],
      answers: {
        q: {
          results: [
            result('https://refuses.example/a'),
            result('https://www.prnewswire.com/x'),
            result('https://orig.example/other'),
            result('https://ok.example/a'),
          ],
          credits: 1,
          cached: false,
        },
      },
    })
    const out = await buildStoryContext(input(), deps)
    expect(out.record.sourceDrops).toEqual([
      { url: 'https://refuses.example/a', search: 0, reason: 'opt-out' },
      { url: 'https://www.prnewswire.com/x', search: 0, reason: 'blocklist' },
      { url: 'https://orig.example/other', search: 0, reason: 'known' },
    ])
    expect(prompts.extract).toHaveLength(1)
    expect(prompts.extract![0]).toContain('https://ok.example/a')
    expect(out.record.optOutChecked).toBe(true)
  })

  it('keeps the other sources when one extraction fails to parse, and counts a fact a page gave twice once', async () => {
    let n = 0
    const { deps } = fakeDeps({
      questions: { comparison: ask('How big?', 'q') },
      answers: { q: { results: [result('https://one.example/a'), result('https://two.example/a')], credits: 1, cached: false } },
      extract: () =>
        ++n === 1
          ? null
          : { usable: true, kind: 'news-report', outlet: '', facts: [peatFact, { ...peatFact, statement: ' Peat is partly  decayed plant soil.' }] },
    })
    const out = await buildStoryContext(input(), deps)
    expect(out.status).toBe('completed')
    expect(out.record.extractionDrops).toEqual([{ url: 'https://one.example/a', reason: 'parse_failure' }])
    expect(out.facts.filter(f => f.origin === 'search').map(f => [f.ref, f.source.outlet])).toEqual([['S2F1', 'two.example']])
    expect(out.record.facts).toMatchObject({ search: 1, leftOut: 1 })
  })

  it("shows the structure and extraction steps each source's publication day with its weekday", async () => {
    const { deps, prompts } = fakeDeps(explainerAsks)
    await buildStoryContext(input(), deps)
    // Research's source is dated 2026-11-12, the search result 2026-11-10 (`result`)
    expect(prompts.structure![0]).toContain('published="2026-11-12 (Thursday)"')
    expect(prompts.extract![0]).toContain('<DATE>2026-11-10 (Tuesday)</DATE>')
  })

  it("stores a search fact's as-of later than its page's publication day as none, and keeps one on that day", async () => {
    const { deps } = fakeDeps({
      ...explainerAsks,
      extract: () => ({
        usable: true,
        kind: 'official-body',
        outlet: 'Agency',
        facts: [
          { ...peatFact, statement: 'Fires peak next week.', asOf: '2026-11-11' },
          { ...peatFact, asOf: '2026-11-10' },
        ],
      }),
    })
    const out = await buildStoryContext(input(), deps)
    // The page is dated 2026-11-10 (`result`)
    expect(out.facts.filter(f => f.origin === 'search').map(f => [f.ref, f.asOf])).toEqual([
      ['S1F1', null],
      ['S1F2', '2026-11-10'],
    ])
  })

  it('shows the draft an undated key-term explainer as current, and an undated figure from the same page as expired', async () => {
    const explains = 'Peat is soil made of partly decayed plants, and it can smoulder underground for months.'
    const counts = 'Indonesia holds about 13 million hectares of peat.'
    const { deps, prompts } = fakeDeps({
      ...explainerAsks,
      // An undated page, as Tavily's general topic gives every result
      answers: {
        'what is peat soil': { results: [{ ...result('https://explainer.example/peat', `${explains} ${counts}`), date: null }], credits: 1, cached: false },
      },
      extract: () => ({
        usable: true,
        kind: 'analysis',
        outlet: 'Explainer',
        facts: [
          { ...peatFact, statement: 'Peat is partly decayed plant soil that can burn underground for months.', supportingSentence: explains, validity: 'slow' },
          {
            ...peatFact,
            statement: 'Indonesia has about 13 million hectares of peat.',
            supportingSentence: counts,
            value: 13_000_000,
            unit: 'hectares',
            counted: 'peat in Indonesia',
            validity: 'slow',
          },
        ],
      }),
    })
    await buildStoryContext(input(), deps)
    expect(prompts.draft![0]).toMatch(/<FACT id="S1F1"[^>]* current="true">Peat is partly decayed/)
    expect(prompts.draft![0]).toMatch(/<FACT id="S1F2"[^>]* expired="true">Indonesia has about 13 million/)
  })

  it('ends a story as a technical failure on a Tavily error, with what it spent', async () => {
    const { deps } = fakeDeps({ ...explainerAsks, searchError: new TavilyError('Tavily search failed: HTTP 502', 502) })
    const out = await buildStoryContext(input(), deps)
    expect(out).toMatchObject({ status: 'failed', outcome: 'technical', error: 'Tavily search failed: HTTP 502', facts: [], boxes: [] })
    // The structure, the fact check and the two questions
    expect(out.modelUsd).toBeCloseTo(0.004, 10)
  })

  it('marks a technical failure transient as its deps judge it: a search error by `transient`, a required call by its result', async () => {
    const { deps } = fakeDeps({ ...explainerAsks, searchError: new TavilyError('Tavily search failed: HTTP 502', 502) })
    expect((await buildStoryContext(input(), deps)).transient).toBe(false)
    expect((await buildStoryContext(input(), { ...deps, transient: err => err instanceof TavilyError && err.status === 502 })).transient).toBe(true)

    const failing = (transient: boolean | undefined): ContextDeps => ({
      ...fakeDeps().deps,
      call: async () => ({ parsed: null, outcome: 'error', usage: ZERO_USAGE, costUsd: 0, model: 'm', ...(transient === undefined ? {} : { transient }) }),
    })
    expect(await buildStoryContext(input(), failing(true))).toMatchObject({ status: 'failed', error: 'structure: error', transient: true })
    expect((await buildStoryContext(input(), failing(false))).transient).toBe(false)
    expect((await buildStoryContext(input(), failing(undefined))).transient).toBe(false)
  })

  it('fails the run when a question or a draft gives no answer, every question answered first', async () => {
    for (const step of ['question', 'draft'] as const) {
      const { deps } = fakeDeps({ ...explainerAsks, drafts: { explainer: draft(['S1F1']) } })
      const original = deps.call
      deps.call = async (s, schema, prompt) =>
        s === step ? { parsed: null, outcome: 'error', usage: ZERO_USAGE, costUsd: 0, model: 'm' } : original(s, schema, prompt)
      const out = await buildStoryContext(input(), deps)
      expect(out, step).toMatchObject({ status: 'failed', outcome: 'technical', error: `${step}: error`, facts: [], boxes: [] })
      expect(
        out.record.calls.filter(c => c.step === 'question'),
        step,
      ).toHaveLength(2)
    }
  })

  it('is never transient when it completes or skips', async () => {
    expect((await buildStoryContext(input(), fakeDeps().deps)).transient).toBe(false)
  })

  it('keeps the credits and records of the searches that completed when another fails', async () => {
    const { deps } = fakeDeps({ questions: { explainer: ask('What is peat?', 'fails'), comparison: ask('How big?', 'completes') } })
    const fake = deps.search
    // The failing search answers first; the other completes after it, and was billed all the same
    deps.search = async request => {
      if (request.query === 'fails') throw new TavilyError('Tavily search failed: HTTP 502', 502)
      await new Promise(resolve => setTimeout(resolve, 5))
      return fake(request)
    }
    const out = await buildStoryContext(input(), deps)
    expect(out).toMatchObject({ status: 'failed', outcome: 'technical', error: 'Tavily search failed: HTTP 502', facts: [], boxes: [] })
    expect(out.credits).toBe(1)
    expect(out.record.searches.map(s => [s.query, s.credits, s.results, s.kept])).toEqual([['completes', 1, 1, []]])
  })

  it('stores a range whose two ends are the same value as a single value, so a chart can draw it', async () => {
    const { deps } = fakeDeps({
      structured: { S0F1: { value: 2880000, valueHigh: 2880000, unit: 'hectares' }, S0F2: { value: 5000, valueHigh: 5400, unit: 'people' } },
    })
    const out = await buildStoryContext(input(), deps)
    expect(out.facts.map(f => [f.ref, f.value, f.valueHigh])).toEqual([
      ['S0F1', 2880000, null],
      ['S0F2', 5000, 5400],
    ])
  })

  it('counts facts the structure step left out as checked and failed', async () => {
    const { deps } = fakeDeps({ reject: [] })
    const original = deps.call
    deps.call = async (step, schema, prompt) =>
      step === 'structure'
        ? {
            parsed: {
              facts: [
                { id: 'S0F1', ...fields },
                { id: 'S9F9', ...fields },
              ],
            } as never,
            outcome: 'ok',
            usage: ZERO_USAGE,
            costUsd: 0,
            model: 'm',
          }
        : original(step, schema, prompt)
    const out = await buildStoryContext(input(), deps)
    expect(out.facts.map(f => f.ref)).toEqual(['S0F1'])
    expect(out.record.facts).toMatchObject({ research: 2, leftOut: 1, supported: 1 })
    expect(out.record.tally).toEqual({ checked: 2, failed: 1 })
  })

  it('offers reused facts under new ids, and stores those a kept box cites without checking them again', async () => {
    const reused = {
      id: 'earlier-fact-1',
      ref: 'S3F2',
      origin: 'search' as const,
      reusedFromId: null,
      slot: null,
      source: { id: 'S3', url: 'https://earlier.example/a', outlet: 'Earlier', title: 'Earlier', date: '2026-11-01', kind: 'official-body' },
      supportingSentence: 'The 1997 fires burned about 10 million hectares.',
      passage: null,
      supportFound: true,
      statement: 'The 1997 fires burned about 10 million hectares.',
      ...fields,
      asOf: null,
      creditedKind: null,
      verdict: 'supported' as const,
      verdictProblem: null,
      model: 'old',
      promptVersion: 'old',
    }
    const { deps, prompts } = fakeDeps({
      questions: { comparison: ask('How does it compare with 1997?', 'q', ['S1F1']) },
      answers: { q: { results: [], credits: 1, cached: false } },
      drafts: { comparison: draft(['S1F1']) },
    })
    const out = await buildStoryContext(input({ reusable: [reused] }), deps)
    expect(prompts.question![0]).toContain('id="S1F1"')
    expect(out.facts.find(f => f.ref === 'S1F1')).toMatchObject({ reusedFromId: 'earlier-fact-1', verdict: 'supported', model: 'old', source: { id: 'S1' } })
    expect(prompts['fact-check']!.join('')).not.toContain('S1F1')
  })
})

describe('buildStoryContext: the figure check before the fact check', () => {
  const withFigures: Fakes = {
    structured: {
      S0F1: { value: 2_880_000, unit: 'hectares', counted: 'area burned' },
      S0F2: { value: 2_600_000, unit: 'hectares', counted: 'area burned in 2015' },
    },
  }

  it('judges the figures before the fact check, which is shown a removed figure’s fact without it, and records the removal', async () => {
    const { deps, prompts } = fakeDeps({ ...withFigures, figures: { S0F1: 'not-stated' } })
    const out = await buildStoryContext(input(), deps)

    expect(out.record.calls.map(c => c.step)).toEqual(['structure', 'figure-check', 'fact-check', 'question', 'question'])
    const check = prompts['fact-check']![0]!
    expect(check).not.toContain('figure: 2.88 million hectares')
    expect(check).toContain('figure: 2.6 million hectares')
    expect(out.facts.map(f => [f.ref, f.value, f.counted, f.verdict])).toEqual([
      ['S0F1', null, '', 'supported'],
      ['S0F2', 2_600_000, 'area burned in 2015', 'supported'],
    ])
    expect(out.record.removedFigures).toEqual([{ ref: 'S0F1', figure: '2.88 million hectares', counted: 'area burned', answer: 'not-stated' }])
  })

  it('checks the figures the cards’ searches found as it checks research’s', async () => {
    const { deps, prompts } = fakeDeps({
      ...explainerAsks,
      extract: () => ({
        usable: true,
        kind: 'analysis',
        outlet: 'Agency',
        facts: [{ ...peatFact, value: 13_000_000, unit: 'hectares', counted: 'peat in Indonesia' }],
      }),
      figures: { S1F1: 'not-stated' },
    })
    const out = await buildStoryContext(input(), deps)
    expect(prompts['figure-check']).toHaveLength(1)
    expect(prompts['figure-check']![0]).toContain('id="S1F1"')
    expect(out.record.removedFigures.map(r => r.ref)).toEqual(['S1F1'])
    expect(out.facts.find(f => f.ref === 'S1F1')).toMatchObject({ value: null, verdict: 'supported' })
  })

  it('makes no figure call and records no removal when no fact carries a figure', async () => {
    const { deps } = fakeDeps()
    const out = await buildStoryContext(input(), deps)
    expect(out.record.calls.map(c => c.step)).toEqual(['structure', 'fact-check', 'question', 'question'])
    expect(out.record.removedFigures).toEqual([])
  })

  it('fails the run as technical when the figure call gives no answer, with nothing stored, no fact check, and the call’s transient flag', async () => {
    for (const transient of [true, false]) {
      const { deps, prompts } = fakeDeps(withFigures)
      const original = deps.call
      deps.call = async (step, schema, prompt) =>
        step === 'figure-check' ? { parsed: null, outcome: 'error', usage: ZERO_USAGE, costUsd: 0, model: 'm', transient } : original(step, schema, prompt)
      const out = await buildStoryContext(input(), deps)

      expect(out, `transient ${transient}`).toMatchObject({
        status: 'failed',
        outcome: 'technical',
        error: 'figure-check: error',
        transient,
        facts: [],
        boxes: [],
      })
      expect(prompts['fact-check']).toBeUndefined()
      expect(out.record.removedFigures).toEqual([])
    }
  })

  it('records no removal when the fact check fails after the figure check answered: the run stores no fact', async () => {
    const { deps } = fakeDeps({ ...withFigures, figures: { S0F1: 'not-stated' } })
    const original = deps.call
    deps.call = async (step, schema, prompt) =>
      step === 'fact-check' ? { parsed: null, outcome: 'error', usage: ZERO_USAGE, costUsd: 0, model: 'm' } : original(step, schema, prompt)
    const out = await buildStoryContext(input(), deps)

    expect(out).toMatchObject({ status: 'failed', outcome: 'technical', error: 'fact-check: error', facts: [] })
    expect(out.record.calls.map(c => c.step)).toContain('figure-check')
    expect(out.record.removedFigures).toEqual([])
  })
})

describe('buildStoryContext: the record check before the fact check', () => {
  const withRecords: Fakes = {
    structured: {
      S0F1: { value: 2_880_000, unit: 'hectares', counted: 'area burned', credited: 'Indonesia’s disaster agency', creditedKind: 'official', place: 'Riau' },
      S0F2: { place: 'Indonesia' },
    },
  }

  it('checks credits and places after the figure check, and the fact check is shown a fact without the field its source does not state', async () => {
    const { deps, prompts } = fakeDeps({ ...withRecords, records: { S0F1: { credited: 'own-voice' } } })
    const out = await buildStoryContext(input(), deps)

    expect(out.record.calls.map(c => c.step)).toEqual(['structure', 'figure-check', 'record-check', 'fact-check', 'question', 'question'])
    const check = prompts['fact-check']![0]!
    expect(check).not.toContain('credited to: Indonesia’s disaster agency')
    expect(check).toContain('place: Riau')
    // The record check reads each fact's statement beside its source
    expect(prompts['record-check']![0]).toContain('<STATEMENT>Fires burned 2.88 million hectares.</STATEMENT>')
    // The fact stays, with its figure and place, its credit gone
    expect(out.facts.map(f => [f.ref, f.value, f.credited, f.creditedKind, f.place, f.verdict])).toEqual([
      ['S0F1', 2_880_000, '', null, 'Riau', 'supported'],
      ['S0F2', null, '', null, 'Indonesia', 'supported'],
    ])
    expect(out.record.blankedFields).toEqual([{ ref: 'S0F1', field: 'credited', value: 'Indonesia’s disaster agency', answer: 'own-voice' }])
  })

  it('makes no record call and records no blank when no fact carries a credit or a place', async () => {
    const { deps } = fakeDeps()
    const out = await buildStoryContext(input(), deps)
    expect(out.record.calls.map(c => c.step)).not.toContain('record-check')
    expect(out.record.blankedFields).toEqual([])
  })

  it('fails the run as technical when the record call gives no answer, with nothing stored, no fact check, and the call’s transient flag', async () => {
    for (const transient of [true, false]) {
      const { deps, prompts } = fakeDeps(withRecords)
      const original = deps.call
      deps.call = async (step, schema, prompt) =>
        step === 'record-check' ? { parsed: null, outcome: 'error', usage: ZERO_USAGE, costUsd: 0, model: 'm', transient } : original(step, schema, prompt)
      const out = await buildStoryContext(input(), deps)

      expect(out, `transient ${transient}`).toMatchObject({ status: 'failed', outcome: 'technical', error: 'record-check: error', transient, facts: [] })
      expect(prompts['fact-check']).toBeUndefined()
      expect(out.record.blankedFields).toEqual([])
    }
  })

  it('records no blank when the fact check fails after the record check answered: the run stores no fact', async () => {
    const { deps } = fakeDeps({ ...withRecords, records: { S0F2: { place: 'not-stated' } } })
    const original = deps.call
    deps.call = async (step, schema, prompt) =>
      step === 'fact-check' ? { parsed: null, outcome: 'error', usage: ZERO_USAGE, costUsd: 0, model: 'm' } : original(step, schema, prompt)
    const out = await buildStoryContext(input(), deps)

    expect(out).toMatchObject({ status: 'failed', outcome: 'technical', error: 'fact-check: error', facts: [] })
    expect(out.record.calls.map(c => c.step)).toContain('record-check')
    expect(out.record.blankedFields).toEqual([])
  })
})

describe('buildStoryContext on a story with earlier runs', () => {
  const orig = input().sources[0]!
  const judgedKey = (i: number) => factKey({ url: orig.url, ...orig.facts[i]! })
  /** A fact an earlier run of this story stored, as `loadEarlierWork` gives it. */
  const earlierFact = (id: string, ref: string, url: string, statement: string): ReusableFact => ({
    ...contextFact(ref, { origin: ref.startsWith('S0') ? 'research' : 'search', statement, supportingSentence: `${statement} (sentence)` }),
    id,
    source: { id: ref.replace(/F\d+$/, ''), url, outlet: 'Earlier outlet', title: 'Earlier', date: '2026-11-13', kind: 'official-body' },
    model: 'earlier-model',
  })
  const earlier = (over: Partial<EarlierWork> = {}): EarlierWork => ({ facts: [], judged: [], queries: [], angles: [], read: [], ...over })

  it('neither structures nor checks again what an earlier run judged, carries its supported facts over and drafts the cards from them', async () => {
    const facts = [
      earlierFact('row-1', 'S0F1', orig.url, orig.facts[0]!.statement),
      earlierFact('row-2', 'S4F1', 'https://agency.example/plan', 'Peat is waterlogged soil of decayed plants.'),
    ]
    const { deps, prompts, requests } = fakeDeps({
      questions: { explainer: ask('What is peat?', 'what is peat', ['S2F1']) },
      drafts: { explainer: draft(['S2F1']) },
    })
    const out = await buildStoryContext(input({ earlier: earlier({ facts, judged: [judgedKey(0), judgedKey(1)], queries: ['what is peat'] }) }), deps)

    expect(prompts.structure).toBeUndefined()
    expect(prompts['fact-check']).toBeUndefined()
    // The query an earlier run made is not made again
    expect(requests).toEqual([])
    expect(out.record.skippedSearches).toEqual([{ slot: 'key_term', query: 'what is peat' }])
    // Each earlier page under a new id after research's; both offered to the questions
    expect(prompts.question![0]).toContain('id="S1F1"')
    expect(prompts.draft![0]).toContain('S2F1')
    expect(out.record.facts).toMatchObject({ research: 0, carried: 2, supported: 0 })
    // Only the carried fact a kept box cites is stored with the new run, pointing at its earlier row
    expect(out.facts.map(f => [f.ref, f.origin, f.reusedFromId, f.verdict, f.model])).toEqual([['S2F1', 'search', 'row-2', 'supported', 'earlier-model']])
    expect(out).toMatchObject({ status: 'completed', outcome: 'built' })
  })

  it('structures and checks only the research facts no earlier run judged', async () => {
    const { deps, prompts } = fakeDeps()
    const out = await buildStoryContext(input({ earlier: earlier({ judged: [judgedKey(0)] }) }), deps)
    expect(prompts.structure![0]).toContain('<FACT id="S0F2"')
    expect(prompts.structure![0]).not.toContain('<FACT id="S0F1"')
    expect(out.facts.map(f => f.ref)).toEqual(['S0F2'])
    expect(out.record.facts).toMatchObject({ research: 1, leftOut: 0, carried: 0 })
  })

  it('reads no page an earlier run read', async () => {
    const { deps, prompts } = fakeDeps({
      ...explainerAsks,
      answers: { 'what is peat soil': { results: [result('https://read.example/a'), result('https://new.example/a')], credits: 1, cached: false } },
    })
    const out = await buildStoryContext(input({ earlier: earlier({ read: ['https://read.example/a'] }) }), deps)
    expect(out.record.sourceDrops).toEqual([{ url: 'https://read.example/a', search: 0, reason: 'read' }])
    expect(prompts.extract).toHaveLength(1)
    expect(prompts.extract![0]).toContain('https://new.example/a')
  })
})
