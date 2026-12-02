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
  it('shows where it began, the two latest turning points before this story, and this story', () => {
    day = 0
    const entries = [
      entry('a', 'turning_point', 'decision'),
      entry('b', 'turning_point'),
      entry('c'),
      entry('d', 'turning_point'),
      entry('e'),
      entry('f', 'turning_point', 'spread'),
      entry('g'),
      entry('this'),
      entry('later-1'),
    ]
    // Given newest first, as the overview page serves them
    const t = compactTimeline([...entries].reverse(), 'this')!
    expect(slugs(t.rows)).toEqual(['a', 'd', 'f', 'this'])
    expect(t.rows.map(r => [r.began, r.current])).toEqual([
      [true, false],
      [false, false],
      [false, false],
      [false, true],
    ])
    expect(t.hidden).toBe(4)
    expect(t.later).toBe(1)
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
