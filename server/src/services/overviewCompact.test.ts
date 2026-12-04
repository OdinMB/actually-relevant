import { describe, expect, it } from 'vitest'
import { compactTimeline, type TimelineEntry } from './overviewCompact.js'

let day = 0
const entry = (slug: string, role: TimelineEntry['role'] = 'routine', roleKind: string | null = null): TimelineEntry => ({
  slug,
  title: `Headline ${slug}`,
  titleLabel: 'Label',
  datePublished: new Date(Date.UTC(2026, 4, 1 + day++)),
  role,
  roleKind: role === 'turning_point' ? (roleKind ?? 'setback') : null,
})

const slugs = (rows: { slug: string }[]) => rows.map(r => r.slug)

describe('compactTimeline', () => {
  const before = () => [
    entry('a', 'turning_point', 'decision'),
    entry('b', 'turning_point'),
    entry('c'),
    entry('d', 'turning_point'),
    entry('e'),
    entry('f', 'turning_point', 'spread'),
    entry('g'),
    entry('this'),
  ]

  it('shows where it began, the two latest turning points before this story, and this story, on the newest story', () => {
    day = 0
    // Given newest first, as the overview page serves them
    const t = compactTimeline([...before()].reverse(), 'this')!
    expect(slugs(t.rows)).toEqual(['a', 'd', 'f', 'this'])
    expect(t.rows.map(r => [r.began, r.current])).toEqual([
      [true, false],
      [false, false],
      [false, false],
      [false, true],
    ])
    expect(t.hidden).toBe(4)
    expect(t.later).toBe(0)
    expect(t.after).toEqual([])
  })

  it('with one newer story: one turn before this story, and the latest story after it', () => {
    day = 0
    const t = compactTimeline([...before(), entry('later-1')].reverse(), 'this')!
    expect(slugs(t.rows)).toEqual(['a', 'f', 'this'])
    expect(t.hidden).toBe(5)
    expect(t.later).toBe(1)
    expect(t.after.map(r => [r.slug, r.skipped, r.began, r.current])).toEqual([['later-1', 0, false, false]])
  })

  it('with several newer stories: the next turning point after this story and the latest, the stories between counted', () => {
    day = 0
    const entries = [...before(), entry('n1'), entry('n2', 'turning_point', 'response'), entry('n3'), entry('n4'), entry('latest')]
    const t = compactTimeline(entries.reverse(), 'this')!
    expect(slugs(t.rows)).toEqual(['a', 'f', 'this'])
    expect(t.after.map(r => [r.slug, r.skipped])).toEqual([
      ['n2', 1],
      ['latest', 2],
    ])
    expect(t.later).toBe(5)
  })

  it('takes the next story after this one when no turning point comes before the latest', () => {
    day = 0
    const t = compactTimeline([entry('a'), entry('this'), entry('n1'), entry('n2'), entry('latest', 'turning_point')], 'this')!
    expect(t.after.map(r => [r.slug, r.skipped])).toEqual([
      ['n1', 0],
      ['latest', 1],
    ])
  })

  it('fills with the latest other stories when fewer than two turning points came before', () => {
    day = 0
    const t = compactTimeline([entry('a'), entry('b'), entry('c', 'turning_point'), entry('d'), entry('this')].reverse(), 'this')!
    expect(slugs(t.rows)).toEqual(['a', 'c', 'd', 'this'])
    expect(t.hidden).toBe(1)
  })

  it('shows every story when there are few', () => {
    day = 0
    const t = compactTimeline([entry('a'), entry('this')], 'this')!
    expect(slugs(t.rows)).toEqual(['a', 'this'])
    expect(t.hidden).toBe(0)
    expect(t.later).toBe(0)
  })

  it('marks a story that began the development as both, with the later stories counted', () => {
    day = 0
    const t = compactTimeline([entry('this'), entry('b'), entry('c')], 'this')!
    expect(t.rows).toHaveLength(1)
    expect(t.rows[0]).toMatchObject({ slug: 'this', began: true, current: true })
    expect(t.later).toBe(2)
    expect(t.after.map(r => [r.slug, r.skipped])).toEqual([
      ['b', 0],
      ['c', 0],
    ])
  })

  it("keeps only a row's own fields, not the page entry's summary and Updates", () => {
    day = 0
    const t = compactTimeline([{ ...entry('this'), summary: 'Long summary', updates: [] } as TimelineEntry], 'this')!
    expect(Object.keys(t.rows[0]!).sort()).toEqual(['began', 'current', 'datePublished', 'role', 'roleKind', 'slug', 'title', 'titleLabel'])
  })

  it('is null for a story not on the timeline', () => {
    expect(compactTimeline([entry('a')], 'missing')).toBeNull()
  })
})
