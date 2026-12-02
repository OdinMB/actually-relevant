import { describe, it, expect } from 'vitest'
import { emptyResearch, type ResearchSource } from '../../../services/researchPipeline.js'
import { coverageRate, renderCoverageReport, type CoverageRun } from './coverage.js'

const source = (id: string, outlet: string, url: string, statement = 'The court delayed the hearing.'): ResearchSource => ({
  id,
  origin: id === 'S0' ? 'original' : 'search',
  url,
  title: outlet,
  outlet,
  date: '2026-11-16',
  favicon: null,
  usedRawContent: false,
  kind: 'news-report',
  country: 'Zimbabwe',
  relation: 'same-development',
  facts: [{ id: `${id}F1`, statement, supportingSentence: statement, measures: '', found: true }],
  voices: [],
})

function run(title: string, outcome: CoverageRun['outcome'], over: Partial<CoverageRun['research']> = {}): CoverageRun {
  return {
    story: { id: title, title, slug: title },
    outcome,
    stop: outcome === 'reached' ? null : 'no usable source',
    research: { ...emptyResearch(title, false), ...over },
  }
}

const runs = [
  run('Zimbabwe court delays challenge', 'reached', {
    searches: [
      { query: 'Mnangagwa signs amendment', language: 'en', results: 7, credits: 2, cached: true },
      { query: 'Zimbabwe Constitutional Court delays term challenge', language: 'en', results: 8, credits: 2, cached: false, second: true },
    ],
    sources: [source('S0', 'IPS', 'https://ipsnews.net/a'), source('S1', 'NewsDay', 'https://newsday.co.zw/court')],
    drops: { social: 2, 'off-topic': 1 },
  }),
  run('Oxford data show climate rules spreading', 'no_other_coverage', {
    searches: [
      { query: 'Oxford study climate policies', language: 'en', results: 2, credits: 2, cached: true },
      { query: 'Oxford Net Zero Tracker climate laws', language: 'en', results: 0, credits: 2, cached: false, second: true },
    ],
  }),
  run('Nvidia posts record sales', 'reached', { sources: [source('S0', 'Reuters', 'https://reuters.com/a'), source('S1', 'AP', 'https://apnews.com/b')] }),
]

describe('coverageRate', () => {
  it('counts the stories that reach the write with a usable report besides the article, and the others by outcome', () => {
    const rate = coverageRate(runs)
    expect(rate).toMatchObject({ reached: 2, total: 3, byOutcome: [['no_other_coverage', 1]], second: { made: 2, reached: 1 } })
    expect(rate.low).toBeLessThan(2 / 3)
    expect(rate.high).toBeGreaterThan(2 / 3)
  })
})

describe('renderCoverageReport', () => {
  const report = renderCoverageReport({ generatedAt: '2026-12-02T12:00:00.000Z', from: '../DOCS/x', runs, thisRunUsd: 0.05, liveSearches: 2, liveCredits: 4 })

  it('leads with the step’s rate and what the run cost', () => {
    expect(report).toContain('Reached the write with at least one usable report besides the article: 2 of 3 (66.7%')
    expect(report).toContain('Second searches: made for 2 stories, 1 of them reached the write.')
    expect(report).toContain('$0.0500')
  })

  it('lists each story with its outcome, its second query and the outlets kept, and each second search’s kept facts for a reader to check', () => {
    expect(report).toContain('| 1 | Zimbabwe court delays challenge | reached | Zimbabwe Constitutional Court delays term challenge | IPS, NewsDay |')
    expect(report).toContain('| 2 | Oxford data show climate rules spreading | no_other_coverage | Oxford Net Zero Tracker climate laws | — |')
    expect(report).toContain(
      '- S1 NewsDay · [https://newsday.co.zw/court](https://newsday.co.zw/court) · same-development · news-report: The court delayed the hearing.',
    )
    expect(report).toMatch(/\| social \| 2 \|/)
  })
})
