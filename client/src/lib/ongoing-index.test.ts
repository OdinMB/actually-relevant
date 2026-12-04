import { describe, it, expect } from 'vitest'
import { arrangeOngoing, newInWeeks } from './ongoing-index'
import { activityAt, daysBefore, listItem, oldListItem } from '../test/overviews'

const NOW = new Date('2026-12-03T12:00:00Z')
const climate = { name: 'Planet & Climate', slug: 'planet-climate' }
const threats = { name: 'Existential Threats', slug: 'existential-threats' }
const ai = { name: 'Artificial Intelligence', slug: 'artificial-intelligence' }

/** An open development with stories these many days back, the newest its last. */
const dev = (slug: string, days: number[], over: Parameters<typeof listItem>[1] = {}) =>
  listItem(slug, { activity: activityAt(NOW, days), lastEntryAt: daysBefore(NOW, Math.min(...days)), stories: days.length, ...over })

describe('newInWeeks', () => {
  it('counts the stories of the last six weeks', () => {
    expect(newInWeeks(activityAt(NOW, [1, 41, 43, 100]), NOW)).toBe(2)
  })
})

describe('arrangeOngoing', () => {
  it('leads with up to three open developments that had a story in six weeks, by that count, ties by all their stories', () => {
    const list = [
      dev('two-new', [1, 2, 60]),
      dev('three-new', [1, 2, 3]),
      dev('two-new-more', [1, 2, 60, 70, 80]),
      dev('one-new', [5]),
      dev('none-new', [60, 70, 80, 90]),
      dev('quiet', [1, 2, 3, 4], { status: 'quiet' }),
    ]
    expect(arrangeOngoing(list, NOW).leaders.map(o => o.slug)).toEqual(['three-new', 'two-new-more', 'two-new'])
    // Fewer than three is fine, none is fine
    expect(arrangeOngoing([dev('one-new', [5]), dev('none-new', [60])], NOW).leaders.map(o => o.slug)).toEqual(['one-new'])
    expect(arrangeOngoing([dev('none-new', [60])], NOW).leaders).toEqual([])
  })

  it('groups the other open ones by area, the busiest area first, each most recently active first, those without an area under "Other"', () => {
    const list = [
      dev('lead', [1, 2, 3, 4, 5]),
      dev('c-old', [50], { area: climate, section: climate }),
      dev('c-new', [45], { area: climate, section: climate }),
      dev('ai-busy', [10, 12, 14], { area: ai, section: threats }),
      dev('lone', [70], { area: null, section: null }),
      dev('t-a', [80], { area: threats, section: threats }),
      dev('t-b', [90], { area: threats, section: threats }),
    ]
    const { leaders, groups } = arrangeOngoing(list, NOW)
    expect(leaders.map(o => o.slug)).toEqual(['lead', 'ai-busy'])
    // No group has a story in six weeks left: the bigger first, then the order they came in
    expect(groups.map(g => [g.area?.slug ?? null, g.overviews.map(o => o.slug)])).toEqual([
      ['planet-climate', ['c-new', 'c-old']],
      ['existential-threats', ['t-a', 't-b']],
      [null, ['lone']],
    ])
  })

  it('puts the area with more stories in six weeks first, and keeps a sub-area with its section', () => {
    const list = [
      dev('lead-1', [1, 2, 3, 4, 5, 6]),
      dev('lead-2', [1, 2, 3, 4, 5]),
      dev('lead-3', [1, 2, 3, 4]),
      dev('c', [20], { area: climate, section: climate }),
      dev('c2', [80], { area: climate, section: climate }),
      dev('ai-1', [10, 11], { area: ai, section: threats }),
    ]
    const { groups } = arrangeOngoing(list, NOW)
    expect(groups.map(g => [g.area?.slug, g.section?.slug, g.overviews.length])).toEqual([
      ['artificial-intelligence', 'existential-threats', 1],
      ['planet-climate', 'planet-climate', 2],
    ])
  })

  it('lists everything not open as gone quiet, the newest last story first', () => {
    const list = [
      dev('open', [60]),
      dev('quiet', [30], { status: 'quiet' }),
      dev('faded', [130], { status: 'closed', closedReason: 'faded' }),
      dev('ended', [20], { status: 'closed', closedReason: 'editor' }),
    ]
    const { quiet, groups } = arrangeOngoing(list, NOW)
    expect(quiet.map(o => o.slug)).toEqual(['ended', 'quiet', 'faded'])
    expect(groups.flatMap(g => g.overviews.map(o => o.slug))).toEqual(['open'])
  })

  // During a deploy the browser's cached /api/overviews can still be the older shape
  it('arranges developments an older API listed as having no activity and no recent stories', () => {
    const list = [oldListItem('old-open'), dev('busy', [1, 2]), oldListItem('old-quiet', { status: 'quiet' }), oldListItem('old-ai', { area: ai })]
    const { leaders, groups, quiet } = arrangeOngoing(list, NOW)
    expect(leaders.map(o => o.slug)).toEqual(['busy'])
    expect(groups.map(g => [g.area?.slug, g.overviews.map(o => o.slug)])).toEqual([
      ['planet-climate', ['old-open']],
      ['artificial-intelligence', ['old-ai']],
    ])
    expect(quiet.map(o => o.slug)).toEqual(['old-quiet'])
    for (const o of [...groups.flatMap(g => g.overviews), ...quiet]) {
      expect(o.activity).toEqual({ earlier: 0, stories: [] })
      expect(o.recent).toEqual([])
      expect(o.latestSummary).toBeNull()
    }
  })
})
