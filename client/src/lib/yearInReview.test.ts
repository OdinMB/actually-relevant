import { describe, it, expect } from 'vitest'
import type { PublicStory } from '@shared/types'
import { makeStory } from '../test/stories'
import {
  assembleCuratedReview,
  assembleYearInReview,
  fillGroups,
  rankStories,
  REVIEW_GROUPS,
  reviewYearOf,
  shownStories,
  yearWindow,
  type ReviewGroup,
} from './yearInReview'
import { pickedSlugs, picksOf, type YearPicks } from './yearPicks'
import { isUpstreamProfile } from '../test/upstreamProfile'

const climate = { name: 'Planet & Climate', slug: 'planet-climate', parent: null }
const health = { name: 'Health', slug: 'health', parent: { name: 'Human Development', slug: 'human-development' } }
/** A section none of the test groups is, so its stories show only as the top story or a month's */
const general = { name: 'General News', slug: 'general-news', parent: null }

function story(id: string, relevance: number, day: string, overrides: Partial<PublicStory> = {}): PublicStory {
  return makeStory({ id, slug: id, relevance, datePublished: `2026-${day}T12:00:00Z`, emotionTag: 'calm', issue: climate, ...overrides })
}

/**
 * The month's own story: rated 7, the newest of its month and in no group, so the month takes it and
 * leaves the month's other stories to the groups.
 */
const monthPick = (month: string) => story(`m-${month}`, 7, `${month}-28`, { issue: general })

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
    const months = [monthPick('06'), monthPick('07'), monthPick('08')]
    const needed = fillGroups([top, ...months, ...climatePool, ...healthPool, ...upliftingPool], GROUPS)
    // Climate has six of its own (the top story is uplifting, in climate too, and does not count)
    expect(needed.map(g => g.key)).toEqual(['human-development', 'uplifting'])
  })

  it('places a story without an issue of its own in its feed’s section', () => {
    // f7 is the top story, f6 September's; the six others fill Human Development
    const viaFeed = Array.from({ length: 8 }, (_, i) =>
      story(`f${i}`, 7, `09-0${i + 1}`, { issue: null, feed: { id: 'feed', title: 'Feed', displayTitle: null, issue: health } }),
    )
    expect(fillGroups(viaFeed, GROUPS).map(g => g.key)).toEqual(['planet-climate', 'uplifting'])
  })

  it('counts a month’s story as shown, so a group it leaves short asks for a fill', () => {
    // The only Human Development 7s of the year: one is May's story, so five are left
    const health7s = Array.from({ length: 6 }, (_, i) => story(`h${i}`, 7, `05-0${i + 1}`, { issue: health }))
    expect(fillGroups([story('top', 9, '01-01', { issue: general }), ...health7s], GROUPS).map(g => g.key)).toContain('human-development')
  })
})

describe('REVIEW_GROUPS', () => {
  it('asks a fill for six plus every story that can be shown above it: the top story, twelve months and, for the good news, the areas', () => {
    const areas = REVIEW_GROUPS.filter(g => g.filter.issueSlug)
    expect(areas.every(g => g.fillPageSize === 6 + 1 + 12)).toBe(true)
    expect(REVIEW_GROUPS.find(g => g.key === 'uplifting')?.fillPageSize).toBe(6 + 1 + 12 + 6 * areas.length)
  })
})

describe('the months', () => {
  it('takes each month’s highest-rated story, the most recent on a tie, in calendar order', () => {
    const pool = [
      story('mar-old', 7, '03-02'),
      story('jan-8', 8, '01-03'),
      story('jan-7-newer', 7, '01-30'),
      story('mar-new', 7, '03-29'),
      story('top', 9, '06-01'),
    ]
    const review = assembleYearInReview({ total: 9, pool, fills: {}, groups: GROUPS })
    expect(review.months.map(m => [m.month, m.story.id])).toEqual([
      [0, 'jan-8'],
      [2, 'mar-new'],
    ])
  })

  it('goes by the UTC month', () => {
    const review = assembleYearInReview({
      total: 2,
      pool: [story('top', 9, '06-01'), makeStory({ id: 'edge', relevance: 7, datePublished: '2026-01-31T23:30:00Z' })],
      fills: {},
      groups: GROUPS,
    })
    expect(review.months.map(m => m.month)).toEqual([0])
  })

  it('never takes the top story, nor a 6', () => {
    const fill = [story('june-6', 6, '06-10')]
    const pool = [story('top', 9, '06-01'), story('june-7', 7, '06-02'), story('july-8', 8, '07-02')]
    const review = assembleYearInReview({ total: 3, pool, fills: { 'planet-climate': fill }, groups: GROUPS })
    // The top story's June takes its next story rated 7 or more, never the newer 6 of June's fill
    expect(review.top?.id).toBe('top')
    expect(review.months.map(m => m.story.id)).toEqual(['june-7', 'july-8'])
    expect(ids(review.groups['planet-climate'] ?? [])).toEqual(['june-6'])
  })

  it('leaves out a month whose only story is the top story', () => {
    const review = assembleYearInReview({ total: 2, pool: [story('top', 9, '06-01'), story('may', 7, '05-01')], fills: {}, groups: GROUPS })
    expect(review.months.map(m => m.month)).toEqual([4])
  })
})

