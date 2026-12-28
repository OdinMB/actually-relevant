import { describe, it, expect } from 'vitest'
import type { PublicStory } from '@shared/types'
import { makeStory } from '../test/stories'
import { assembleYearInReview, fillGroups, rankStories, reviewYearOf, yearWindow, type ReviewGroup } from './yearInReview'

const climate = { name: 'Planet & Climate', slug: 'planet-climate', parent: null }
const health = { name: 'Health', slug: 'health', parent: { name: 'Human Development', slug: 'human-development' } }

function story(id: string, relevance: number, day: string, overrides: Partial<PublicStory> = {}): PublicStory {
  return makeStory({ id, slug: id, relevance, datePublished: `2026-${day}T12:00:00Z`, emotionTag: 'calm', issue: climate, ...overrides })
}

const GROUPS: ReviewGroup[] = [
  { key: 'planet-climate', filter: { issueSlug: 'planet-climate' }, fillPageSize: 7 },
  { key: 'human-development', filter: { issueSlug: 'human-development' }, fillPageSize: 7 },
  { key: 'uplifting', filter: { emotionTags: 'uplifting' }, fillPageSize: 19 },
]

const ids = (stories: PublicStory[]) => stories.map(s => s.id)

describe('reviewYearOf', () => {
  const now = new Date('2026-12-28T10:00:00Z')

  it('takes 2026 while it runs, and later a year only once it is over', () => {
    expect(reviewYearOf('2026', now)).toBe(2026)
    expect(reviewYearOf('2026', new Date('2027-06-01T00:00:00Z'))).toBe(2026)
    expect(reviewYearOf('2027', new Date('2027-12-31T23:59:59Z'))).toBeNull()
    expect(reviewYearOf('2027', new Date('2028-01-01T00:00:00Z'))).toBe(2027)
  })

  it('refuses a year before the first review, a year still to come and anything not a plain year', () => {
    for (const value of ['2025', '2027', '02026', '2026.0', '2026abc', ' 2026', '', undefined]) {
      expect(reviewYearOf(value, now)).toBeNull()
    }
  })

  it('goes by UTC, not the local clock', () => {
    expect(reviewYearOf('2027', new Date('2027-12-31T23:59:59Z'))).toBeNull()
    expect(reviewYearOf('2027', new Date('2028-01-01T00:00:00Z'))).toBe(2027)
  })
})

describe('yearWindow', () => {
  it('runs from 1 January UTC to 1 January of the next year, the end exclusive', () => {
    expect(yearWindow(2026)).toEqual({ publishedSince: '2026-01-01T00:00:00.000Z', publishedBefore: '2027-01-01T00:00:00.000Z' })
  })
})

describe('rankStories', () => {
  it('puts the highest rated first, then the most recent', () => {
    const ranked = rankStories([story('old-7', 7, '03-01'), story('new-6', 6, '12-01'), story('new-7', 7, '11-01'), story('eight', 8, '02-01')])
    expect(ids(ranked)).toEqual(['eight', 'new-7', 'old-7', 'new-6'])
  })
})

describe('fillGroups', () => {
  it('asks for a fill for each group with fewer than six stories rated 7 or more, not counting the top story', () => {
    const top = story('top', 8, '05-01', { emotionTag: 'uplifting' })
    const climatePool = Array.from({ length: 6 }, (_, i) => story(`c${i}`, 7, `06-0${i + 1}`))
    const healthPool = Array.from({ length: 5 }, (_, i) => story(`h${i}`, 7, `07-0${i + 1}`, { issue: health }))
    const upliftingPool = Array.from({ length: 5 }, (_, i) => story(`u${i}`, 7, `08-0${i + 1}`, { emotionTag: 'uplifting' }))
    const needed = fillGroups([top, ...climatePool, ...healthPool, ...upliftingPool], GROUPS)
    // Climate has six of its own (the top story is uplifting, in climate too, and does not count)
    expect(needed.map(g => g.key)).toEqual(['human-development', 'uplifting'])
  })

  it('places a story without an issue of its own in its feed’s section', () => {
    const viaFeed = Array.from({ length: 7 }, (_, i) =>
      story(`f${i}`, 7, `09-0${i + 1}`, { issue: null, feed: { id: 'feed', title: 'Feed', displayTitle: null, issue: health } }),
    )
    expect(fillGroups(viaFeed, GROUPS).map(g => g.key)).toEqual(['planet-climate', 'uplifting'])
  })
})

