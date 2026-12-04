import { describe, it, expect } from 'vitest'
import { homepageOngoingBlock, issueOngoingBlock } from './ongoing-blocks'
import { makeStory } from '../test/stories'
import { activityAt, daysBefore, homepageDev, listItem, oldHomepageDev, oldListItem } from '../test/overviews'

const NOW = new Date('2026-12-03T12:00:00Z')

/** A development of Planet & Climate with stories these many days back, the newest its last. */
const dev = (slug: string, days: number[], over: Parameters<typeof homepageDev>[1] = {}) =>
  homepageDev(slug, { activity: activityAt(NOW, days), lastEntryAt: daysBefore(NOW, Math.min(...days)), ...over })

const inOverview = (slug: string) => makeStory({ overview: { slug, title: `Development ${slug}`, stories: 4 } })

describe('homepageOngoingBlock', () => {
  const block = (
    ongoing: Parameters<typeof homepageOngoingBlock>[0],
    over: Partial<{ stories: ReturnType<typeof makeStory>[]; positivity: number; hero: string | null }> = {},
  ) => homepageOngoingBlock(ongoing, 'planet-climate', over.stories ?? [], over.positivity ?? 50, over.hero ?? null, NOW)

  it('lists the busiest developments first, by stories in six weeks, ties by the newest last story', () => {
    const ongoing = [dev('quiet-lately', [60, 70, 80, 90]), dev('busy', [1, 3, 5]), dev('busy-older', [4, 6, 8]), dev('one', [2])]
    expect(block(ongoing)?.more.map(d => d.slug)).toEqual(['busy', 'busy-older', 'one', 'quiet-lately'])
    expect(block([dev('a', [9, 20]), dev('b', [8, 30])])?.more.map(d => d.slug)).toEqual(['b', 'a'])
  })

  it('lists up to five, with no card apart, and counts every open development of the section before any filter', () => {
    const ongoing = [
      dev('busiest', [1, 2, 3]),
      ...[10, 30, 20, 50, 40, 60, 70].map(d => dev(`d${d}`, [d])),
      dev('elsewhere', [1], { section: 'human-development' }),
      dev('in-a-story', [1, 2, 3, 4]),
      dev('negative', [1, 2, 3, 4, 5], { latestTone: 'negative' }),
    ]
    const result = block(ongoing, { stories: [inOverview('in-a-story')], positivity: 75 })!
    expect(result.more.map(d => d.slug)).toEqual(['busiest', 'd10', 'd20', 'd30', 'd40'])
    expect(result).not.toHaveProperty('card')
    expect(result.total).toBe(10)
  })

  it('leaves out what a section story or the hero already shows, and the tones the dial leaves out', () => {
    const ongoing = [dev('a', [1, 2]), dev('b', [3]), dev('c', [4], { latestTone: 'uplifting' })]
    expect(block(ongoing, { stories: [inOverview('a')], hero: 'b' })?.more.map(d => d.slug)).toEqual(['c'])
    expect(block(ongoing, { positivity: 100 })?.more.map(d => d.slug)).toEqual(['c'])
  })

  it('gives no block when nothing qualifies', () => {
    expect(block([dev('a', [1])], { stories: [inOverview('a')] })).toBeNull()
    expect(block([dev('a', [1])], { positivity: 0 })).toBeNull()
    expect(block([dev('elsewhere', [1], { section: 'human-development' })])).toBeNull()
    expect(block(undefined)).toBeNull()
  })

  // During a deploy the browser's cached /api/homepage can still be the older shape
  it('leaves out a development an older API served without its activity or latest story', () => {
    const result = block([oldHomepageDev('old-busy'), dev('new', [9]), oldHomepageDev('old-other', { stories: 30 })])
    expect(result?.more.map(d => d.slug)).toEqual(['new'])
    expect(block([oldHomepageDev('only-old')])).toBeNull()
  })
})

describe('issueOngoingBlock', () => {
  const climate = { name: 'Planet & Climate', slug: 'planet-climate' }
  const oceans = { name: 'Oceans', slug: 'oceans' }
  /** An open development of Planet & Climate whose last story was `daysAgo` days back. */
  const item = (slug: string, daysAgo: number, over: Parameters<typeof listItem>[1] = {}) => listItem(slug, { lastEntryAt: daysBefore(NOW, daysAgo), ...over })

  it('shows up to six open developments, newest last story first, and folds the rest with the quiet ones', () => {
    const list = [
      ...[5, 1, 7, 3, 2, 6, 4, 8].map(d => item(`open-${d}`, d)),
      item('quiet-a', 30, { status: 'quiet' }),
      item('faded', 200, { status: 'closed', closedReason: 'faded' }),
    ]
    const block = issueOngoingBlock(list, 'planet-climate', 50)!
    expect(block.open).toBe(true)
    expect(block.visible.map(o => o.slug)).toEqual(['open-1', 'open-2', 'open-3', 'open-4', 'open-5', 'open-6'])
    expect(block.folded.map(o => o.slug)).toEqual(['open-7', 'open-8', 'quiet-a', 'faded'])
    expect(block.quietFolded).toBe(2)
  })

  it('shows the newest quiet one when nothing open is left, the other quiet ones folded', () => {
    const block = issueOngoingBlock(
      [item('older', 40, { status: 'quiet' }), item('newer', 30, { status: 'quiet' }), item('oldest', 90, { status: 'quiet' })],
      'planet-climate',
      50,
    )!
    expect(block.open).toBe(false)
    expect(block.visible.map(o => o.slug)).toEqual(['newer'])
    expect(block.folded.map(o => o.slug)).toEqual(['older', 'oldest'])
    expect(block.quietFolded).toBe(2)
  })

  it("takes the issue's developments by area or by section, and only the tones the dial shows", () => {
    const list = [
      item('sub-area', 1, { area: oceans, section: climate }),
      item('top', 2, { area: climate, section: climate }),
      item('other', 3, { area: { name: 'Health', slug: 'health' }, section: { name: 'Human Development', slug: 'human-development' } }),
      item('alarming', 4, { latestTone: 'negative' }),
    ]
    expect(issueOngoingBlock(list, 'planet-climate', 50)!.visible.map(o => o.slug)).toEqual(['sub-area', 'top', 'alarming'])
    expect(issueOngoingBlock(list, 'oceans', 50)!.visible.map(o => o.slug)).toEqual(['sub-area'])
    expect(issueOngoingBlock(list, 'planet-climate', 75)!.visible.map(o => o.slug)).toEqual(['sub-area', 'top'])
  })

  it('gives no block when the issue has none the dial shows', () => {
    expect(issueOngoingBlock([], 'planet-climate', 50)).toBeNull()
    expect(issueOngoingBlock([item('alarming', 1, { latestTone: 'negative' })], 'planet-climate', 100)).toBeNull()
  })

  // During a deploy the browser's cached /api/overviews can still be the older shape, every issue's, unfiltered
  it('leaves out a development an older API listed without its activity or recent stories', () => {
    const result = issueOngoingBlock([oldListItem('old-open'), item('new', 3), oldListItem('old-quiet', { status: 'quiet' })], 'planet-climate', 50)
    expect(result?.visible.map(o => o.slug)).toEqual(['new'])
    expect(result?.folded).toEqual([])
    expect(issueOngoingBlock([oldListItem('only-old')], 'planet-climate', 50)).toBeNull()
  })
})