describe('shownStories', () => {
  it('lists every story the page shows once, in its order: the top story, the months, the areas, the good news', () => {
    const climate7s = Array.from({ length: 2 }, (_, i) => story(`c${i}`, 7, `03-0${i + 1}`))
    const pool = [
      story('top', 9, '01-01', { issue: general }),
      monthPick('03'),
      ...climate7s,
      story('up', 7, '02-01', { emotionTag: 'uplifting', issue: general }),
    ]
    const review = assembleYearInReview({ total: 9, pool, fills: {}, groups: GROUPS })
    expect(ids(shownStories(review, GROUPS))).toEqual(['top', 'up', 'm-03', 'c1', 'c0'])
  })

  it('lists the good news right after the top story, where the page shows it', () => {
    const review = {
      total: 9,
      top: story('top', 9, '01-01'),
      months: [{ month: 2, story: monthPick('03') }],
      groups: { 'planet-climate': [story('c', 7, '04-01')], 'human-development': [], uplifting: [story('up', 7, '05-01')] },
    }
    expect(ids(shownStories(review, GROUPS))).toEqual(['top', 'up', 'm-03', 'c'])
  })
})

describe('assembleCuratedReview', () => {
  const picks: YearPicks = {
    top: 'top',
    goodNews: ['up-b', 'up-a'],
    months: ['jan', 'mar'],
    areas: { 'planet-climate': ['c2', 'c1', 'c3'], 'human-development': ['h1'] },
  }
  const stories = (...list: PublicStory[]) => new Map<string, PublicStory | null>(list.map(s => [s.id, s]))
  const all = () =>
    stories(
      story('top', 8, '04-17'),
      story('up-a', 6, '02-01', { emotionTag: 'uplifting' }),
      story('up-b', 7, '11-03', { emotionTag: 'uplifting' }),
      story('jan', 7, '01-31', { issue: general }),
      story('mar', 7, '03-13', { issue: general }),
      story('c1', 7, '06-01'),
      story('c2', 6, '07-01'),
      story('c3', 5, '08-01'),
      story('h1', 6, '09-01', { issue: health }),
    )

  it('shows each list in the picks’ order, whatever the ratings or dates, and each month’s pick under its own month', () => {
    const review = assembleCuratedReview({ total: 3191, picks, stories: all(), groups: GROUPS })
    expect(review.total).toBe(3191)
    expect(review.top?.id).toBe('top')
    expect(ids(review.groups.uplifting ?? [])).toEqual(['up-b', 'up-a'])
    expect(review.months.map(m => [m.month, m.story.id])).toEqual([
      [0, 'jan'],
      [2, 'mar'],
    ])
    expect(ids(review.groups['planet-climate'] ?? [])).toEqual(['c2', 'c1', 'c3'])
    expect(ids(review.groups['human-development'] ?? [])).toEqual(['h1'])
  })

  it('skips a pick that is no longer published, keeping the rest in place', () => {
    const found = all()
    found.set('c1', null)
    found.delete('top')
    found.delete('jan')
    const review = assembleCuratedReview({ total: 10, picks, stories: found, groups: GROUPS })
    expect(review.top).toBeNull()
    expect(review.months.map(m => m.story.id)).toEqual(['mar'])
    expect(ids(review.groups['planet-climate'] ?? [])).toEqual(['c2', 'c3'])
  })

  it('shows a story once, where the page first shows it, even when two picks name it or two slugs lead to it', () => {
    const twice: YearPicks = { ...picks, goodNews: ['up-b', 'top'], areas: { 'planet-climate': ['c1', 'mar', 'old-c1'], 'human-development': ['h1'] } }
    const found = all()
    // An old address that now leads to c1, as a merged story's does
    found.set('old-c1', found.get('c1') ?? null)
    const review = assembleCuratedReview({ total: 10, picks: twice, stories: found, groups: GROUPS })
    expect(ids(review.groups.uplifting ?? [])).toEqual(['up-b'])
    expect(ids(review.groups['planet-climate'] ?? [])).toEqual(['c1'])
    const shown = ids(shownStories(review, GROUPS))
    expect(new Set(shown).size).toBe(shown.length)
  })
})

