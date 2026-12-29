import { describe, it, expect } from 'vitest'
import { buildIssueExport, buildReviewIssuesPrompt, issueExportFileName, type ExportableIssue } from './issueExport'

function makeIssue(overrides: Partial<ExportableIssue>): ExportableIssue {
  return {
    id: 'i-x',
    name: 'X',
    slug: 'x',
    parentId: null,
    description: '',
    promptFactors: '',
    promptAntifactors: '',
    promptRatings: '',
    minPreRating: null,
    intro: '',
    evaluationIntro: '',
    evaluationCriteria: [],
    makeADifference: [],
    publishedStoryCount: 0,
    sourceNames: [],
    ...overrides,
  }
}

const planet = makeIssue({
  id: 'i-planet',
  name: 'Planet & Climate',
  slug: 'planet-climate',
  description: 'Climate, ecosystems and pollution.',
  promptFactors: 'Binding regulation',
  promptAntifactors: 'Pledges without follow-up',
  promptRatings: '9-10: global shifts',
  minPreRating: 4,
  intro: 'Our planet.',
  evaluationIntro: 'We rate stories on:',
  evaluationCriteria: ['Scale'],
  makeADifference: [{ label: 'Org', url: 'https://example.org' }],
  publishedStoryCount: 120,
  sourceNames: ['Carbon Brief', 'Grist'],
})
const pandemics = makeIssue({ id: 'i-pandemics', name: 'Pandemics', slug: 'pandemics', parentId: 'i-health' })
const health = makeIssue({ id: 'i-health', name: 'Health', slug: 'health', publishedStoryCount: undefined })
const now = new Date(2026, 11, 29, 21, 0)

describe('buildIssueExport', () => {
  it('lists top-level issues by name, each followed by its sub-issues, which name their parent', () => {
    const data = buildIssueExport([planet, pandemics, health], now)
    expect(data.issues.map(issue => [issue.slug, issue.parent])).toEqual([
      ['health', null],
      ['pandemics', 'health'],
      ['planet-climate', null],
    ])
    expect(data.exportedAt).toBe(now.toISOString())
  })

  it('carries every field under its edit-form name, the sources and the published count', () => {
    const [exported] = buildIssueExport([planet], now).issues
    expect(exported).toEqual({
      slug: 'planet-climate',
      name: 'Planet & Climate',
      parent: null,
      publishedStoryCount: 120,
      sources: ['Carbon Brief', 'Grist'],
      fields: {
        description: 'Climate, ecosystems and pollution.',
        relevanceFactors: 'Binding regulation',
        antifactors: 'Pledges without follow-up',
        ratingGuidelines: '9-10: global shifts',
        minPreRating: 4,
        introduction: 'Our planet.',
        evaluationIntroduction: 'We rate stories on:',
        evaluationCriteria: ['Scale'],
        makeADifference: [{ label: 'Org', url: 'https://example.org' }],
      },
    })
  })

  it('reports a missing published count as null', () => {
    expect(buildIssueExport([health], now).issues[0]?.publishedStoryCount).toBeNull()
  })
})

describe('issueExportFileName', () => {
  it('dates the file in local time', () => {
    expect(issueExportFileName(new Date(2026, 0, 5, 23, 30))).toBe('issues-2026-01-05.json')
  })
})

describe('buildReviewIssuesPrompt', () => {
  it('ends with the export, so the agent reads the same data as the JSON', () => {
    const prompt = buildReviewIssuesPrompt([planet, pandemics, health], now)
    const json = prompt.slice(prompt.indexOf('EXPORT\n') + 'EXPORT\n'.length)
    expect(JSON.parse(json)).toEqual(buildIssueExport([planet, pandemics, health], now))
  })

  it('asks for whole field texts under the edit form labels', () => {
    const prompt = buildReviewIssuesPrompt([planet], now)
    expect(prompt).toContain('whole new text of the field')
    for (const label of ['Description', 'Min Pre-Rating', 'Relevance Factors', 'Rating Guidelines', 'Make a Difference Links']) {
      expect(prompt).toContain(label)
    }
  })
})
