import { describe, it, expect } from 'vitest'
import { ZERO_USAGE } from '../lib/llmUsage.js'
import { promptText } from '../lib/promptCache.js'
import { TavilyError } from '../lib/tavily.js'
import type { BoxesAnswer, ContextExtraction, CreditAnswer, FigureAnswer, GapList, PlaceAnswer } from '../schemas/storyContext.js'
import { contextFact } from '../test/contextFixtures.js'
import {
  buildStoryContext,
  CONTEXT_PROMPT_VERSIONS,
  planSearches,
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

const gap = (
  response: 'yes' | 'partly' | 'no',
  over: { searches?: GapList['searches']; quote?: string; action?: string; elsewhere?: string } = {},
): GapList => ({
  slots: [
    { slot: 'compared', needed: true, covered: 'no' },
    { slot: 'why_now', needed: true, covered: 'no' },
    { slot: 'build_up', needed: false, covered: 'no' },
    { slot: 'response', needed: true, covered: response },
  ],
  responseInStory: over.quote ?? '',
  responseSearches: { action: over.action ?? '', elsewhere: over.elsewhere ?? '' },
  searches: over.searches ?? [],
})

const search = (slot: GapList['searches'][number]['slot'], query: string, recent = false) => ({ slot, wanted: `wanted for ${slot}`, query, recent })

/** A gap list whose two response searches are given, and nothing else is searched. */
const responseGap = (action = 'peat restoration', elsewhere = 'peat fire prevention worked elsewhere', searches: GapList['searches'] = []) =>
  gap('no', { action, elsewhere, searches })

interface Fakes {
  gap?: GapList
  boxes?: BoxesAnswer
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

const result = (url: string, text = 'Officials say a moratorium on peat drainage has cut fires by half since 2016. Other text.') => ({
  url,
  title: `Title ${url}`,
  date: '2026-11-10',
  text,
})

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
          facts: [...prompt.matchAll(/<FACT id="([^"]+)">\n((?:<CREDITED>.*\n)?)((?:<PLACE>.*\n)?)/g)].map(m => ({
            id: m[1],
            credited: m[2] ? (f.records?.[m[1]!]?.credited ?? 'stated') : 'none',
            place: m[3] ? (f.records?.[m[1]!]?.place ?? 'stated') : 'none',
          })),
        }
      else if (step === 'gap-list') parsed = f.gap ?? gap('yes')
      else if (step === 'extract')
        parsed = f.extract
          ? f.extract(prompt)
          : {
              usable: true,
              kind: 'official-body',
              outlet: 'Agency',
              facts: [
                {
                  statement: 'A moratorium cut fires by half.',
                  supportingSentence: 'Officials say a moratorium on peat drainage has cut fires by half since 2016.',
                  slot: 'response',
                  ...fields,
                },
              ],
            }
      else if (step === 'write') parsed = f.boxes ?? { boxes: [] }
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

const responseBox = (factIds: string[]): BoxesAnswer['boxes'][number] => ({
  slot: 'response',
  heading: "What's being done",
  teaser: 'A moratorium since 2016',
  place: 'W1',
  sentences: [{ text: 'A drainage moratorium has halved fires since 2016.', factIds }],
  visual: { kind: 'none', tiles: [], measure: '', unit: '', points: [], apart: null },
})