describe('assembleYearInReview', () => {
  it('shows the highest-rated story once, at the top, and never again in a section', () => {
    const top = story('top', 8, '02-01')
    const later = story('later', 8, '01-15')
    const review = assembleYearInReview({ total: 40, pool: [story('seven', 7, '12-01'), top, later], fills: {}, groups: GROUPS })
    // Ties on the rating go to the most recent
    expect(review.top?.id).toBe('top')
    expect(ids(review.groups['planet-climate'] ?? [])).toEqual(['later', 'seven'])
    expect(review.total).toBe(40)
  })

  it('fills a group short of stories rated 7 or more with its most recent 6s, after the 7s', () => {
    const pool = [story('top', 8, '04-01'), story('h7', 7, '03-01', { issue: health })]
    const fill = [story('h7', 7, '03-01', { issue: health }), ...Array.from({ length: 6 }, (_, i) => story(`h6-${i}`, 6, `12-1${i}`, { issue: health }))]
    const review = assembleYearInReview({ total: 100, pool, fills: { 'human-development': fill }, groups: GROUPS })
    expect(ids(review.groups['human-development'] ?? [])).toEqual(['h7', 'h6-5', 'h6-4', 'h6-3', 'h6-2', 'h6-1'])
  })

  it('never fills with stories rated below 6, nor takes more than six', () => {
    const pool = Array.from({ length: 8 }, (_, i) => story(`c${i}`, 7, `0${i + 1}-10`))
    const fill = [story('five', 5, '12-20')]
    const review = assembleYearInReview({ total: 9, pool, fills: { 'planet-climate': fill }, groups: GROUPS })
    // c7 is the top story (the most recent of the 7s); the next six follow
    expect(review.top?.id).toBe('c7')
    expect(ids(review.groups['planet-climate'] ?? [])).toEqual(['c6', 'c5', 'c4', 'c3', 'c2', 'c1'])
  })

  it('takes the good news from the stories tagged uplifting, whatever their section, skipping those an area already shows', () => {
    const climateSeven = Array.from({ length: 6 }, (_, i) => story(`c${i}`, 7, `03-0${i + 1}`))
    const pool = [
      story('top', 8, '05-01'),
      ...climateSeven,
      // Older than climate's six 7s, so not shown there
      story('up-climate', 7, '01-01', { emotionTag: 'uplifting' }),
      // Shown in Human Development, so not again in the good news
      story('up-health', 7, '07-01', { emotionTag: 'uplifting', issue: health }),
    ]
    const fill = [story('up-6', 6, '09-01', { emotionTag: 'uplifting' }), story('up-health', 7, '07-01', { emotionTag: 'uplifting', issue: health })]
    const review = assembleYearInReview({ total: 12, pool, fills: { uplifting: fill }, groups: GROUPS })
    expect(ids(review.groups['human-development'] ?? [])).toEqual(['up-health'])
    expect(ids(review.groups.uplifting ?? [])).toEqual(['up-climate', 'up-6'])
  })

  it('asks for a good-news fill when the areas already show its stories rated 7 or more', () => {
    const upliftingClimate = Array.from({ length: 6 }, (_, i) => story(`u${i}`, 7, `04-0${i + 1}`, { emotionTag: 'uplifting' }))
    const healthSix = Array.from({ length: 6 }, (_, i) => story(`h${i}`, 7, `05-0${i + 1}`, { issue: health }))
    expect(fillGroups([story('top', 9, '01-01'), ...upliftingClimate, ...healthSix], GROUPS).map(g => g.key)).toEqual(['uplifting'])
  })

  it('has no top story when nothing in the year is rated 7 or more', () => {
    const fill = [story('six', 6, '03-01')]
    const review = assembleYearInReview({ total: 3, pool: [], fills: { 'planet-climate': fill }, groups: GROUPS })
    expect(review.top).toBeNull()
    expect(ids(review.groups['planet-climate'] ?? [])).toEqual(['six'])
    expect(review.groups['human-development']).toEqual([])
  })
})
