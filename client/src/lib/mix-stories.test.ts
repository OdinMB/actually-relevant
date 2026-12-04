import { describe, it, expect, beforeEach } from 'vitest'
import { mixHomepageSections, mixHomepageStories, ongoingShowsAt, pickHero } from './mix-stories'
import type { StoryBuckets } from './mix-stories'
import type { PublicStory, EmotionTag } from '@shared/types'

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

let idCounter = 0

function makeStory(overrides: Partial<PublicStory> & { emotionTag: EmotionTag }): PublicStory {
  const id = `story-${++idCounter}`
  return {
    id,
    slug: id,
    sourceUrl: 'https://example.com',
    sourceTitle: 'Source',
    title: `Story ${id}`,
    titleLabel: null,
    dateCrawled: '2024-01-01T00:00:00Z',
    datePublished: '2024-01-01T00:00:00Z',
    status: 'published',
    relevancePre: 7,
    relevance: 8,
    summary: 'summary',
    quote: null,
    quoteAttribution: null,
    marketingBlurb: null,
    relevanceReasons: null,
    relevanceSummary: null,
    antifactors: null,
    issue: { name: 'Test', slug: 'test' },
    feed: { id: 'f1', title: 'Feed', displayTitle: null, issue: { name: 'Test', slug: 'test' } },
    ...overrides,
  } as PublicStory
}

function storiesOfType(emotionTag: EmotionTag, n: number, dateBase = '2024-01-'): PublicStory[] {
  return Array.from({ length: n }, (_, i) =>
    makeStory({
      emotionTag,
      datePublished: `${dateBase}${String(15 - i).padStart(2, '0')}T00:00:00Z`,
    }),
  )
}

function makeBuckets(upCount: number, calmCount: number, negCount: number): StoryBuckets {
  return {
    uplifting: storiesOfType('uplifting', upCount),
    calm: storiesOfType('calm', calmCount),
    negative: Array.from({ length: negCount }, (_, i) =>
      makeStory({
        emotionTag: i % 2 === 0 ? 'frustrating' : 'scary',
        datePublished: `2024-01-${String(15 - i).padStart(2, '0')}T00:00:00Z`,
      }),
    ),
  }
}

beforeEach(() => {
  idCounter = 0
})

// ---------------------------------------------------------------------------
// mixHomepageStories
// ---------------------------------------------------------------------------