describe('buildStoryContext', () => {
  it('skips a story whose research run holds no facts', async () => {
    const { deps, prompts } = fakeDeps()
    const out = await buildStoryContext(input({ sources: [{ ...input().sources[0]!, facts: [] }] }), deps)
    expect(out).toMatchObject({ status: 'skipped', outcome: 'no-research', facts: [], boxes: [] })
    expect(prompts).toEqual({})
  })

  it('searches nothing when nothing needed is uncovered, and stores every fact with its verdict', async () => {
    const { deps, requests, prompts } = fakeDeps({
      gap: { ...gap('yes'), slots: gap('yes').slots.map(s => ({ ...s, covered: 'yes' as const })) },
      reject: ['Fact S0F2'],
    })
    const out = await buildStoryContext(input(), deps)
    expect(requests).toEqual([])
    expect(out.status).toBe('completed')
    expect(out.facts.map(f => [f.ref, f.verdict, f.model, f.promptVersion])).toEqual([
      ['S0F1', 'supported', 'model-structure', CONTEXT_PROMPT_VERSIONS.structure],
      ['S0F2', 'rejected', 'model-structure', CONTEXT_PROMPT_VERSIONS.structure],
    ])
    expect(out.record.droppedFacts).toEqual([
      { ref: 'S0F2', text: 'The 2015 fires burned 2.6 million hectares.', verdict: 'rejected', problem: 'fails the fact check: not stated' },
    ])
    // Rejected facts never reach the write prompt
    expect(prompts.write![0]).toContain('S0F1')
    expect(prompts.write![0]).not.toContain('S0F2')
  })

  it('makes at most 3 searches, the two response angles first and then the other slots in order', async () => {
    const { deps, requests } = fakeDeps({
      gap: responseGap('indonesia peat restoration agency results', 'what stopped peat fires in other countries', [
        search('compared', 'peat fires record 2015 comparison'),
        search('why_now', 'el nino drought indonesia 2026', true),
        search('build_up', 'not needed'),
      ]),
    })
    const out = await buildStoryContext(input(), deps)
    expect(requests.map(r => [r.query, r.recent, r.endDate])).toEqual([
      ['indonesia peat restoration agency results', false, '2026-11-14'],
      ['what stopped peat fires in other countries', false, '2026-11-14'],
      ['peat fires record 2015 comparison', false, '2026-11-14'],
    ])
    expect(out.record.searches.map(s => [s.slot, s.wanted])).toEqual([
      ['response', 'Who is responding to the problem and what is being done about it: responses under way and solutions being tried.'],
      ['response', 'What has worked against the same problem in other places or at other times.'],
      ['compared', 'wanted for compared'],
    ])
    expect(out.record.responseFallback).toBe(false)
  })

  it('fills each missing response angle from the title, and records the fallback', async () => {
    const story = { title: input().title, text: 'Our text.' }
    const both = planSearches(gap('partly', { searches: [search('compared', 'peat fires record')] }), story)
    expect(both.searches.map(s => [s.slot, s.query])).toEqual([
      ['response', 'Indonesia peat fires burn 2.88 million hectares response'],
      ['response', 'Indonesia peat fires burn 2.88 million solutions that worked elsewhere'],
      ['compared', 'peat fires record'],
    ])
    expect(both).toMatchObject({ fallback: true, responseSearched: true })
    const one = planSearches(gap('no', { action: 'peat restoration agency' }), story)
    expect(one.searches.map(s => s.query)).toEqual(['peat restoration agency', 'Indonesia peat fires burn 2.88 million solutions that worked elsewhere'])
    expect(one.fallback).toBe(true)
  })

  it('runs a repeated query once and gives its place to the next search', () => {
    const plan = planSearches(responseGap('peat restoration', ' Peat Restoration ', [search('compared', 'peat fires record'), search('why_now', 'drought')]), {
      title: 'T',
      text: 'Our text.',
    })
    expect(plan.searches.map(s => s.query)).toEqual(['peat restoration', 'peat fires record', 'drought'])
  })

  it('makes no response search when the facts cover it, leaving all 3 to the other slots', () => {
    const plan = planSearches(
      gap('yes', {
        action: 'ignored',
        elsewhere: 'ignored too',
        searches: [search('compared', 'one'), search('why_now', 'two'), search('compared', 'three'), search('why_now', 'four')],
      }),
      { title: 'T', text: 'Our text.' },
    )
    expect(plan.searches.map(s => s.query)).toEqual(['one', 'two', 'three'])
    expect(plan).toMatchObject({ fallback: false, responseSearched: false })
  })

  it('searches no response the story itself reports, and does not record it as not found', async () => {
    const { deps, requests } = fakeDeps({ gap: gap('no', { action: 'peat restoration', quote: 'Smoke reaches millions of people.' }) })
    const out = await buildStoryContext(input(), deps)
    expect(requests).toEqual([])
    expect(out.record.responseInStory).toBe('Smoke reaches millions of people.')
    expect(out.record.responseNotFound).toBe(false)
  })

  it('ignores a claimed response quote the story does not hold', () => {
    const plan = planSearches(gap('no', { quote: 'A sentence we never wrote.' }), { title: 'T', text: 'Our text.' })
    expect(plan).toMatchObject({ storyReports: null, fallback: true, responseSearched: true })
    expect(plan.searches).toHaveLength(2)
  })

  it('adds no card when the response was searched for and nothing supported answers it, and records it as not found', async () => {
    const { deps } = fakeDeps({ gap: responseGap(), reject: ['Fact S1F1', 'Fact S2F1'] })
    const out = await buildStoryContext(input(), deps)
    expect(out.boxes).toEqual([])
    expect(out.record.responseNotFound).toBe(true)
    expect(out.outcome).toBe('none-kept')
  })

  it('writes a response box from a supported search fact, and then records nothing as not found', async () => {
    const { deps, prompts } = fakeDeps({ gap: responseGap(), boxes: { boxes: [responseBox(['S1F1'])] } })
    const out = await buildStoryContext(input(), deps)
    expect(out.boxes).toEqual([
      {
        type: 'response',
        heading: "What's being done",
        teaser: 'A moratorium since 2016',
        place: 'W1',
        sentences: [{ text: 'A drainage moratorium has halved fires since 2016.', factIds: ['S1F1'] }],
        visual: null,
      },
    ])
    expect(out.record.responseNotFound).toBe(false)
    const s1 = out.facts.find(f => f.ref === 'S1F1')!
    expect(s1).toMatchObject({
      origin: 'search',
      slot: 'response',
      supportFound: true,
      model: 'model-extract',
      source: { id: 'S1', outlet: 'Agency', kind: 'official-body', date: '2026-11-10' },
    })
    expect(s1.passage).toBe('Officials say a moratorium on peat drainage has cut fires by half since 2016. Other text.')
    expect(out.writer).toEqual({ model: 'model-write', promptVersion: CONTEXT_PROMPT_VERSIONS.write })
    expect(prompts['box-check']![0]).toContain('Box 1 sentence 1')
  })

  it('costs no credits for a cached search, and totals model cost and credits apart', async () => {
    const { deps } = fakeDeps({
      gap: responseGap('cached query', 'fresh query'),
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
    // No box written, so no box check
    expect(out.record.calls.map(c => c.step)).toEqual(['structure', 'gap-list', 'extract', 'extract', 'fact-check', 'write'])
  })

  it("drops opted-out and blocklisted results, and the story's own sources", async () => {
    const { deps, prompts } = fakeDeps({
      gap: gap('yes', { searches: [search('compared', 'q')] }),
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

  it('keeps the other sources when one extraction fails to parse', async () => {
    let n = 0
    const { deps } = fakeDeps({
      gap: gap('yes', { searches: [search('compared', 'q')] }),
      answers: { q: { results: [result('https://one.example/a'), result('https://two.example/a')], credits: 1, cached: false } },
      extract: () =>
        ++n === 1
          ? null
          : {
              usable: true,
              kind: 'news-report',
              outlet: '',
              facts: [
                {
                  statement: 'A moratorium cut fires.',
                  supportingSentence: 'Officials say a moratorium on peat drainage has cut fires by half since 2016.',
                  slot: 'response',
                  ...fields,
                },
              ],
            },
    })
    const out = await buildStoryContext(input(), deps)
    expect(out.status).toBe('completed')
    expect(out.record.extractionDrops).toEqual([{ url: 'https://one.example/a', reason: 'parse_failure' }])
    expect(out.facts.filter(f => f.origin === 'search').map(f => [f.ref, f.source.outlet])).toEqual([['S2F1', 'two.example']])
  })

  it("shows the structure and extraction steps each source's publication day with its weekday", async () => {
    const { deps, prompts } = fakeDeps({ gap: gap('yes', { searches: [search('compared', 'q')] }) })
    await buildStoryContext(input(), deps)
    // Research's source is dated 2026-11-12, the search result 2026-11-10 (`result`)
    expect(prompts.structure![0]).toContain('published="2026-11-12 (Thursday)"')
    expect(prompts.extract![0]).toContain('<DATE>2026-11-10 (Tuesday)</DATE>')
  })

  it("stores a search fact's as-of later than its page's publication day as none, and keeps one on that day", async () => {
    const searchFact = (statement: string, asOf: string) => ({
      statement,
      supportingSentence: 'Officials say a moratorium on peat drainage has cut fires by half since 2016.',
      slot: 'response' as const,
      ...fields,
      asOf,
    })
    const { deps } = fakeDeps({
      gap: gap('yes', { searches: [search('compared', 'q')] }),
      answers: { q: { results: [result('https://one.example/a')], credits: 1, cached: false } },
      extract: () => ({
        usable: true,
        kind: 'official-body',
        outlet: 'Agency',
        facts: [searchFact('Fires peak next week.', '2026-11-11'), searchFact('A moratorium cut fires.', '2026-11-10')],
      }),
    })
    const out = await buildStoryContext(input(), deps)
    // The page is dated 2026-11-10 (`result`)
    expect(out.facts.filter(f => f.origin === 'search').map(f => [f.ref, f.asOf])).toEqual([
      ['S1F1', null],
      ['S1F2', '2026-11-10'],
    ])
  })

  it('shows the write an undated key-term explainer as current, and an undated figure from the same page as expired', async () => {
    const explains = 'Peat is soil made of partly decayed plants, and it can smoulder underground for months.'
    const counts = 'Indonesia holds about 13 million hectares of peat.'
    const keyTerm = gap('yes', { searches: [search('key_term', 'what is peat')] })
    const { deps, prompts } = fakeDeps({
      gap: { ...keyTerm, slots: [...keyTerm.slots, { slot: 'key_term', needed: true, covered: 'no' }] },
      // An undated page, as Tavily's general topic gives every result
      answers: {
        'what is peat': { results: [{ ...result('https://explainer.example/peat', `${explains} ${counts}`), date: null }], credits: 1, cached: false },
      },
      extract: () => ({
        usable: true,
        kind: 'analysis',
        outlet: 'Explainer',
        facts: [
          {
            statement: 'Peat is partly decayed plant soil that can burn underground for months.',
            supportingSentence: explains,
            slot: 'key_term',
            ...fields,
            validity: 'slow',
          },
          {
            statement: 'Indonesia has about 13 million hectares of peat.',
            supportingSentence: counts,
            slot: 'key_term',
            ...fields,
            value: 13_000_000,
            unit: 'hectares',
            counted: 'peat in Indonesia',
            validity: 'slow',
          },
        ],
      }),
    })
    await buildStoryContext(input(), deps)
    expect(prompts.write![0]).toMatch(/<FACT id="S1F1"[^>]* current="true">Peat is partly decayed/)
    expect(prompts.write![0]).toMatch(/<FACT id="S1F2"[^>]* expired="true">Indonesia has about 13 million/)
  })

  it('ends a story as a technical failure on a Tavily error, with what it spent', async () => {
    const { deps } = fakeDeps({ gap: responseGap(), searchError: new TavilyError('Tavily search failed: HTTP 502', 502) })
    const out = await buildStoryContext(input(), deps)
    expect(out).toMatchObject({ status: 'failed', outcome: 'technical', error: 'Tavily search failed: HTTP 502', facts: [], boxes: [] })
    expect(out.modelUsd).toBeCloseTo(0.002, 10)
  })

  it('marks a technical failure transient as its deps judge it: a search error by `transient`, a required call by its result', async () => {
    const { deps } = fakeDeps({ gap: responseGap(), searchError: new TavilyError('Tavily search failed: HTTP 502', 502) })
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

  it('is never transient when it completes or skips', async () => {
    expect((await buildStoryContext(input(), fakeDeps().deps)).transient).toBe(false)
  })

  it('keeps the credits and records of the searches that completed when another fails', async () => {
    const { deps } = fakeDeps({ gap: responseGap('first', 'fails', [search('compared', 'third')]) })
    const fake = deps.search
    // The failing search answers first; the others complete after it, and were billed all the same
    deps.search = async request => {
      if (request.query === 'fails') throw new TavilyError('Tavily search failed: HTTP 502', 502)
      await new Promise(resolve => setTimeout(resolve, 5))
      return fake(request)
    }
    const out = await buildStoryContext(input(), deps)
    expect(out).toMatchObject({ status: 'failed', outcome: 'technical', error: 'Tavily search failed: HTTP 502', facts: [], boxes: [] })
    expect(out.credits).toBe(2)
    expect(out.record.searches.map(s => [s.query, s.credits, s.results, s.kept])).toEqual([
      ['first', 1, 1, []],
      ['third', 1, 1, []],
    ])
  })

  it('stores a range whose two ends are the same value as a single value, so a chart can draw it', async () => {
    const { deps } = fakeDeps()
    const original = deps.call
    deps.call = async (step, schema, prompt) =>
      step === 'structure'
        ? {
            parsed: {
              facts: [
                { id: 'S0F1', ...fields, value: 2880000, valueHigh: 2880000, unit: 'hectares' },
                { id: 'S0F2', ...fields, value: 5000, valueHigh: 5400, unit: 'people' },
              ],
            } as never,
            outcome: 'ok',
            usage: ZERO_USAGE,
            costUsd: 0,
            model: 'm',
          }
        : original(step, schema, prompt)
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

  it('offers reused facts under new ids, and stores those a kept box cites', async () => {
    const reused = {
      id: 'earlier-fact-1',
      ref: 'S3F2',
      origin: 'search' as const,
      reusedFromId: null,
      slot: null,
      source: { id: 'S3', url: 'https://earlier.example/a', outlet: 'Earlier', title: 'Earlier', date: '2026-11-01', kind: 'official-body' },
      supportingSentence: 'The agency has restored 1.2 million hectares.',
      passage: null,
      supportFound: true,
      statement: 'The agency restored 1.2 million hectares.',
      ...fields,
      asOf: null,
      creditedKind: null,
      verdict: 'supported' as const,
      verdictProblem: null,
      model: 'old',
      promptVersion: 'old',
    }
    const { deps, prompts } = fakeDeps({ boxes: { boxes: [responseBox(['S1F1'])] } })
    const out = await buildStoryContext(input({ reusable: [reused] }), deps)
    expect(prompts['gap-list']![0]).toContain('id="S1F1"')
    expect(out.facts.find(f => f.ref === 'S1F1')).toMatchObject({ reusedFromId: 'earlier-fact-1', verdict: 'supported', model: 'old', source: { id: 'S1' } })
    expect(prompts['fact-check']![0]).not.toContain('Fact S1F1')
  })
})

describe('buildStoryContext: the figure check before the fact check', () => {
  const allCovered = { ...gap('yes'), slots: gap('yes').slots.map(s => ({ ...s, covered: 'yes' as const })) }
  const withFigures: Fakes = {
    gap: allCovered,
    structured: {
      S0F1: { value: 2_880_000, unit: 'hectares', counted: 'area burned' },
      S0F2: { value: 2_600_000, unit: 'hectares', counted: 'area burned in 2015' },
    },
  }

  it('judges the figures before the fact check, which is shown a removed figure’s fact without it, and records the removal', async () => {
    const { deps, prompts } = fakeDeps({ ...withFigures, figures: { S0F1: 'not-stated' } })
    const out = await buildStoryContext(input(), deps)

    expect(out.record.calls.map(c => c.step)).toEqual(['structure', 'gap-list', 'figure-check', 'fact-check', 'write'])
    const check = prompts['fact-check']![0]!
    expect(check).not.toContain('figure: 2.88 million hectares')
    expect(check).toContain('figure: 2.6 million hectares')
    expect(out.facts.map(f => [f.ref, f.value, f.counted, f.verdict])).toEqual([
      ['S0F1', null, '', 'supported'],
      ['S0F2', 2_600_000, 'area burned in 2015', 'supported'],
    ])
    expect(out.record.removedFigures).toEqual([{ ref: 'S0F1', figure: '2.88 million hectares', counted: 'area burned', answer: 'not-stated' }])
  })

  it('makes no figure call and records no removal when no fact carries a figure', async () => {
    const { deps } = fakeDeps({ gap: allCovered })
    const out = await buildStoryContext(input(), deps)
    expect(out.record.calls.map(c => c.step)).toEqual(['structure', 'gap-list', 'fact-check', 'write'])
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
  const allCovered = { ...gap('yes'), slots: gap('yes').slots.map(s => ({ ...s, covered: 'yes' as const })) }
  const withRecords: Fakes = {
    gap: allCovered,
    structured: {
      S0F1: { value: 2_880_000, unit: 'hectares', counted: 'area burned', credited: 'Indonesia’s disaster agency', creditedKind: 'official', place: 'Riau' },
      S0F2: { place: 'Indonesia' },
    },
  }

  it('checks credits and places after the figure check, and the fact check is shown a fact without the field its source does not state', async () => {
    const { deps, prompts } = fakeDeps({ ...withRecords, records: { S0F1: { credited: 'own-voice' } } })
    const out = await buildStoryContext(input(), deps)

    expect(out.record.calls.map(c => c.step)).toEqual(['structure', 'gap-list', 'figure-check', 'record-check', 'fact-check', 'write'])
    const check = prompts['fact-check']![0]!
    expect(check).not.toContain('credited to: Indonesia’s disaster agency')
    expect(check).toContain('place: Riau')
    // The fact stays, with its figure and place, its credit gone
    expect(out.facts.map(f => [f.ref, f.value, f.credited, f.creditedKind, f.place, f.verdict])).toEqual([
      ['S0F1', 2_880_000, '', null, 'Riau', 'supported'],
      ['S0F2', null, '', null, 'Indonesia', 'supported'],
    ])
    expect(out.record.blankedFields).toEqual([{ ref: 'S0F1', field: 'credited', value: 'Indonesia’s disaster agency', answer: 'own-voice' }])
  })

  it('makes no record call and records no blank when no fact carries a credit or a place', async () => {
    const { deps } = fakeDeps({ gap: allCovered })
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
  const allCovered = { ...gap('yes'), slots: gap('yes').slots.map(s => ({ ...s, covered: 'yes' as const })) }

  it('neither structures nor checks again what an earlier run judged, carries its supported facts over and writes the cards from them', async () => {
    const facts = [
      earlierFact('row-1', 'S0F1', orig.url, orig.facts[0]!.statement),
      earlierFact('row-2', 'S4F1', 'https://agency.example/plan', 'The agency plans to restore 2 million hectares.'),
    ]
    const { deps, prompts, requests } = fakeDeps({ gap: allCovered, boxes: { boxes: [responseBox(['S2F1'])] } })
    const out = await buildStoryContext(input({ earlier: earlier({ facts, judged: [judgedKey(0), judgedKey(1)] }) }), deps)

    expect(prompts.structure).toBeUndefined()
    expect(prompts['fact-check']).toBeUndefined()
    expect(requests).toEqual([])
    // Each earlier page under a new id after research's; both offered to the gap list and the write
    expect(prompts['gap-list']![0]).toContain('id="S1F1"')
    expect(prompts.write![0]).toContain('S2F1')
    expect(out.record.facts).toMatchObject({ research: 0, carried: 2, supported: 0 })
    // Only the carried fact a kept box cites is stored with the new run, pointing at its earlier row
    expect(out.facts.map(f => [f.ref, f.origin, f.reusedFromId, f.verdict, f.model])).toEqual([['S2F1', 'search', 'row-2', 'supported', 'earlier-model']])
    expect(out).toMatchObject({ status: 'completed', outcome: 'built' })
  })

  it('structures and checks only the research facts no earlier run judged', async () => {
    const { deps, prompts } = fakeDeps({ gap: allCovered })
    const out = await buildStoryContext(input({ earlier: earlier({ judged: [judgedKey(0)] }) }), deps)
    expect(prompts.structure![0]).toContain('<FACT id="S0F2"')
    expect(prompts.structure![0]).not.toContain('<FACT id="S0F1"')
    expect(out.facts.map(f => f.ref)).toEqual(['S0F2'])
    expect(out.record.facts).toMatchObject({ research: 1, leftOut: 0, carried: 0 })
  })

  it('skips the queries and response angles an earlier run searched, records them, and gives their places to the rest', async () => {
    const { deps, requests } = fakeDeps({
      gap: responseGap('peat restoration agency', 'what stopped peat fires elsewhere', [
        search('compared', 'Peat  Fires Record'),
        search('why_now', 'el nino drought'),
        search('build_up', 'not needed'),
        search('compared', 'peat fires 2015'),
      ]),
    })
    const out = await buildStoryContext(input({ earlier: earlier({ queries: ['peat fires record'], angles: ['action'] }) }), deps)
    expect(requests.map(r => r.query)).toEqual(['what stopped peat fires elsewhere', 'el nino drought', 'peat fires 2015'])
    expect(out.record.skippedSearches).toEqual([
      { slot: 'response', query: 'peat restoration agency' },
      { slot: 'compared', query: 'Peat  Fires Record' },
    ])
    expect(out.record.searches.map(s => [s.slot, s.angle ?? null])).toEqual([
      ['response', 'elsewhere'],
      ['why_now', null],
      ['compared', null],
    ])
  })

  it('reads no page an earlier run read', async () => {
    const { deps, prompts } = fakeDeps({ gap: responseGap() })
    const out = await buildStoryContext(input({ earlier: earlier({ read: ['https://new-1.example/a'] }) }), deps)
    expect(out.record.sourceDrops).toEqual([{ url: 'https://new-1.example/a', search: 0, reason: 'read' }])
    expect(prompts.extract).toHaveLength(1)
    expect(prompts.extract![0]).toContain('https://new-2.example/a')
  })

  it('counts a response angle searched before as looked for: nothing sourced answers it, so no card and recorded as not found', async () => {
    const { deps, requests } = fakeDeps({ gap: responseGap() })
    const out = await buildStoryContext(input({ earlier: earlier({ angles: ['action', 'elsewhere'] }) }), deps)
    expect(requests).toEqual([])
    expect(out.record.skippedSearches.map(s => s.slot)).toEqual(['response', 'response'])
    expect(out.record.responseNotFound).toBe(true)
    expect(out.boxes).toEqual([])
  })
})
