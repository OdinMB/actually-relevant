import { describe, it, expect } from 'vitest'
import type { ResearchStory } from './fixtures.js'
import type { ResearchSource, StoryResearch } from './pipeline.js'
import { citedOutlets, dropTotals, ratingChange, renderDrafts, renderResearchReport, researchFileNames, verdictCounts, writingFallbacks } from './report.js'
import type { Draft } from '../../../schemas/research.js'

const src = (id: string, outlet: string, origin: ResearchSource['origin'] = 'search'): ResearchSource => ({
  id,
  origin,
  url: `https://${outlet}/x`,
  title: `${outlet} title`,
  outlet,
  date: '2026-11-12',
  favicon: null,
  usedRawContent: false,
  kind: 'news-report',
  country: 'Pakistan',
  relation: 'same-development',
  facts: [{ id: `${id}F1`, statement: `${outlet} fact`, supportingSentence: `${outlet} sentence`, measures: '', found: true }],
  voices: [],
})

const draft = (rating: number): Draft => ({
  titleLabel: 'Solar power',
  title: 'Pakistan adds 22 GW of rooftop solar',
  story: [{ text: 'Pakistan added 22 GW of rooftop solar in two years.', factIds: ['S1F1', 'S2F1', 'S1F1'] }],
  summary: 'Summary',
  whyThisMatters: [{ text: 'Cheap power reaches millions.', factIds: [] }],
  caveats: [{ text: 'Imports came first.', factIds: ['E1F1'] }],
  quote: 'We have added 22GW',
  quoteAttribution: 'Prime minister',
  quoteSourceId: 'S0',
  marketingBlurb: 'Blurb',
  relevanceCalculation: ['- **Energy:** 6'],
  rating,
  oldNews: { isOld: false, firstHappened: 'unknown' },
  contradicted: { isContradicted: false, factIds: [] },
})

function result(storyId: string, over: Partial<StoryResearch> = {}): StoryResearch {
  return {
    storyId,
    calls: [{ step: 'write', outcome: 'ok', usage: { input: 1000, cached: 0, output: 500, reasoning: 100 }, costUsd: 0.002, model: 'gpt-6-luna' }],
    credits: 2,
    searches: [{ query: 'q', language: 'en', results: 3, credits: 2, cached: false }],
    candidates: 4,
    drops: { syndicated: 1 },
    sources: [src('S0', 'Pakistan Today', 'original'), src('S1', 'Dawn', 'cluster'), src('S2', 'reuters.com')],
    earlier: [
      {
        id: 'E1',
        storyId: 'e1',
        slug: 'e1',
        title: 'Earlier',
        date: '2026-03-01',
        relation: 'background',
        facts: [{ id: 'E1F1', statement: 'e', supportingSentence: 'e', measures: '', found: false }],
      },
    ],
    draft: draft(4),
    rewritten: false,
    problems: [],
    checks: [{ problems: [], longestRuns: [], unjudged: [], numberHints: [] }],
    failedOn: null,
    support: { facts: 4, found: 3 },
    optOutChecked: false,
    verdict: { kind: 'research-rating', rating: 4 },
    ...over,
  }
}

const story = (id: string, relevance: number): ResearchStory => ({
  id,
  slug: `${id}-slug`,
  datePublished: '2026-11-13T07:00:00.000Z',
  original: {
    storyId: id,
    title: 't',
    url: 'https://www.pakistantoday.com.pk/x',
    outlet: 'Pakistan Today',
    language: 'en',
    datePublished: null,
    dateCrawled: '2026-11-12T08:00:00.000Z',
    content: 'c',
  },
  assess: { title: 't', content: 'c', publisher: 'p', url: 'u', guidelines: { factors: '', antifactors: '', ratings: '' }, emotionTag: null },
  published: {
    titleLabel: 'Label',
    title: `${id} published title`,
    summary: 's',
    whyThisMatters: '- w',
    caveats: '- c',
    relevance,
    relevanceCalculation: '',
    quote: null,
    quoteAttribution: null,
    marketingBlurb: null,
  },
  clusterMembers: [],
  neighbours: [],
  earlier: [],
})

