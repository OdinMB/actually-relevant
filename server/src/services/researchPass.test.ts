import { describe, expect, it } from 'vitest'
import { ZERO_USAGE } from '../lib/llmUsage.js'
import { promptText } from '../lib/promptCache.js'
import { AS_OF_RULE } from '../prompts/factRules.js'
import { coverageExtractionSchema, type Draft, type Extraction, type FactCheck } from '../schemas/research.js'
import type { CreditAnswer, FigureAnswer, FigureCheck, PlaceAnswer, RecordCheck } from '../schemas/storyContext.js'
import { articleOf } from './articleVersions.js'
import { buildResearchedStory } from './researchedStory.js'
import { runResearchPass, type PassDeps, type PassInput } from './researchPass.js'
import { passCalls, passItemTally } from './researchPassRecord.js'
import type { PassStep } from './researchPassSteps.js'
import type { ResearchStory } from './researchInput.js'
import type { ResearchSearchAnswer } from './researchPipeline.js'
import { cardFacts, EMPTY_POOL, researchView, type Pool, type PoolFact, type PoolSource } from './researchPool.js'
import { storyLayout } from './storyContextLayout.js'
import { CONTEXT_PROMPT_VERSIONS } from './storyContextPipeline.js'
import { boxRefs } from './storyContextRecords.js'

const words = (seed: string, n = 150) => Array.from({ length: n }, (_, i) => `${seed}w${i}`).join(' ')

const original = {
  storyId: 'story-1',
  title: 'Pakistan adds 22GW of rooftop solar',
  url: 'https://www.pakistantoday.com.pk/solar',
  outlet: 'Pakistan Today',
  language: 'en',
  datePublished: '2026-11-12T06:00:00.000Z',
  dateCrawled: '2026-11-12T08:00:00.000Z',
  content: `Pakistan has added 22GW of rooftop solar in just two years. ${words('original')}`,
}

const story: ResearchStory = {
  id: 'story-1',
  slug: 'pakistan-solar',
  datePublished: '2026-11-13T07:00:00.000Z',
  original,
  assess: {
    title: original.title,
    content: original.content,
    publisher: 'Pakistan Today',
    url: original.url,
    guidelines: { factors: 'f', antifactors: 'a', ratings: 'r' },
    emotionTag: 'calm',
  },
  published: {
    titleLabel: 'Solar power',
    title: 'Pakistan adds 22 GW of rooftop solar',
    summary: 'Summary',
    whyThisMatters: '- why',
    caveats: '- caveat',
    relevance: 6,
    relevanceCalculation: '- calc',
    quote: null,
    quoteAttribution: null,
    marketingBlurb: null,
  },
  clusterMembers: [
    { ...original, storyId: 'member-1', url: 'https://dawn.com/solar', outlet: 'Dawn', content: `Dawn reports the solar boom. ${words('dawn')}` },
  ],
  neighbours: [],
  earlier: [],
}

const extraction = (): Extraction => ({
  usable: true,
  relation: 'same-development',
  kind: 'news-report',
  outlet: '',
  country: 'Pakistan',
  facts: [
    {
      statement: 'Pakistan added 22 GW of rooftop solar in two years.',
      supportingSentence: 'Pakistan has added 22GW of rooftop solar in just two years.',
      measures: '',
    },
    { statement: 'The boom cut grid demand.', supportingSentence: 'The boom cut grid demand.', measures: '' },
  ],
  voices: [],
})

const draft = (factIds = ['S0F1']): Draft => ({
  titleLabel: 'Solar power',
  title: 'Pakistan adds 22 GW of rooftop solar',
  story: [{ text: 'Pakistan added 22 GW of rooftop solar in two years.', factIds }],
  summary: 'Summary',
  whyThisMatters: [{ text: 'Cheap power reaches millions.', factIds: [] }],
  caveats: [{ text: 'The grid lags behind.', factIds: [] }],
  quote: '',
  quoteAttribution: '',
  quoteSourceId: '',
  marketingBlurb: 'Pakistan added 22 GW of rooftop solar.',
  emotionTag: 'uplifting',
  relevanceCalculation: ['- **Energy:** 6'],
  rating: 6,
  oldNews: { isOld: false, firstHappened: 'unknown' },
  contradicted: { isContradicted: false, factIds: [] },
})

const items = (prompt: string) => [...prompt.matchAll(/<ITEM number="(\d+)" label="([^"]+)">/g)].map(m => ({ number: Number(m[1]), label: m[2]! }))

/** Every item supported, but those whose label names one of `reject`. */
const checking =
  (reject: string[] = []) =>
  (prompt: string): FactCheck => ({
    items: items(prompt).map(i => ({
      number: i.number,
      supported: !reject.some(ref => i.label === `Fact ${ref}`),
      problem: reject.some(ref => i.label === `Fact ${ref}`) ? 'Not in the sentence.' : '',
      key: false,
      copiedSentence: '',
      followsSource: '',
    })),
  })

const fields = {
  value: null,
  valueHigh: null,
  unit: '',
  approx: 'exact',
  provisional: false,
  counted: '',
  place: '',
  asOf: '',
  credited: '',
  creditedKind: 'none',
  validity: 'fixed',
}

const NO_QUESTION = { ask: false, question: '', subject: '', query: '', factIds: [] }

/** The comparison card asks how the growth compares, naming every fact it is shown; the explainer asks nothing. */
const comparisonAsks = (prompt: string) =>
  prompt.includes('<CARD name="comparison">')
    ? {
        ask: true,
        question: 'How does 22 GW in two years compare with earlier growth?',
        subject: 'rooftop solar',
        query: 'pakistan rooftop solar growth',
        factIds: [...prompt.matchAll(/<FACT id="([^"]+)"/g)].map(m => m[1]!),
      }
    : NO_QUESTION

/** A card's draft of one sentence citing `factIds`. */
const cardDraft = (factIds: string[], over: Record<string, unknown> = {}) => ({
  answered: true,
  heading: 'Twice as fast',
  teaser: '',
  place: 'P1',
  sentences: [{ text: 'Solar grew twice as fast.', factIds }],
  visual: { kind: 'none', measure: '', unit: '', points: [] },
  ...over,
})

/** The figure check's answer: `given` for every figure in the prompt but those `answers` names. */
const figuresAnswered =
  (answers: Record<string, FigureAnswer> = {}) =>
  (prompt: string): FigureCheck => ({
    figures: [...prompt.matchAll(/<FIGURE id="([^"]+)"/g)].map(m => ({ id: m[1]!, inSource: answers[m[1]!] ?? 'given' })),
  })

type Responder = Partial<Record<PassStep, (prompt: string) => unknown>>

