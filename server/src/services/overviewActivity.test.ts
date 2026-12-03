import { describe, expect, it } from 'vitest'
import { overviewActivity } from './overviewActivity.js'

const NOW = new Date('2026-12-03T12:00:00Z')
const DAY = 86_400_000
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY)
const entry = (days: number, turningPoint = false) => ({ datePublished: daysAgo(days), turningPoint })

describe('overviewActivity', () => {
  it('keeps the stories of the window oldest first with their turning flags, and counts the ones before it', () => {
    const activity = overviewActivity([entry(2), entry(200), entry(30, true), entry(184), entry(10)], NOW, 183)
    expect(activity.earlier).toBe(2)
    expect(activity.stories).toEqual([
      { datePublished: daysAgo(30), turningPoint: true },
      { datePublished: daysAgo(10), turningPoint: false },
      { datePublished: daysAgo(2), turningPoint: false },
    ])
  })

  it('splits at the window edge: a story exactly `days` old is in it, one a moment older is not', () => {
    const edge = { datePublished: daysAgo(183), turningPoint: false }
    const before = { datePublished: new Date(daysAgo(183).getTime() - 1), turningPoint: true }
    expect(overviewActivity([edge, before], NOW, 183)).toEqual({ earlier: 1, stories: [edge] })
  })

  it('gives an empty window for an overview whose stories are all older', () => {
    expect(overviewActivity([entry(300), entry(400, true)], NOW, 183)).toEqual({ earlier: 2, stories: [] })
  })
})