describe('citedOutlets', () => {
  it('names each cited outlet once, in order, our earlier stories as ours and unknown ids as they are', () => {
    expect(citedOutlets(['S1F1', 'S2F1', 'S1F3', 'E1F1', 'S9F9'], result('a'))).toEqual(['Dawn', 'reuters.com', 'Actually Relevant (earlier)', 'S9F9'])
  })
})

describe('ratingChange', () => {
  it('compares the research rating with the stored one for every story with a draft', () => {
    const c = ratingChange(
      [story('a', 6), story('b', 5), story('c', 6)],
      [result('a'), result('b', { draft: draft(5) }), result('c', { draft: null, verdict: { kind: 'fallback', reason: 'budget' } })],
    )
    expect(c).toEqual({
      compared: 2,
      mean: -1,
      down: 1,
      same: 1,
      up: 0,
      byDelta: [
        [-2, 1],
        [0, 1],
      ],
    })
  })
})

describe('verdictCounts and dropTotals', () => {
  it('counts verdicts and fallback reasons, and sums drops by reason', () => {
    const results = [
      result('a'),
      result('b', { verdict: { kind: 'fallback', reason: 'budget' }, drops: { syndicated: 2, cap: 1 } }),
      result('c', { verdict: { kind: 'fallback', reason: 'budget' } }),
    ]
    expect(verdictCounts(results)).toEqual({
      kinds: { keep: 0, 'research-rating': 1, stale: 0, contradicted: 0, fallback: 2 },
      fallbackReasons: [['budget', 2]],
    })
    expect(dropTotals(results)).toEqual({ syndicated: 4, cap: 1 })
  })
})

describe('writingFallbacks', () => {
  const noSource = { kind: 'fallback', reason: 'no usable source', category: 'no_other_coverage' } as const
  const failedCheck = { kind: 'fallback', reason: 'a key claim failed the check after repair (Title)', category: 'draft_failed_check' } as const

  const notKept = { kind: 'fallback', reason: 'no usable source', category: 'not_confirmed' } as const
  const stopped = (id: string, verdict: StoryResearch['verdict']) => result(id, { verdict, calls: [], draft: null })

  it("leaves a run that stopped before the write out of the writing step's rate, counting it apart by category (owner, 2026-12-01)", () => {
    const results = [
      result('a'),
      stopped('b', noSource),
      result('c', { verdict: failedCheck }),
      result('d'),
      result('e'),
      stopped('f', notKept),
      stopped('g', noSource),
    ]
    const w = writingFallbacks(results)
    expect(w).toMatchObject({
      runs: 4,
      fallbacks: 1,
      beforeWrite: [
        ['no_other_coverage', 2],
        ['not_confirmed', 1],
      ],
    })
    // Wilson 95% for 1 of 4
    expect(w.low).toBeCloseTo(0.0456, 3)
    expect(w.high).toBeCloseTo(0.6994, 3)
  })

  it('gives no interval when no run reached the write', () => {
    expect(writingFallbacks([stopped('b', noSource)])).toEqual({ runs: 0, fallbacks: 0, beforeWrite: [['no_other_coverage', 1]], low: null, high: null })
  })

  it('reports the rate and the runs stopped before the write apart', () => {
    const results = [result('a'), stopped('b', noSource), result('c', { verdict: failedCheck })]
    const report = renderResearchReport({
      generatedAt: '2026-12-01T10:00:00.000Z',
      fixtures: { createdAt: '2026-11-30T09:00:00.000Z', anchor: '2026-11-18T07:00:00.000Z', size: 60, dbClass: 'local', shortfalls: [] },
      stories: [story('a', 6), story('b', 6), story('c', 6)],
      results,
      skipped: [],
      budgetUsd: 1,
      spentUsd: 0.05,
      thisRunUsd: 0.05,
      creditsRecorded: 0,
      relevanceMin: 5,
    })
    expect(report).toContain('Writing-step fallbacks: 1 of 2 runs that reached the write (50.0%; Wilson 95% 9.5–90.5%).')
    expect(report).toContain('Stopped before the write, not counted above: 1 of 3 runs (`no_other_coverage` 1).')
  })
})