const responders = (over: Responder = {}): Responder => ({
  queries: () => ({ queries: [{ query: 'Pakistan rooftop solar 22 GW', language: 'en' }] }),
  extract: () => extraction(),
  write: () => draft(),
  'fact-check': checking(),
  structure: prompt => ({ facts: [...prompt.matchAll(/<FACT id="([^"]+)"/g)].map(m => ({ id: m[1], ...fields })) }),
  'card-question': comparisonAsks,
  'figure-check': figuresAnswered(),
  'facts-check': checking(),
  'card-draft': () => cardDraft(['S1F2']),
  'box-check': checking(),
  ...over,
})

/** A responder's answer for a call the budget skips. */
const SKIP = Symbol('skip')

function fakeDeps(over: Responder = {}, search: ResearchSearchAnswer = { results: [], credits: 2 }) {
  const calls: { step: PassStep; prompt: string }[] = []
  const answers = responders(over)
  const deps: PassDeps = {
    async call(step, _schema, sent) {
      const prompt = promptText(sent)
      calls.push({ step, prompt })
      const answer = answers[step]?.(prompt) ?? null
      const outcome = answer === SKIP ? 'skipped' : answer === null ? 'error' : 'ok'
      return {
        parsed: outcome === 'ok' ? (answer as never) : null,
        outcome,
        usage: ZERO_USAGE,
        costUsd: outcome === 'skipped' ? 0 : 0.001,
        model: `model-${step}`,
      }
    },
    tavily: { search: async () => search },
    search: async () => ({ results: [], credits: 1, cached: false }),
    relevanceMin: 5,
    // The card gate open, so the card steps run; the tests below close it where they need it closed
    cardGate: null,
  }
  return { deps, calls, stepsCalled: () => calls.map(c => c.step) }
}

const input = (pool: Pool = EMPTY_POOL): PassInput => ({
  passId: 'pass-1',
  story,
  pool,
  version: null,
  current: {
    title: story.published.title,
    summary: 'Summary',
    layout: storyLayout({ url: original.url, summary: 'Summary', relevanceReasons: '- why', antifactors: '- caveat', research: null }),
  },
  storyDay: '2026-11-13',
  reusable: [],
  lastPassDay: null,
  carried: [],
  plan: null,
  cardsOwed: false,
  today: '2026-11-13',
})

/** The card steps' pass names: none of them runs while the card gate is closed. */
const CARD_RUNNER_STEPS: PassStep[] = ['card-question', 'gap-extract', 'card-draft', 'box-check']

describe('runResearchPass, a first pass', () => {
  it("makes version 1 of a draft rated below the publish bar too, as research's step applies one", async () => {
    const fake = fakeDeps({})
    const result = await runResearchPass(input(), { ...fake.deps, relevanceMin: 11 })
    expect(result).toMatchObject({ outcome: 'research-rating', verdict: { kind: 'research-rating' } })
    expect(result.version).toMatchObject({ number: 1, kind: 'first', passId: 'pass-1' })
  })

  it('writes the background of version 1 after the article, cited like its paragraphs, and records it', async () => {
    const background = [
      { subject: 'Rooftop solar', kind: 'term' as const, sentences: [{ text: 'Panels on roofs make power where it is used.', factIds: ['S0F2'] }] },
    ]
    const fake = fakeDeps({ background: () => ({ items: background }), 'background-check': checking() })
    const result = await runResearchPass(input(), fake.deps)

    expect(result).toMatchObject({ outcome: 'written', record: { background: { outcome: 'written', error: null } } })
    expect(result.version!.background).toEqual(background)
    expect(result.version!.research.background).toEqual([
      {
        subject: 'Rooftop solar',
        kind: 'term',
        text: 'Panels on roofs make power where it is used.',
        citations: [{ sourceId: 'S0', sentence: 'The boom cut grid demand.' }],
      },
    ])
    // After the article, before the cards; both calls priced with the pass's others
    const steps = fake.stepsCalled()
    expect(steps.indexOf('background')).toBeGreaterThan(steps.lastIndexOf('fact-check'))
    expect(steps.indexOf('background-check')).toBeGreaterThan(steps.indexOf('background'))
    expect(steps.indexOf('card-question')).toBeGreaterThan(steps.indexOf('background-check'))
    expect(passCalls(result.record).map(c => c.step)).toEqual(expect.arrayContaining(['background', 'background-check']))
  })

  it('keeps version 1 without background when the background step fails, and makes none for a fallback', async () => {
    const failed = await runResearchPass(input(), fakeDeps({ background: () => null }).deps)
    expect(failed).toMatchObject({ outcome: 'written', record: { background: { outcome: 'failed' } } })
    expect(failed.version!.background).toBeUndefined()
    expect(failed.version!.research.background).toBeUndefined()

    const fallback = fakeDeps({ write: () => null })
    const none = await runResearchPass(input(), fallback.deps)
    expect(none.version).toBeNull()
    expect(none.record.background).toBeNull()
    expect(fallback.stepsCalled()).not.toContain('background')
  })

  it("takes each fact's structured fields from its extraction and makes no structure call for them", async () => {
    const schemas: unknown[] = []
    // The original article is dated 2026-11-12: its first fact's as-of is a day later, its others' that day
    const fake = fakeDeps({
      extract: () => ({
        ...extraction(),
        facts: extraction().facts.map((f, i) => ({
          ...f,
          ...fields,
          value: i === 0 ? 22 : null,
          unit: i === 0 ? 'GW' : '',
          asOf: i === 0 ? '2026-11-13' : '2026-11-12',
        })),
      }),
    })
    const call = fake.deps.call
    fake.deps.call = async (step, schema, prompt) => {
      if (step === 'extract') schemas.push(schema)
      return call(step, schema, prompt)
    }
    const result = await runResearchPass(input(), fake.deps)

    expect(result).toMatchObject({ kind: 'first', status: 'completed', outcome: 'written' })
    expect(fake.stepsCalled()).not.toContain('structure')
    expect(schemas.every(s => s === coverageExtractionSchema)).toBe(true)
    expect(fake.calls.find(c => c.step === 'extract')!.prompt).toContain(AS_OF_RULE)
    const s0f1 = result.pool.facts.find(f => f.ref === 'S0F1')!
    expect(s0f1.structured).toMatchObject({
      value: 22,
      unit: 'GW',
      valueHigh: null,
      creditedKind: null,
      by: { model: 'model-extract', promptVersion: 'research-extract' },
    })
    // An as-of later than the day its source was published is not stored; one on that day is
    expect(result.pool.facts.filter(f => f.sourceRef === 'S0').map(f => f.structured?.asOf)).toEqual([null, '2026-11-12'])
    expect(result.record.context.facts.research).toBe(0)
  })

  it('still structures a fact its extraction gave no fields', async () => {
    const fake = fakeDeps()
    await runResearchPass(input(), fake.deps)
    expect(fake.stepsCalled()).toContain('structure')
  })

  it('builds no cards while the card gate is closed: no card call, no gap search, no box, and the record says why', async () => {
    const fake = fakeDeps()
    let gapSearches = 0
    const result = await runResearchPass(input(), {
      ...fake.deps,
      search: async () => (gapSearches++, { results: [], credits: 1, cached: false }),
      cardGate: 'their evals are pending',
    })

    // The article is as with the gate open: checked facts, version 1, a completed pass
    expect(result).toMatchObject({ kind: 'first', status: 'completed', outcome: 'written', error: null, boxes: [], writer: null })
    expect(result.version).toMatchObject({ number: 1, kind: 'first' })
    expect(result.record).toMatchObject({ cards: 'gated', cardsError: null })
    expect(fake.stepsCalled()).toEqual(expect.arrayContaining(['structure', 'facts-check', 'write']))
    expect(fake.stepsCalled().filter(s => CARD_RUNNER_STEPS.includes(s))).toEqual([])
    expect(gapSearches).toBe(0)
    expect(result.pool.searches.map(s => s.kind)).toEqual(['coverage'])
    expect(result.boxFacts.size).toBe(0)
    // Nothing is spent on cards: the credits are research's coverage search's alone
    expect(result.credits).toBe(2)
  })

  it('checks each fact once, writes the article from the supported ones only, and makes it version 1 with its cards', async () => {
    const fake = fakeDeps({ 'facts-check': checking(['S1F1']) })
    const result = await runResearchPass(input(), fake.deps)

    expect(result).toMatchObject({ kind: 'first', status: 'completed', outcome: 'written', verdict: { kind: 'keep' } })
    const checked = fake.calls.filter(c => c.step === 'facts-check').flatMap(c => items(c.prompt).map(i => i.label))
    expect(checked.sort()).toEqual(['Fact S0F1', 'Fact S0F2', 'Fact S1F1', 'Fact S1F2'])
    const write = fake.calls.find(c => c.step === 'write')!.prompt
    expect(write).toContain('<FACT id="S1F2">')
    expect(write).not.toContain('<FACT id="S1F1">')
    expect(result.pool.facts.map(f => [f.ref, f.verdict, f.checkedBy?.passId])).toEqual([
      ['S0F1', 'supported', 'pass-1'],
      ['S0F2', 'supported', 'pass-1'],
      ['S1F1', 'rejected', 'pass-1'],
      ['S1F2', 'supported', 'pass-1'],
    ])
    expect(result.version).toMatchObject({ number: 1, kind: 'first', passId: 'pass-1', title: 'Pakistan adds 22 GW of rooftop solar' })
    expect(result.version?.research.sources.map(s => s.id)).toEqual(['S0'])
    // The failure share's items: the draft's three cited sections, checked once each, none failing
    expect(passItemTally(result.record)).toEqual({ checked: 3, failed: 0 })
    expect(result.record.cards).toBe('written')
    expect(result.boxes.map(b => b.type)).toEqual(['compared'])
    // Research's coverage search, then the comparison card's question's
    expect(result.pool.searches.map(s => [s.kind, s.slot, s.query, s.passId])).toEqual([
      ['coverage', null, 'Pakistan rooftop solar 22 GW', 'pass-1'],
      ['gap', 'compared', 'pakistan rooftop solar growth', 'pass-1'],
    ])
    // Every call under its pass step's name, research's first; the cards' facts as context reads them
    expect(new Set(passCalls(result.record).map(c => c.step))).toEqual(new Set(fake.stepsCalled()))
    expect(passCalls(result.record)[0]?.step).toBe('queries')
    expect(cardFacts(result.pool).map(f => [f.ref, f.verdict, f.source.id])).toEqual([
      ['S0F1', 'supported', 'S0'],
      ['S0F2', 'supported', 'S0'],
      ['S1F1', 'rejected', 'S1'],
      ['S1F2', 'supported', 'S1'],
    ])
  })

  it('never checks a fact again that an earlier run judged, nor searches a query made before over the same days, nor reads a page the pool holds', async () => {
    const dawn: PoolSource = {
      id: 'src-1',
      ref: 'S4',
      origin: 'cluster',
      earlierStoryId: null,
      url: 'https://dawn.com/solar',
      outlet: 'Dawn',
      title: 'Dawn',
      date: '2026-11-12',
      kind: 'news-report',
      country: 'Pakistan',
      relation: 'same-development',
      favicon: null,
      usedRawContent: false,
      voices: [],
      optOutChecked: true,
      firstPassId: null,
    }
    const judged: PoolFact = {
      id: 'fact-1',
      ref: 'S4F1',
      sourceRef: 'S4',
      reusedFromId: null,
      supportingSentence: 'Dawn reports the solar boom.',
      passage: null,
      supportFound: true,
      statement: 'The solar boom continues.',
      measures: '',
      slot: null,
      structured: { ...(fields as never), by: { model: 'm', promptVersion: 'v' } },
      extractedBy: { model: 'm', promptVersion: 'legacy' },
      verdict: 'supported',
      verdictProblem: null,
      checkedBy: null,
      status: 'unreviewed',
      firstPassId: null,
      drop: null,
    }
    const pool: Pool = {
      sources: [dawn],
      facts: [judged],
      searches: [
        {
          kind: 'coverage',
          slot: null,
          angle: null,
          query: 'pakistan rooftop solar 22 gw',
          normalizedQuery: 'pakistan rooftop solar 22 gw',
          // Over every day this pass's window holds
          windowStart: '2026-01-01',
          windowEnd: '2026-12-31',
          depth: null,
          credits: 2,
          results: 1,
          cached: false,
          passId: null,
        },
      ],
      dropped: [],
    }
    const fake = fakeDeps()
    const result = await runResearchPass(input(pool), fake.deps)

    const checked = fake.calls.filter(c => c.step === 'facts-check').flatMap(c => items(c.prompt).map(i => i.label))
    expect(checked).not.toContain('Fact S4F1')
    expect(result.record.skippedQueries).toEqual(['Pakistan rooftop solar 22 GW'])
    // The cluster member the pool holds is not read again: only the original is extracted, and the story falls back
    expect(fake.calls.filter(c => c.step === 'extract')).toHaveLength(0)
    expect(result.outcome).toBe('fallback')
    expect(result.changed).toEqual([])
  })

  it('completes the pass with its article when the cards fail, or the budget stops them', async () => {
    for (const [answer, cards] of [
      [() => null, 'failed'],
      [() => SKIP, 'budget'],
    ] as const) {
      const result = await runResearchPass(input(), fakeDeps({ 'card-draft': answer }).deps)
      expect(result, cards).toMatchObject({ status: 'completed', outcome: 'written', record: { cards }, boxes: [] })
      expect(result.version, cards).not.toBeNull()
    }
  })

  it('ends as a budget fallback, with no article and no cards, when the budget stops a step before the cards', async () => {
    const fake = fakeDeps({ 'facts-check': () => SKIP })
    const result = await runResearchPass(input(), fake.deps)
    expect(result).toMatchObject({ outcome: 'budget', verdict: { kind: 'fallback', reason: 'budget' }, version: null, boxes: [] })
    expect(result.record.research.verdict).toEqual(result.verdict)
    expect(fake.stepsCalled()).not.toContain('write')
    expect(fake.stepsCalled()).not.toContain('card-question')
  })

  it('still writes cards from the original’s facts when no other report held up', async () => {
    const fake = fakeDeps({
      extract: prompt => (prompt.includes('dawn.com') ? { ...extraction(), usable: false } : extraction()),
      'card-draft': () => cardDraft(['S0F2'], { heading: 'H', place: 'section', sentences: [{ text: 'S.', factIds: ['S0F2'] }] }),
    })
    const result = await runResearchPass(input(), fake.deps)
    expect(result).toMatchObject({ outcome: 'fallback', version: null, record: { cards: 'written' } })
    expect(result.boxes).toHaveLength(1)
    expect(fake.stepsCalled()).not.toContain('write')
  })

  it('writes no cards for a story research found no fact in, as context does', async () => {
    const fake = fakeDeps({ queries: () => null })
    const result = await runResearchPass(input(), fake.deps)
    expect(result).toMatchObject({ status: 'completed', outcome: 'technical', record: { cards: 'none' }, boxes: [] })
    expect(fake.stepsCalled()).toEqual(['queries'])
  })

  it("offers the cards the facts of the earlier stories it links, never another's, and a cited one joins the pool", async () => {
    const candidate = (id: string) => ({
      id,
      slug: null,
      title: `Earlier ${id}`,
      titleLabel: null,
      summary: `Summary of ${id}.`,
      relevanceSummary: '',
      whyItMatters: '',
      datePublished: '2026-10-01T00:00:00.000Z',
      distance: 0.1,
    })
    const offeredFact = (id: string, url: string) => ({
      ...fields,
      approx: 'exact' as const,
      validity: 'fixed' as const,
      creditedKind: null,
      asOf: null,
      id,
      ref: 'S2F1',
      origin: 'search' as const,
      reusedFromId: null,
      slot: null,
      source: { id: 'S2', url, outlet: 'Outlet', title: 'Title', date: '2026-09-30', kind: 'news-report' },
      supportingSentence: `Sentence of ${id}.`,
      passage: null,
      supportFound: true,
      statement: `Statement of ${id}.`,
      verdict: 'supported' as const,
      verdictProblem: null,
      model: 'm',
      promptVersion: 'v',
    })
    // Facts of a story the pass does not link come first and outnumber the cap; they must not crowd out the linked one
    const unlinked = Array.from({ length: 30 }, (_, i) => ({ storyId: 'earlier-b', fact: offeredFact(`fact-b${i}`, `https://b.example/${i}`) }))
    const fake = fakeDeps({
      earlier: () => ({ stories: [{ number: 1, relation: 'background', facts: [{ statement: 'Earlier A.', supportingSentence: 'Summary of earlier-a.' }] }] }),
      'card-draft': () => cardDraft(['S2F1'], { heading: 'H', place: 'section', sentences: [{ text: 'S.', factIds: ['S2F1'] }] }),
    })
    const result = await runResearchPass(
      {
        ...input(),
        story: { ...story, earlier: [candidate('earlier-a'), candidate('earlier-b')] },
        reusable: [...unlinked, { storyId: 'earlier-a', fact: offeredFact('fact-a', 'https://a.example/x') }],
      },
      fake.deps,
    )

    const write = fake.calls.find(c => c.step === 'card-draft')!.prompt
    expect(write).toContain('Statement of fact-a.')
    expect(write).not.toContain('Statement of fact-b0.')
    const joined = result.pool.facts.find(f => f.reusedFromId === 'fact-a')
    expect(joined).toMatchObject({ ref: 'S2F1', verdict: 'supported', firstPassId: 'pass-1' })
    expect(result.pool.sources.find(s => s.ref === 'S2')?.url).toBe('https://a.example/x')
    expect(result.boxes[0]?.sentences[0]?.factIds).toEqual(['S2F1'])
    expect(result.boxFacts.get('S2F1')?.reusedFromId).toBe('fact-a')
  })

  it("checks the facts a card's search finds and joins them to the pool with their verdicts, after the article, which never reads them", async () => {
    const page = { url: 'https://agency.example/solar', title: 'Solar statistics', date: '2026-11-01', text: 'Solar grew 9 GW in 2023. Panels cost less.' }
    const fake = fakeDeps({
      'gap-extract': () => ({
        usable: true,
        kind: 'official-body',
        outlet: 'Agency',
        facts: [
          { statement: 'Solar grew 9 GW in 2023.', supportingSentence: 'Solar grew 9 GW in 2023.', slot: 'compared', ...fields },
          { statement: 'Panels cost less.', supportingSentence: 'Panels cost less.', slot: 'compared', ...fields },
        ],
      }),
      'facts-check': checking(['S2F2']),
    })
    const result = await runResearchPass(input(), { ...fake.deps, search: async () => ({ results: [page], credits: 1, cached: false }) })

    expect(fake.stepsCalled().indexOf('write')).toBeLessThan(fake.stepsCalled().indexOf('card-question'))
    expect(fake.calls.find(c => c.step === 'write')!.prompt).not.toContain('Solar grew 9 GW')
    expect(result.pool.sources.find(s => s.ref === 'S2')).toMatchObject({ url: page.url, origin: 'search', firstPassId: 'pass-1' })
    expect(result.pool.facts.filter(f => f.sourceRef === 'S2').map(f => [f.ref, f.verdict, f.slot, f.checkedBy?.passId])).toEqual([
      ['S2F1', 'supported', 'compared', 'pass-1'],
      ['S2F2', 'rejected', 'compared', 'pass-1'],
    ])
    // The draft is offered the supported one only
    const draftPrompt = fake.calls.find(c => c.step === 'card-draft')!.prompt
    expect(draftPrompt).toContain('<FACT id="S2F1"')
    expect(draftPrompt).not.toContain('<FACT id="S2F2"')
  })

  it('shows the cards an undated key-term explainer a gap search found as current, and an undated figure from the same page as expired', async () => {
    const explains = 'Net metering credits a household for the power its panels send to the grid.'
    const counts = 'Net metering serves about 300,000 households in Pakistan.'
    const fake = fakeDeps({
      'card-question': prompt =>
        prompt.includes('<CARD name="explainer">')
          ? { ask: true, question: 'What is net metering?', subject: 'net metering', query: 'what is net metering', factIds: [] }
          : NO_QUESTION,
      'gap-extract': () => ({
        usable: true,
        kind: 'analysis',
        outlet: 'Explainer',
        facts: [
          {
            statement: 'Net metering pays households for the solar power they export.',
            supportingSentence: explains,
            slot: 'key_term',
            ...fields,
            validity: 'slow',
          },
          {
            statement: 'About 300,000 Pakistani households use net metering.',
            supportingSentence: counts,
            slot: 'key_term',
            ...fields,
            value: 300_000,
            unit: 'households',
            counted: 'households on net metering in Pakistan',
            validity: 'slow',
          },
        ],
      }),
    })
    // An undated page, as Tavily's general topic gives every result
    const page = { url: 'https://explainer.example/net-metering', title: 'What is net metering', date: null, text: `${explains} ${counts}` }
    await runResearchPass(input(), { ...fake.deps, search: async () => ({ results: [page], credits: 1, cached: false }) })

    const write = fake.calls.find(c => c.step === 'card-draft')!.prompt
    expect(write).toMatch(/ current="true">Net metering pays households/)
    expect(write).toMatch(/ expired="true">About 300,000 Pakistani households/)
  })
})

describe('runResearchPass: the figure check before the fact check', () => {
  // Both pages' first fact, S0F1 and S1F1, carries a figure (22 GW); the second facts carry none
  const extractWithFigures = () => ({
    ...extraction(),
    facts: extraction().facts.map((f, i) => ({ ...f, ...fields, value: i === 0 ? 22 : null, unit: i === 0 ? 'GW' : '' })),
  })
  const poolFact = (result: { pool: Pool }, ref: string) => result.pool.facts.find(f => f.ref === ref)!

  it("writes a removed figure into the pool with the fact's verdict, its other fields and who structured it kept", async () => {
    const fake = fakeDeps({ extract: extractWithFigures, 'figure-check': figuresAnswered({ S1F1: 'computed' }) })
    const result = await runResearchPass(input(), fake.deps)

    expect(result).toMatchObject({ status: 'completed', outcome: 'written' })
    expect(poolFact(result, 'S1F1')).toMatchObject({
      verdict: 'supported',
      structured: {
        value: null,
        valueHigh: null,
        unit: '',
        counted: '',
        approx: 'exact',
        validity: 'fixed',
        by: { model: 'model-extract', promptVersion: 'research-extract' },
      },
      checkedBy: { model: 'model-facts-check', promptVersion: CONTEXT_PROMPT_VERSIONS['fact-check'], passId: 'pass-1' },
    })
    expect(poolFact(result, 'S0F1')).toMatchObject({ verdict: 'supported', structured: { value: 22, unit: 'GW' } })
    expect(result.record.context.removedFigures.map(r => [r.ref, r.answer])).toEqual([['S1F1', 'computed']])
    expect(result.changed).toEqual([])
    const check = fake.calls.find(c => c.step === 'facts-check')!.prompt
    expect(fake.stepsCalled().indexOf('figure-check')).toBeLessThan(fake.stepsCalled().indexOf('facts-check'))
    expect(check.split('figure: 22').length - 1).toBe(1)
  })

  it('leaves the figure of a fact the fact check leaves unjudged in the pool, and out of the removals', async () => {
    const leavesOutS1F1 = (prompt: string): FactCheck => ({ items: checking()(prompt).items.filter(i => items(prompt)[i.number - 1]?.label !== 'Fact S1F1') })
    const fake = fakeDeps({
      extract: extractWithFigures,
      'figure-check': figuresAnswered({ S0F1: 'not-stated', S1F1: 'not-stated' }),
      'facts-check': leavesOutS1F1,
    })
    const result = await runResearchPass(input(), fake.deps)

    expect(poolFact(result, 'S1F1')).toMatchObject({ verdict: 'unjudged', checkedBy: null, structured: { value: 22, unit: 'GW' } })
    expect(poolFact(result, 'S0F1')).toMatchObject({ verdict: 'supported', structured: { value: null, unit: '' } })
    expect(result.record.context.removedFigures.map(r => r.ref)).toEqual(['S0F1'])
  })

  it('fails the pass when the figure call gives no answer, saying whether it may pass, with the pool’s facts unjudged and their figures kept', async () => {
    for (const transient of [true, false]) {
      const fake = fakeDeps({ extract: extractWithFigures, 'figure-check': () => null })
      const call = fake.deps.call
      fake.deps.call = async (step, schema, prompt) => {
        const res = await call(step, schema, prompt)
        return step === 'figure-check' ? { ...res, transient } : res
      }
      const result = await runResearchPass(input(), fake.deps)

      expect(result, `transient ${transient}`).toMatchObject({ status: 'failed', outcome: 'technical', error: 'figure-check: error', transient, version: null })
      expect(fake.stepsCalled()).not.toContain('facts-check')
      for (const ref of ['S0F1', 'S1F1']) expect(poolFact(result, ref), ref).toMatchObject({ verdict: 'unjudged', structured: { value: 22 } })
    }
  })

  it('ends as a budget stop when the budget skips the figure call, the pool’s figures untouched', async () => {
    const fake = fakeDeps({ extract: extractWithFigures, 'figure-check': () => SKIP })
    const result = await runResearchPass(input(), fake.deps)

    expect(result).toMatchObject({ outcome: 'budget', verdict: { kind: 'fallback', reason: 'budget' }, version: null, boxes: [] })
    expect(fake.stepsCalled()).not.toContain('facts-check')
    for (const ref of ['S0F1', 'S1F1']) expect(poolFact(result, ref), ref).toMatchObject({ verdict: 'unjudged', structured: { value: 22 } })
  })

  it('records no removal when the fact check fails or is skipped after the figure check answered: nothing was stored', async () => {
    for (const factsCheck of [() => null, () => SKIP]) {
      const fake = fakeDeps({ extract: extractWithFigures, 'figure-check': figuresAnswered({ S1F1: 'not-stated' }), 'facts-check': factsCheck })
      const result = await runResearchPass(input(), fake.deps)

      expect(fake.stepsCalled()).toContain('figure-check')
      expect(result.record.context.removedFigures).toEqual([])
      for (const ref of ['S0F1', 'S1F1']) expect(poolFact(result, ref), ref).toMatchObject({ verdict: 'unjudged', structured: { value: 22 } })
    }
  })
})

describe('runResearchPass: the record check before the fact check', () => {
  // Both pages' first fact, S0F1 and S1F1, carries a credit and a place; the second facts carry neither
  const extractWithRecords = () => ({
    ...extraction(),
    facts: extraction().facts.map((f, i) => ({
      ...f,
      ...fields,
      ...(i === 0 ? { credited: 'the energy ministry', creditedKind: 'official', place: 'Pakistan' } : {}),
    })),
  })
  /** The record check's answer: `stated` for every field in the prompt but those `answers` names. */
  const recordsAnswered =
    (answers: Record<string, { credited?: CreditAnswer; place?: PlaceAnswer }> = {}) =>
    (prompt: string): RecordCheck => ({
      facts: [...prompt.matchAll(/<FACT id="([^"]+)">/g)].map(m => ({
        id: m[1]!,
        credited: answers[m[1]!]?.credited ?? 'stated',
        place: answers[m[1]!]?.place ?? 'stated',
      })),
    })
  const poolFact = (result: { pool: Pool }, ref: string) => result.pool.facts.find(f => f.ref === ref)!

  it("writes a blanked credit into the pool with the fact's verdict, its kind blanked with it, its place and who structured it kept", async () => {
    const fake = fakeDeps({ extract: extractWithRecords, 'record-check': recordsAnswered({ S1F1: { credited: 'actor' } }) })
    const result = await runResearchPass(input(), fake.deps)

    expect(result).toMatchObject({ status: 'completed', outcome: 'written' })
    expect(poolFact(result, 'S1F1')).toMatchObject({
      verdict: 'supported',
      structured: { credited: '', creditedKind: null, place: 'Pakistan', by: { model: 'model-extract', promptVersion: 'research-extract' } },
    })
    expect(poolFact(result, 'S0F1')).toMatchObject({
      verdict: 'supported',
      structured: { credited: 'the energy ministry', creditedKind: 'official', place: 'Pakistan' },
    })
    expect(result.record.context.blankedFields).toEqual([{ ref: 'S1F1', field: 'credited', value: 'the energy ministry', answer: 'actor' }])
    expect(fake.stepsCalled().indexOf('record-check')).toBeLessThan(fake.stepsCalled().indexOf('facts-check'))
    const check = fake.calls.find(c => c.step === 'facts-check')!.prompt
    expect(check.split('the energy ministry').length - 1).toBe(1)
  })

  it('leaves the fields of a fact the fact check leaves unjudged in the pool, and out of the blanks', async () => {
    const leavesOutS1F1 = (prompt: string): FactCheck => ({ items: checking()(prompt).items.filter(i => items(prompt)[i.number - 1]?.label !== 'Fact S1F1') })
    const fake = fakeDeps({
      extract: extractWithRecords,
      'record-check': recordsAnswered({ S0F1: { place: 'other-place' }, S1F1: { credited: 'not-stated', place: 'not-stated' } }),
      'facts-check': leavesOutS1F1,
    })
    const result = await runResearchPass(input(), fake.deps)

    expect(poolFact(result, 'S1F1')).toMatchObject({ verdict: 'unjudged', checkedBy: null, structured: { credited: 'the energy ministry', place: 'Pakistan' } })
    expect(poolFact(result, 'S0F1')).toMatchObject({ verdict: 'supported', structured: { credited: 'the energy ministry', place: '' } })
    expect(result.record.context.blankedFields).toEqual([{ ref: 'S0F1', field: 'place', value: 'Pakistan', answer: 'other-place' }])
  })

  it('fails the pass when the record call gives no answer, with the pool’s facts unjudged and their fields kept', async () => {
    const fake = fakeDeps({ extract: extractWithRecords, 'record-check': () => null })
    const result = await runResearchPass(input(), fake.deps)

    expect(result).toMatchObject({ status: 'failed', outcome: 'technical', error: 'record-check: error', version: null })
    expect(fake.stepsCalled()).not.toContain('facts-check')
    for (const ref of ['S0F1', 'S1F1'])
      expect(poolFact(result, ref), ref).toMatchObject({ verdict: 'unjudged', structured: { credited: 'the energy ministry' } })
  })
})