describe('the hand-picked years', () => {
  // This site's picks, in this site's areas: a fork deletes them (lib/yearPicks.ts)
  it.runIf(isUpstreamProfile())('names each 2026 story once, at most six to a list and only the site’s areas', () => {
    const picks = picksOf(2026)
    expect(picks).not.toBeNull()
    if (!picks) return
    const named = [picks.top, ...picks.goodNews, ...picks.months, ...Object.values(picks.areas).flat()]
    expect(pickedSlugs(picks)).toHaveLength(named.length)
    expect(picks.goodNews.length).toBeLessThanOrEqual(6)
    expect(picks.months.length).toBeLessThanOrEqual(12)
    const areaKeys = new Set(REVIEW_GROUPS.filter(g => g.filter.issueSlug).map(g => g.key))
    for (const [area, slugs] of Object.entries(picks.areas)) {
      expect(areaKeys.has(area)).toBe(true)
      expect(slugs.length).toBeLessThanOrEqual(6)
    }
  })

  it('leaves every later year to the rule', () => {
    expect(picksOf(2027)).toBeNull()
    expect(picksOf(2030)).toBeNull()
  })
})

describe('assembleYearInReview', () => {
  it('shows the highest-rated story once, at the top, and never again in a month or a section', () => {
    const top = story('top', 8, '02-01')
    const later = story('later', 8, '01-15')
    const review = assembleYearInReview({ total: 40, pool: [story('seven', 7, '12-01'), top, later, story('feb', 7, '02-10')], fills: {}, groups: GROUPS })
    // Ties on the rating go to the most recent
    expect(review.top?.id).toBe('top')
    // February, the top story's month, takes its next story; every story shown above is skipped below
    expect(review.months.map(m => m.story.id)).toEqual(['later', 'feb', 'seven'])
    expect(review.groups['planet-climate']).toEqual([])
    expect(review.total).toBe(40)
  })

  it('fills a group short of stories rated 7 or more with its most recent 6s, after the 7s', () => {
    const pool = [story('top', 8, '04-01'), monthPick('03'), story('h7', 7, '03-01', { issue: health })]
    const fill = [story('h7', 7, '03-01', { issue: health }), ...Array.from({ length: 6 }, (_, i) => story(`h6-${i}`, 6, `12-1${i}`, { issue: health }))]
    const review = assembleYearInReview({ total: 100, pool, fills: { 'human-development': fill }, groups: GROUPS })
    expect(ids(review.groups['human-development'] ?? [])).toEqual(['h7', 'h6-5', 'h6-4', 'h6-3', 'h6-2', 'h6-1'])
  })

  it('fills in place of a group’s 7 that a month shows', () => {
    const pool = [story('top', 8, '04-01'), story('h7', 7, '03-01', { issue: health })]
    const fill = [story('h7', 7, '03-01', { issue: health }), ...Array.from({ length: 6 }, (_, i) => story(`h6-${i}`, 6, `12-1${i}`, { issue: health }))]
    const review = assembleYearInReview({ total: 100, pool, fills: { 'human-development': fill }, groups: GROUPS })
    expect(review.months.map(m => m.story.id)).toEqual(['h7'])
    expect(ids(review.groups['human-development'] ?? [])).toEqual(['h6-5', 'h6-4', 'h6-3', 'h6-2', 'h6-1', 'h6-0'])
  })

  it('never fills with stories rated below 6, nor takes more than six', () => {
    const pool = Array.from({ length: 9 }, (_, i) => story(`c${i}`, 7, `03-1${i}`))
    const fill = [story('five', 5, '12-20')]
    const review = assembleYearInReview({ total: 9, pool, fills: { 'planet-climate': fill }, groups: GROUPS })
    // c8 is the top story (the most recent of the 7s), c7 March's; the next six follow
    expect(review.top?.id).toBe('c8')
    expect(review.months.map(m => m.story.id)).toEqual(['c7'])
    expect(ids(review.groups['planet-climate'] ?? [])).toEqual(['c6', 'c5', 'c4', 'c3', 'c2', 'c1'])
  })

  it('takes the good news from the stories tagged uplifting, whatever their section, skipping those an area already shows', () => {
    const climateSeven = Array.from({ length: 6 }, (_, i) => story(`c${i}`, 7, `03-0${i + 1}`))
    const pool = [
      story('top', 8, '05-01'),
      monthPick('01'),
      monthPick('03'),
      monthPick('07'),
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
    const pool = [story('top', 9, '01-01'), monthPick('04'), monthPick('05'), ...upliftingClimate, ...healthSix]
    expect(fillGroups(pool, GROUPS).map(g => g.key)).toEqual(['uplifting'])
  })

  it('has no top story and no months when nothing in the year is rated 7 or more', () => {
    const fill = [story('six', 6, '03-01')]
    const review = assembleYearInReview({ total: 3, pool: [], fills: { 'planet-climate': fill }, groups: GROUPS })
    expect(review.top).toBeNull()
    expect(review.months).toEqual([])
    expect(ids(review.groups['planet-climate'] ?? [])).toEqual(['six'])
    expect(review.groups['human-development']).toEqual([])
  })
})