describe('mixHomepageStories', () => {
  it('returns only uplifting at 100% (no calm)', () => {
    const buckets = makeBuckets(7, 5, 7)
    const result = mixHomepageStories(buckets, 7, 100)
    expect(result).toHaveLength(7)
    expect(result.every(s => s.emotionTag === 'uplifting')).toBe(true)
  })

  it('at 100% returns fewer than slots if not enough uplifting', () => {
    const buckets = makeBuckets(3, 5, 7)
    const result = mixHomepageStories(buckets, 7, 100)
    // Only 3 uplifting available — no backfill
    expect(result).toHaveLength(3)
    expect(result.every(s => s.emotionTag === 'uplifting')).toBe(true)
  })

  it('returns all negative at 0%', () => {
    const buckets = makeBuckets(7, 5, 7)
    const result = mixHomepageStories(buckets, 7, 0)
    expect(result).toHaveLength(7)
    expect(result.every(s => ['frustrating', 'scary'].includes(s.emotionTag!))).toBe(true)
  })

  it('returns a balanced mix at 50%', () => {
    const buckets = makeBuckets(4, 3, 7)
    const result = mixHomepageStories(buckets, 7, 50)
    expect(result).toHaveLength(7)

    const posCount = result.filter(s => ['uplifting', 'calm'].includes(s.emotionTag!)).length
    const negCount = result.filter(s => ['frustrating', 'scary'].includes(s.emotionTag!)).length
    // round(7 * 0.5) = 4 positive, 3 negative
    expect(posCount).toBe(4)
    expect(negCount).toBe(3)
  })

  it('at 75% combines uplifting+calm as positive', () => {
    const buckets = makeBuckets(3, 4, 7)
    const result = mixHomepageStories(buckets, 7, 75)
    expect(result).toHaveLength(7)

    const posCount = result.filter(s => ['uplifting', 'calm'].includes(s.emotionTag!)).length
    // round(7 * 0.75) = 5 positive (uplifting+calm), 2 negative
    expect(posCount).toBe(5)
  })

  it('returns 25% positive mix', () => {
    const buckets = makeBuckets(4, 3, 7)
    const result = mixHomepageStories(buckets, 7, 25)
    expect(result).toHaveLength(7)

    const posCount = result.filter(s => ['uplifting', 'calm'].includes(s.emotionTag!)).length
    // round(7 * 0.25) = 2 positive, 5 negative
    expect(posCount).toBe(2)
  })

  it('fills from other bucket when one is short (non-100%)', () => {
    const buckets = makeBuckets(1, 1, 7)
    const result = mixHomepageStories(buckets, 7, 75)
    // Wants 5 positive but only 2 available; fills from negative
    expect(result).toHaveLength(7)
  })

  it('handles empty positive buckets', () => {
    const buckets = makeBuckets(0, 0, 7)
    const result = mixHomepageStories(buckets, 7, 50)
    expect(result).toHaveLength(7)
    expect(result.every(s => ['frustrating', 'scary'].includes(s.emotionTag!))).toBe(true)
  })

  it('handles empty negative bucket', () => {
    const buckets = makeBuckets(4, 3, 0)
    const result = mixHomepageStories(buckets, 7, 50)
    expect(result).toHaveLength(7)
    expect(result.every(s => ['uplifting', 'calm'].includes(s.emotionTag!))).toBe(true)
  })

  it('handles all buckets empty', () => {
    const buckets = makeBuckets(0, 0, 0)
    const result = mixHomepageStories(buckets, 7, 50)
    expect(result).toHaveLength(0)
  })

  it('sorts result by date descending', () => {
    const buckets = makeBuckets(3, 2, 3)
    const result = mixHomepageStories(buckets, 6, 50)
    for (let i = 1; i < result.length; i++) {
      const prev = new Date(result[i - 1]!.datePublished!).getTime()
      const curr = new Date(result[i]!.datePublished!).getTime()
      expect(prev).toBeGreaterThanOrEqual(curr)
    }
  })

  it('does not include duplicate stories', () => {
    const buckets = makeBuckets(3, 2, 3)
    const result = mixHomepageStories(buckets, 6, 50)
    const ids = result.map(s => s.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

// ---------------------------------------------------------------------------
// pickHero
// ---------------------------------------------------------------------------

describe('pickHero', () => {
  it('picks most recent uplifting at 100%', () => {
    const storiesByIssue = {
      'issue-a': makeBuckets(3, 3, 3),
      'issue-b': makeBuckets(3, 3, 3),
    }
    const hero = pickHero(storiesByIssue, 100)
    expect(hero).not.toBeNull()
    expect(hero!.emotionTag).toBe('uplifting')
  })

  it('picks most recent negative at 0%', () => {
    const storiesByIssue = {
      'issue-a': makeBuckets(3, 3, 3),
    }
    const hero = pickHero(storiesByIssue, 0)
    expect(hero).not.toBeNull()
    expect(['frustrating', 'scary']).toContain(hero!.emotionTag)
  })

  it('picks from uplifting+calm at 75%', () => {
    const storiesByIssue = {
      'issue-a': makeBuckets(3, 3, 3),
    }
    const hero = pickHero(storiesByIssue, 75)
    expect(hero).not.toBeNull()
    expect(['uplifting', 'calm']).toContain(hero!.emotionTag)
  })

  it('picks from all stories at 50%', () => {
    const storiesByIssue = {
      'issue-a': makeBuckets(3, 3, 3),
    }
    const hero = pickHero(storiesByIssue, 50)
    expect(hero).not.toBeNull()
  })

  it('returns null when no stories match', () => {
    const storiesByIssue = {
      'issue-a': makeBuckets(0, 3, 3),
    }
    const hero = pickHero(storiesByIssue, 100)
    expect(hero).toBeNull()
  })

  it('returns null for empty buckets', () => {
    const hero = pickHero({}, 50)
    expect(hero).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// mixHomepageSections
// ---------------------------------------------------------------------------

describe('mixHomepageSections', () => {
  const issueA = { slug: 'issue-a' }
  const issueB = { slug: 'issue-b' }
  const issueC = { slug: 'issue-c' }

  it("gives each issue its section's mix, in the order of the issues", () => {
    const storiesByIssue = { 'issue-a': makeBuckets(2, 2, 2), 'issue-b': makeBuckets(1, 1, 1) }
    const sections = mixHomepageSections([issueB, issueA], storiesByIssue, 7, 50, null)

    expect(sections.map(s => s.issue)).toEqual([issueB, issueA])
    expect(sections[0]!.stories).toEqual(mixHomepageStories(storiesByIssue['issue-b'], 7, 50))
    expect(sections[1]!.stories).toEqual(mixHomepageStories(storiesByIssue['issue-a'], 7, 50))
  })

  it('leaves out an issue the mix gives no story, and an issue with no buckets', () => {
    const storiesByIssue = { 'issue-a': makeBuckets(0, 3, 3), 'issue-b': makeBuckets(2, 0, 0) }
    const sections = mixHomepageSections([issueA, issueB, issueC], storiesByIssue, 7, 100, null)

    expect(sections.map(s => s.issue)).toEqual([issueB])
  })

  it('takes the hero out of its section, and leaves out a section the hero was all of', () => {
    const storiesByIssue = { 'issue-a': makeBuckets(1, 0, 0), 'issue-b': makeBuckets(2, 0, 0) }
    const hero = storiesByIssue['issue-b'].uplifting[0]!
    const lone = storiesByIssue['issue-a'].uplifting[0]!

    const withHeroA = mixHomepageSections([issueA, issueB], storiesByIssue, 7, 100, lone.id)
    expect(withHeroA.map(s => s.issue)).toEqual([issueB])

    const [sectionB] = mixHomepageSections([issueB], storiesByIssue, 7, 100, hero.id)
    expect(sectionB!.stories.map(s => s.id)).not.toContain(hero.id)
    expect(sectionB!.stories).toHaveLength(1)
    // The pull quote below a section may still quote the hero, as before
    expect(sectionB!.mixed.map(s => s.id)).toContain(hero.id)
  })

  it('returns no section when the mix leaves every issue without a story', () => {
    const storiesByIssue = { 'issue-a': makeBuckets(0, 2, 2), 'issue-b': makeBuckets(0, 0, 1) }
    expect(mixHomepageSections([issueA, issueB], storiesByIssue, 7, 100, null)).toEqual([])
  })
})

describe('ongoingShowsAt', () => {
  // Which latest tones each dial position shows: the tags the position's stories carry, every one at 50
  it.each([
    [0, ['negative']],
    [25, ['calm', 'negative']],
    [50, ['uplifting', 'calm', 'negative', null]],
    [75, ['uplifting', 'calm']],
    [100, ['uplifting']],
  ] as const)('at %i shows %j', (positivity, shown) => {
    const tones = ['uplifting', 'calm', 'negative', null] as const
    expect(tones.filter(tone => ongoingShowsAt(tone, positivity))).toEqual(shown)
  })
})