describe('runResearchPass, a later pass', () => {
  const pageSource = (ref: string, url: string, outlet: string, origin: PoolSource['origin']): PoolSource => ({
    id: `src-${ref}`,
    ref,
    origin,
    earlierStoryId: null,
    url,
    outlet,
    title: outlet,
    date: '2026-11-12',
    kind: 'news-report',
    country: 'Pakistan',
    relation: 'same-development',
    favicon: null,
    usedRawContent: false,
    voices: [],
    optOutChecked: true,
    firstPassId: 'pass-0',
  })
  const poolFact = (ref: string, statement: string): PoolFact => ({
    id: `fact-${ref}`,
    ref,
    sourceRef: ref.replace(/F\d+$/, ''),
    reusedFromId: null,
    supportingSentence: `${statement} (sentence)`,
    passage: null,
    supportFound: true,
    statement,
    measures: '',
    slot: null,
    structured: { ...(fields as never), by: { model: 'm', promptVersion: 'v' } },
    extractedBy: { model: 'm', promptVersion: 'v' },
    verdict: 'supported',
    verdictProblem: null,
    checkedBy: { model: 'm', promptVersion: 'v', passId: 'pass-0' },
    status: 'unreviewed',
    firstPassId: 'pass-0',
    drop: null,
  })
  const pool: Pool = {
    sources: [pageSource('S0', original.url, 'Pakistan Today', 'original'), pageSource('S1', 'https://dawn.com/solar', 'Dawn', 'cluster')],
    facts: [poolFact('S0F1', 'Pakistan added 22 GW of rooftop solar in two years.'), poolFact('S1F1', 'Imports of panels doubled.')],
    searches: [],
    dropped: [],
  }
  const article = { ...draft(['S0F1']), whyThisMatters: [{ text: 'Cheap power reaches millions.', factIds: ['S1F1'] }] }
  const v1 = {
    id: 'version-1',
    number: 1,
    kind: 'first' as const,
    status: 'current' as const,
    passId: 'pass-0',
    title: article.title,
    titleLabel: article.titleLabel,
    summary: article.summary,
    marketingBlurb: article.marketingBlurb,
    quote: null,
    quoteAttribution: null,
    relevanceReasons: '- Cheap power reaches millions.',
    antifactors: '- The grid lags behind.',
    emotionTag: 'uplifting',
    research: buildResearchedStory({ draft: article, ...researchView(pool) }),
    article: articleOf(article),
    changes: [],
    note: null,
  }
  const reuters = { ...original, storyId: 'member-2', url: 'https://reuters.com/solar', outlet: 'Reuters', content: `Reuters on the boom. ${words('reuters')}` }
  // A card on the new source's fact, which this pass adds as S2F2
  const laterCards = () => cardDraft(['S2F2'], { heading: 'Less demand', sentences: [{ text: 'Grid demand fell.', factIds: ['S2F2'] }] })
  const later = (over: Partial<PassInput> = {}): PassInput => ({
    ...input(pool),
    passId: 'pass-2',
    story: { ...story, clusterMembers: [...story.clusterMembers, reuters] },
    version: v1,
    lastPassDay: '2026-11-15',
    today: '2026-11-20',
    ...over,
  })

  it('searches only since the last pass, and with nothing flagged makes no version and refreshes the cards', async () => {
    const requests: unknown[] = []
    const fake = fakeDeps({ judge: () => ({ sections: [], contradicted: [] }), 'card-draft': laterCards })
    fake.deps.tavily = { search: async request => (requests.push(request), { results: [], credits: 2 }) }
    const result = await runResearchPass(later(), fake.deps)

    expect(result).toMatchObject({ kind: 'later', status: 'completed', outcome: 'unchanged', version: null, record: { cards: 'written' } })
    expect(requests).toEqual([expect.objectContaining({ startDate: '2026-11-15', endDate: '2026-11-20' })])
    // Dawn, which the pool holds, is not read again: Reuters is the one new source, and the original is not extracted
    expect(fake.calls.filter(c => c.step === 'extract').map(c => c.prompt.includes('reuters.com'))).toEqual([true])
    const judge = fake.calls.find(c => c.step === 'judge')!.prompt
    expect(judge.slice(judge.indexOf('<NEW_FACTS>'))).toContain('Reuters')
    expect(result.record.update?.judgments.every(j => j.outcome === 'unchanged')).toBe(true)
    expect(passCalls(result.record).map(c => c.step)).toContain('judge')
    // The judge's call is priced with the others, so the cap and the spending line count it
    expect(result.modelUsd).toBeCloseTo(
      passCalls(result.record).reduce((sum, c) => sum + c.costUsd, 0),
      10,
    )
  })

  it('searches the query the first pass made again over the days since, the window recorded', async () => {
    const firstSearch = {
      kind: 'coverage' as const,
      slot: null,
      angle: null,
      query: 'Pakistan rooftop solar 22 GW',
      normalizedQuery: 'pakistan rooftop solar 22 gw',
      windowStart: '2026-11-05',
      windowEnd: '2026-11-15',
      depth: 'advanced',
      credits: 2,
      results: 3,
      cached: false,
      passId: 'pass-0',
    }
    const requests: unknown[] = []
    const fake = fakeDeps({ judge: () => ({ sections: [], contradicted: [] }) })
    fake.deps.tavily = { search: async request => (requests.push(request), { results: [], credits: 2 }) }
    const result = await runResearchPass(later({ pool: { ...pool, searches: [firstSearch] } }), fake.deps)

    expect(requests).toEqual([expect.objectContaining({ query: 'Pakistan rooftop solar 22 GW', startDate: '2026-11-15', endDate: '2026-11-20' })])
    expect(result.record.skippedQueries).toEqual([])
    expect(result.pool.searches.filter(s => s.passId === 'pass-2' && s.kind === 'coverage')).toEqual([
      expect.objectContaining({ kind: 'coverage', windowStart: '2026-11-15', windowEnd: '2026-11-20' }),
    ])
  })

  it('makes no card write when the pool gained no supported fact and lost none', async () => {
    const fake = fakeDeps()
    const result = await runResearchPass(later({ story }), fake.deps)
    expect(result).toMatchObject({ outcome: 'unchanged', version: null, boxes: [], record: { cards: 'kept' } })
    expect(fake.stepsCalled()).not.toContain('judge')
    expect(fake.stepsCalled()).not.toContain('card-question')
  })

  describe('the card gate', () => {
    const GATE = 'their evals are pending'

    it('builds no cards while it is closed, though the pool changed, and the article step runs as before', async () => {
      const fake = fakeDeps({ judge: () => ({ sections: [], contradicted: [] }), 'card-draft': laterCards })
      const result = await runResearchPass(later(), { ...fake.deps, cardGate: GATE })
      expect(result).toMatchObject({ kind: 'later', status: 'completed', outcome: 'unchanged', boxes: [], record: { cards: 'gated', cardsError: null } })
      expect(fake.stepsCalled()).toContain('judge')
      expect(fake.stepsCalled().filter(s => CARD_RUNNER_STEPS.includes(s))).toEqual([])
      expect(result.pool.searches.filter(s => s.kind === 'gap')).toEqual([])
    })

    it('keeps the cards as they are while it is closed when the pool did not change and none are owed', async () => {
      const fake = fakeDeps()
      const result = await runResearchPass(later({ story }), { ...fake.deps, cardGate: GATE })
      expect(result.record.cards).toBe('kept')
    })

    it('writes the cards a gated pass left owed once it is open, though the pool did not change', async () => {
      const fake = fakeDeps({ 'card-draft': () => cardDraft(['S0F1']) })
      const result = await runResearchPass(later({ story, cardsOwed: true }), fake.deps)
      expect(fake.stepsCalled()).toContain('card-question')
      expect(result.record.cards).toBe('written')
      expect(result.boxes.length).toBeGreaterThan(0)
    })

    it('leaves owed cards owed while it is still closed', async () => {
      const fake = fakeDeps()
      const result = await runResearchPass(later({ story, cardsOwed: true }), { ...fake.deps, cardGate: GATE })
      expect(result.record.cards).toBe('gated')
      expect(fake.stepsCalled().filter(s => CARD_RUNNER_STEPS.includes(s))).toEqual([])
    })
  })

  it('rewrites what new facts make substantially different as the next version, demotes the contradicted fact, and rewrites the cards', async () => {
    const fake = fakeDeps({
      judge: () => ({
        sections: [{ label: 'Why This Matters 1', verdict: 'substantially_different', factIds: ['S2F2'], reason: 'The boom now cuts grid demand.' }],
        contradicted: [{ factId: 'S1F1', byFactIds: ['S2F1'], reason: 'Imports did not double.' }],
      }),
      update: () => ({
        items: [{ label: 'Why This Matters 1', text: 'Rooftop panels cut grid demand.', factIds: ['S2F2'] }],
        quote: '',
        quoteAttribution: '',
        quoteSourceId: '',
      }),
      note: () => ({ lines: ['L1'], namesEveryChange: true }),
      'card-draft': laterCards,
    })
    const result = await runResearchPass(later(), fake.deps)

    expect(result).toMatchObject({ kind: 'later', outcome: 'updated', record: { cards: 'written' } })
    expect(result.version).toMatchObject({ number: 2, kind: 'update', passId: 'pass-2', relevanceReasons: '- Rooftop panels cut grid demand.' })
    expect(result.version!.changes.map(c => c.section)).toEqual(['Why This Matters 1'])
    expect(result.version!.research.paragraphs[0]).toEqual(v1.research.paragraphs[0])
    // Code's line from the fact's statement and credit; the model only chose it
    expect(result.version!.note?.text).toBe('The boom cut grid demand, according to Reuters.')
    expect(result.pool.facts.find(f => f.ref === 'S1F1')).toMatchObject({
      status: 'demoted',
      drop: { passId: 'pass-2', reason: 'contradicted', contradictedBy: ['S2F1'] },
    })
    expect(result.changed).toContain('S1F1')
    // The failure share's items: the one rewritten section the update's checks ran on, and no first-pass draft
    expect(passItemTally(result.record)).toEqual({ checked: 1, failed: 0 })
    // The cards' questions are framed against the new version, from facts the demoted one is no longer among
    const cards = fake.calls.find(c => c.step === 'card-question')!.prompt
    expect(cards).toContain('Rooftop panels cut grid demand.')
    expect(cards).not.toContain('Imports of panels doubled.')
  })

  describe('the background', () => {
    const rewriting = {
      judge: () => ({
        sections: [{ label: 'Why This Matters 1', verdict: 'substantially_different', factIds: ['S2F2'], reason: 'The boom now cuts grid demand.' }],
        contradicted: [{ factId: 'S1F1', byFactIds: ['S2F1'], reason: 'Imports did not double.' }],
      }),
      update: () => ({
        items: [{ label: 'Why This Matters 1', text: 'Rooftop panels cut grid demand.', factIds: ['S2F2'] }],
        quote: '',
        quoteAttribution: '',
        quoteSourceId: '',
      }),
      note: () => ({ lines: ['L1'], namesEveryChange: true }),
    }
    const v1Background = [
      { subject: 'Rooftop solar', kind: 'term' as const, sentences: [{ text: 'Panels on roofs make power where it is used.', factIds: ['S0F1'] }] },
      { subject: 'Panel imports', kind: 'baseline' as const, sentences: [{ text: 'Panel imports grew fast.', factIds: ['S1F1'] }] },
    ]

    it("writes the update's background again when the pool changed, from the facts still usable", async () => {
      const fake = fakeDeps({
        ...rewriting,
        background: () => ({
          items: [{ subject: 'Grid demand', kind: 'baseline', sentences: [{ text: 'Demand on the grid fell as panels spread.', factIds: ['S2F2'] }] }],
        }),
        'background-check': checking(),
      })
      const result = await runResearchPass(later({ version: { ...v1, background: v1Background } }), fake.deps)

      expect(result.record.background?.outcome).toBe('written')
      expect(result.version!.background).toEqual([
        { subject: 'Grid demand', kind: 'baseline', sentences: [{ text: 'Demand on the grid fell as panels spread.', factIds: ['S2F2'] }] },
      ])
      expect(result.version!.research.background).toEqual([
        expect.objectContaining({ subject: 'Grid demand', kind: 'baseline', citations: [expect.objectContaining({ sourceId: 'S2' })] }),
      ])
      expect(result.version!.research.sources.map(s => s.id)).toContain('S2')
      // Written from the new version, and never from the demoted fact
      const prompt = fake.calls.find(c => c.step === 'background')!.prompt
      expect(prompt).toContain('Rooftop panels cut grid demand.')
      expect(prompt).not.toContain('Imports of panels doubled.')
    })

    it("keeps the version before's background, without a sentence on a demoted fact, when its own step fails", async () => {
      const fake = fakeDeps(rewriting)
      const result = await runResearchPass(later({ version: { ...v1, background: v1Background } }), fake.deps)

      expect(result).toMatchObject({ outcome: 'updated', record: { background: { outcome: 'failed' } } })
      expect(result.version!.background).toEqual([v1Background[0]])
      expect(result.version!.research.background?.map(b => b.subject)).toEqual(['Rooftop solar'])
    })

    it('makes no background call when the pass makes no version', async () => {
      const fake = fakeDeps({ judge: () => ({ sections: [], contradicted: [] }) })
      const result = await runResearchPass(later({ version: { ...v1, background: v1Background } }), fake.deps)

      expect(result).toMatchObject({ outcome: 'unchanged', version: null, record: { background: null } })
      expect(fake.stepsCalled()).not.toContain('background')
    })
  })

  it('fails a later pass whose judge or rewrite call failed, saying whether the failure may pass, with no version and the cards kept', async () => {
    for (const failing of ['judge', 'update'] as const) {
      for (const transient of [true, false]) {
        const answers: Responder = {
          judge: () => ({
            sections: [{ label: 'Why This Matters 1', verdict: 'wrong', factIds: ['S2F2'], reason: 'The boom now cuts grid demand.' }],
            contradicted: [],
          }),
          'card-draft': laterCards,
        }
        answers[failing] = () => null
        const fake = fakeDeps(answers)
        const call = fake.deps.call
        fake.deps.call = async (step, schema, prompt) => {
          const res = await call(step, schema, prompt)
          return step === failing ? { ...res, transient } : res
        }
        const result = await runResearchPass(later(), fake.deps)

        expect(result, `${failing}, transient ${transient}`).toMatchObject({
          kind: 'later',
          status: 'failed',
          outcome: 'technical',
          version: null,
          boxes: [],
          error: `${failing}: error`,
          transient,
          record: { cards: 'kept' },
        })
        expect(fake.stepsCalled()).not.toContain('card-question')
      }
    }
  })

  it('fails a later pass whose rewrite checks threw, saying whether the thrown error may pass', async () => {
    for (const transient of [true, false]) {
      const thrown = new Error('socket hang up')
      const fake = fakeDeps({
        judge: () => ({
          sections: [{ label: 'Why This Matters 1', verdict: 'wrong', factIds: ['S2F2'], reason: 'The boom now cuts grid demand.' }],
          contradicted: [],
        }),
        update: () => ({
          items: [{ label: 'Why This Matters 1', text: 'Rooftop panels cut grid demand.', factIds: ['S2F2'] }],
          quote: '',
          quoteAttribution: '',
          quoteSourceId: '',
        }),
        'fact-check': () => {
          throw thrown
        },
        'card-draft': laterCards,
      })
      fake.deps.transient = err => err === thrown && transient
      const result = await runResearchPass(later(), fake.deps)

      expect(result, `transient ${transient}`).toMatchObject({
        kind: 'later',
        status: 'failed',
        outcome: 'technical',
        version: null,
        error: 'unexpected error (Error)',
        transient,
        record: { cards: 'kept' },
      })
    }
  })

  it("judges the facts an earlier later pass found and never judged into the article as this pass's own", async () => {
    // Pass 1 found a Reuters fact and failed before its judge; this pass finds nothing new
    const reutersSource: PoolSource = { ...pageSource('S2', 'https://reuters.com/solar', 'Reuters', 'cluster'), firstPassId: 'pass-1' }
    const found: PoolFact = {
      ...poolFact('S2F1', 'Grid demand fell by a tenth.'),
      firstPassId: 'pass-1',
      checkedBy: { model: 'm', promptVersion: 'v', passId: 'pass-1' },
    }
    const carriedPool: Pool = { ...pool, sources: [...pool.sources, reutersSource], facts: [...pool.facts, found] }
    const judge = () => ({ sections: [], contradicted: [] })

    const judged = fakeDeps({ judge })
    await runResearchPass(later({ story, pool: carriedPool, carried: ['pass-1'] }), judged.deps)
    const prompt = judged.calls.find(c => c.step === 'judge')?.prompt ?? ''
    expect(prompt.slice(prompt.indexOf('<NEW_FACTS>'))).toContain('Grid demand fell by a tenth.')

    // Not carried, the fact counts as judged: nothing new, no judge
    const skipped = fakeDeps({ judge })
    await runResearchPass(later({ story, pool: carriedPool }), skipped.deps)
    expect(skipped.stepsCalled()).not.toContain('judge')
  })

  it('ends as a budget stop, with its demotions and no version or cards, when the budget stops the rewrite', async () => {
    const fake = fakeDeps({
      judge: () => ({ sections: [], contradicted: [{ factId: 'S1F1', byFactIds: ['S2F1'], reason: 'Imports did not double.' }] }),
      update: () => SKIP,
    })
    const result = await runResearchPass(later(), fake.deps)
    expect(result).toMatchObject({ outcome: 'budget', version: null, boxes: [] })
    expect(result.pool.facts.find(f => f.ref === 'S1F1')?.status).toBe('demoted')
    expect(fake.stepsCalled()).not.toContain('card-question')
  })

  describe('the coverage plan', () => {
    const neighbour = {
      ...original,
      storyId: 'neighbour-1',
      url: 'https://geo.tv/solar',
      outlet: 'Geo',
      content: `Geo on the solar boom. ${words('geo')}`,
      assessed: { title: 'Pakistan solar surge', summary: 'Rooftop panels spread.' },
      distance: 0.1,
    }
    const confirming = () => ({ assessments: [{ candidateNumber: 1, isDuplicate: true, reason: 'The same boom.' }] })
    const unjudged = () => ({ sections: [], contradicted: [] })
    const withNeighbour: ResearchStory = { ...story, neighbours: [neighbour] }
    /** The plan a first pass of the story with its neighbour stores. */
    const firstPlan = async () => (await runResearchPass({ ...input(), story: withNeighbour }, fakeDeps({ confirm: confirming }).deps)).record.plan

    it("a first pass asks every step and stores each answer under its prompt's key", async () => {
      expect(await firstPlan()).toEqual({
        confirm: { key: expect.any(String), answer: [1] },
        queries: { key: expect.any(String), answer: [{ query: 'Pakistan rooftop solar 22 GW', language: 'en' }] },
        use: { confirm: 'first pass', queries: 'first pass' },
      })
    })

    it("a later pass takes the last pass's answers whose prompts are the same, asks neither step, and searches the stored queries", async () => {
      const plan = await firstPlan()
      const requests: unknown[] = []
      const fake = fakeDeps({ confirm: confirming, judge: unjudged })
      fake.deps.tavily = { search: async request => (requests.push(request), { results: [], credits: 2 }) }
      const result = await runResearchPass(later({ story: { ...withNeighbour, clusterMembers: [...story.clusterMembers, reuters] }, plan }), fake.deps)

      expect(fake.stepsCalled()).not.toContain('confirm')
      expect(fake.stepsCalled()).not.toContain('queries')
      expect(result.record.plan).toEqual({ ...plan, use: { confirm: 'reused', queries: 'reused' } })
      expect(requests).toEqual([expect.objectContaining({ query: 'Pakistan rooftop solar 22 GW', startDate: '2026-11-15', endDate: '2026-11-20' })])
      // The confirmed neighbour is a candidate as when asked: Dawn, Reuters and Geo
      expect(result.record.research.candidates).toBe(3)
    })

    it('asks the confirmation again when the neighbours changed, and the queries again when the article did', async () => {
      const plan = await firstPlan()
      const other = { ...neighbour, storyId: 'neighbour-2', url: 'https://tribune.com.pk/solar', assessed: { title: 'Panel imports', summary: 'More arrive.' } }
      const changed: ResearchStory = {
        ...withNeighbour,
        neighbours: [neighbour, other],
        original: { ...original, content: `A correction. ${original.content}` },
      }
      const fake = fakeDeps({ confirm: confirming, judge: unjudged })
      const result = await runResearchPass(later({ story: changed, plan }), fake.deps)

      expect(fake.stepsCalled()).toEqual(expect.arrayContaining(['confirm', 'queries']))
      expect(result.record.plan.use).toEqual({ confirm: 'changed', queries: 'changed' })
      expect(result.record.plan.confirm?.key).not.toBe(plan.confirm?.key)
      expect(result.record.plan.queries?.key).not.toBe(plan.queries?.key)
    })

    it('asks every step with no plan stored, and records a story with no neighbours as having nothing to confirm', async () => {
      const fake = fakeDeps({ judge: unjudged })
      const result = await runResearchPass(later({ plan: null }), fake.deps)

      expect(fake.stepsCalled()).toContain('queries')
      expect(result.record.plan).toEqual({
        confirm: null,
        queries: { key: expect.any(String), answer: [{ query: 'Pakistan rooftop solar 22 GW', language: 'en' }] },
        use: { confirm: 'no neighbours', queries: 'no stored plan' },
      })
    })

    it('stores no answer for a confirmation whose call failed, so the next pass asks it again', async () => {
      const fake = fakeDeps({ judge: unjudged })
      const result = await runResearchPass(later({ story: withNeighbour, plan: null }), fake.deps)
      expect(fake.stepsCalled()).toContain('confirm')
      expect(result.record.plan).toMatchObject({ confirm: null, use: { confirm: 'no stored plan' } })
    })
  })

  describe("with an earlier story's fact an earlier pass joined to the pool", () => {
    // The first pass linked earlier-a and joined its offered fact as S2F1; the earlier story offers it again
    const earlierA: PoolSource = { ...pageSource('E1', '', 'Actually Relevant', 'earlier'), earlierStoryId: 'earlier-a', relation: 'background' }
    const joinedSource: PoolSource = { ...pageSource('S2', 'https://a.example/x', 'Outlet', 'search'), relation: 'background' }
    const joined: PoolFact = { ...poolFact('S2F1', 'Statement of fact-a.'), supportingSentence: 'Sentence of fact-a.', reusedFromId: 'fact-a' }
    const joinedPool: Pool = { ...pool, sources: [...pool.sources, earlierA, joinedSource], facts: [...pool.facts, joined] }
    const reusedA = {
      storyId: 'earlier-a',
      fact: {
        ...fields,
        approx: 'exact' as const,
        validity: 'fixed' as const,
        creditedKind: null,
        asOf: null,
        id: 'fact-a',
        ref: 'S2F1',
        origin: 'search' as const,
        reusedFromId: null,
        slot: null,
        source: { id: 'S2', url: 'https://a.example/x', outlet: 'Outlet', title: 'Title', date: '2026-09-30', kind: 'news-report' },
        supportingSentence: 'Sentence of fact-a.',
        passage: null,
        supportFound: true,
        statement: 'Statement of fact-a.',
        verdict: 'supported' as const,
        verdictProblem: null,
        model: 'm',
        promptVersion: 'v',
      },
    }
    /** A card citing every fact the draft is offered whose text holds `needle`, under whichever ref it was offered. */
    const citing = (needle: string) => (prompt: string) => {
      const factIds = [...prompt.matchAll(/<FACT id="([^"]+)"[^>]*>([^<]*)<\/FACT>/g)].filter(m => m[2]!.includes(needle)).map(m => m[1]!)
      return cardDraft(factIds, { heading: 'As before', sentences: [{ text: 'The earlier story reported it.', factIds }] })
    }
    const secondLater = (over: Partial<PassInput> = {}) => later({ pool: joinedPool, reusable: [reusedA], ...over })
    const unchangedJudge = () => ({ sections: [], contradicted: [] })
    const occurrences = (prompt: string, text: string) => prompt.split(text).length - 1

    it('offers that fact once, under its pool ref, and every ref a card cites is a fact of the pool', async () => {
      const fake = fakeDeps({ judge: unchangedJudge, 'card-draft': citing('Statement of fact-a.') })
      const result = await runResearchPass(secondLater(), fake.deps)

      expect(result.record.cards).toBe('written')
      for (const step of ['card-question', 'card-draft'] as const)
        expect(occurrences(fake.calls.find(c => c.step === step)!.prompt, 'Statement of fact-a.'), step).toBe(1)
      const refs = new Set(result.pool.facts.map(f => f.ref))
      for (const box of result.boxes) for (const ref of boxRefs(box)) expect(refs, ref).toContain(ref)
      expect(result.boxes.flatMap(boxRefs)).toEqual(['S2F1'])
      expect(result.pool.facts.filter(f => f.reusedFromId === 'fact-a').map(f => f.ref)).toEqual(['S2F1'])
      expect(result.boxFacts.get('S2F1')?.statement).toBe('Statement of fact-a.')
    })

    it('never offers it again once this story’s pool demoted it', async () => {
      const demoted: Pool = {
        ...joinedPool,
        facts: joinedPool.facts.map(f =>
          f.ref === 'S2F1' ? { ...f, status: 'demoted', drop: { passId: 'pass-1', reason: 'contradicted', contradictedBy: ['S1F1'] } } : f,
        ),
      }
      const fake = fakeDeps({ judge: unchangedJudge, 'card-draft': citing('Statement of fact-a.') })
      const result = await runResearchPass(secondLater({ pool: demoted }), fake.deps)

      expect(occurrences(fake.calls.find(c => c.step === 'card-question')!.prompt, 'Statement of fact-a.')).toBe(0)
      expect(result.boxes.flatMap(boxRefs)).toEqual([])
    })

    it('leaves the cards citing the facts they were written from when a later pass adds a source and keeps them', async () => {
      const second = await runResearchPass(secondLater(), fakeDeps({ judge: unchangedJudge, 'card-draft': citing('Statement of fact-a.') }).deps)
      expect(second.boxes.flatMap(boxRefs).length).toBeGreaterThan(0)

      // A third pass reads one more report, whose facts its fact check rejects: the pool gains no supported fact, so the cards stay
      const bbc = { ...original, storyId: 'member-3', url: 'https://bbc.com/solar', outlet: 'BBC', content: `BBC on the boom. ${words('bbc')}` }
      const rejectAll = (prompt: string): FactCheck => ({
        items: items(prompt).map(i => ({
          number: i.number,
          supported: false,
          problem: 'Not in the sentence.',
          key: false,
          copiedSentence: '',
          followsSource: '',
        })),
      })
      const third = await runResearchPass(
        secondLater({
          passId: 'pass-3',
          pool: second.pool,
          story: { ...story, clusterMembers: [...story.clusterMembers, reuters, bbc] },
          lastPassDay: '2026-11-20',
          today: '2026-11-25',
        }),
        fakeDeps({ 'facts-check': rejectAll }).deps,
      )

      expect(third.record.cards).toBe('kept')
      expect(third.pool.sources.filter(s => s.url === 'https://bbc.com/solar')).toHaveLength(1)
      const byRef = new Map(third.pool.facts.map(f => [f.ref, f]))
      for (const ref of second.boxes.flatMap(boxRefs)) expect(byRef.get(ref)?.statement, ref).toBe(second.boxFacts.get(ref)?.statement)
    })
  })
})
