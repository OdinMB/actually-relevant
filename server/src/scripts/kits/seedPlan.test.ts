import { describe, expect, it } from 'vitest'
import type { Kit, KitIssue } from './kit.js'
import { planKitSeed, seedRefusal, type SeedSnapshot } from './seedPlan.js'

const issue = (slug: string, parentSlug: string | null = null): KitIssue => ({
  slug,
  name: `Name ${slug}`,
  description: '',
  promptFactors: '',
  promptAntifactors: '',
  promptRatings: '',
  intro: '',
  evaluationIntro: '',
  evaluationCriteria: '[]',
  makeADifference: '[]',
  parentSlug,
})

const kit: Kit = {
  name: 'Test',
  description: 'A test kit',
  issues: [issue('a'), issue('b'), issue('a-one', 'a')],
  feeds: [
    { title: 'Known', rssUrl: 'https://example.org/known', issue: 'a', reason: 'r' },
    { title: 'New', rssUrl: 'https://example.org/new', issue: 'a-one', reason: 'r' },
  ],
}

const empty: SeedSnapshot = { issueSlugs: [], feedUrls: [], jobNames: [], storyCount: 0 }

describe('planKitSeed', () => {
  it('creates what the database lacks, updates the issues it has and keeps the feeds it has', () => {
    const plan = planKitSeed(kit, { ...empty, issueSlugs: ['b', 'other'], feedUrls: ['https://example.org/known'], jobNames: ['crawl_feeds'] }, [
      'crawl_feeds',
      'assess_stories',
    ])

    expect(plan.issues.map(i => [i.slug, i.action])).toEqual([
      ['a', 'create'],
      ['b', 'update'],
      ['a-one', 'create'],
    ])
    expect(plan.feeds.map(f => [f.title, f.action])).toEqual([
      ['Known', 'keep'],
      ['New', 'create'],
    ])
    expect(plan.jobsToCreate).toEqual(['assess_stories'])
  })
})

describe('seedRefusal', () => {
  it('refuses a database that already has stories, unless forced', () => {
    expect(seedRefusal({ ...empty, storyCount: 12 }, { force: false })).toMatch(/12 stories/)
    expect(seedRefusal({ ...empty, storyCount: 12 }, { force: true })).toBeNull()
  })

  it('lets an empty database or one with only issues and feeds be seeded', () => {
    expect(seedRefusal({ ...empty, issueSlugs: ['a'], feedUrls: ['https://example.org/known'] }, { force: false })).toBeNull()
  })
})