describe('researchFileNames', () => {
  it('tags a --limit run so it never overwrites the full report', () => {
    expect(researchFileNames()).toEqual({ report: 'research-report.md', drafts: 'research-drafts.md' })
    expect(researchFileNames({ limit: 3 })).toEqual({ report: 'research-report-limit-3.md', drafts: 'research-drafts-limit-3.md' })
    expect(researchFileNames({ skip: 30, limit: 30 })).toEqual({ report: 'research-report-skip-30-limit-30.md', drafts: 'research-drafts-skip-30-limit-30.md' })
  })
})

describe('renderers', () => {
  const stories = [story('a', 6), story('b', 6)]
  const results = [result('a'), result('b', { draft: null, sources: [], earlier: [], verdict: { kind: 'fallback', reason: 'no usable source' } })]

  it('renders citations in the drafts as outlet names', () => {
    const md = renderDrafts({ stories, results, siteUrl: 'https://actuallyrelevant.news' })
    expect(md).toContain('Pakistan added 22 GW of rooftop solar in two years. [Dawn; reuters.com]')
    expect(md).toContain('Imports came first. [Actually Relevant (earlier)]')
    expect(md).toContain('no usable source')
  })

  it("lists each check pass's problems in the drafts, the first draft's and each recheck's with the items it rechecked", () => {
    const problem = (label: string, text: string, p: string) => ({ label, text, kind: 'copying' as const, by: 'judge' as const, problem: p })
    const checked = result('a', {
      checks: [
        { problems: [problem('Story paragraph 1', 'First words.', 'renders S0F2 closely')], longestRuns: [], unjudged: [], numberHints: [] },
        { problems: [], longestRuns: [], unjudged: [], numberHints: [], rechecked: ['Story paragraph 1'] },
      ],
    })
    const md = renderDrafts({ stories, results: [checked], siteUrl: 'https://actuallyrelevant.news' })
    expect(md).toContain('**Check passes:**')
    expect(md).toContain('- First draft: Story paragraph 1 ("First words.") renders S0F2 closely')
    expect(md).toContain('- Recheck 1 (Story paragraph 1): passed')
    // A draft that passed its one check lists no passes
    expect(renderDrafts({ stories, results: [result('a')], siteUrl: 'https://actuallyrelevant.news' })).not.toContain('Check passes')
  })

  it('renders the report for researched and skipped stories', () => {
    const md = renderResearchReport({
      generatedAt: '2026-11-12T10:00:00.000Z',
      fixtures: { createdAt: '2026-11-12T09:00:00.000Z', anchor: '2026-11-12T07:00:00.000Z', size: 30, dbClass: 'local', shortfalls: [] },
      stories,
      results,
      skipped: [{ storyId: 'c', reason: 'budget: $0.0010 left, a story may need $0.0200' }],
      budgetUsd: 3,
      spentUsd: 0.05,
      thisRunUsd: 0.004,
      creditsRecorded: 4,
      relevanceMin: 5,
    })
    expect(md).toContain('a published title')
    expect(md).toContain('budget: $0.0010 left')
    expect(md).toContain('## Own words')
    expect(md).not.toContain('## Replay')
  })

  it('says what a replay ran and lists the stories whose steps before the article the replayed caches did not hold', () => {
    const md = renderResearchReport({
      generatedAt: '2026-12-01T10:00:00.000Z',
      fixtures: { createdAt: '2026-11-30T09:00:00.000Z', anchor: '2026-11-18T07:00:00.000Z', size: 60, dbClass: 'local', shortfalls: [] },
      stories,
      results,
      skipped: [],
      skip: 30,
      limit: 30,
      replay: { from: '../DOCS/2026-11-30_large-research', run: 2, misses: [{ storyId: 'b', steps: ['extract', 'extract'] }] },
      budgetUsd: 1,
      spentUsd: 0.05,
      thisRunUsd: 0.05,
      creditsRecorded: 0,
      relevanceMin: 5,
    })
    expect(md).toContain('(--skip 30, --limit 30)')
    expect(md).toContain('## Replay')
    expect(md).toContain('../DOCS/2026-11-30_large-research')
    expect(md).toContain('- b: extract ×2')
    expect(md).toContain('drawn again as run 2')
  })
})
