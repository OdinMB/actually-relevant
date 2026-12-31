import { describe, expect, it } from 'vitest'
import { StoryStatus } from '@prisma/client'
import { config } from '../config.js'
import { hasLonglistOptions, longlistWhere } from './newsletterLonglist.js'

const now = new Date('2026-12-31T12:00:00.000Z')
const DAY_MS = 24 * 60 * 60 * 1000

describe('longlistWhere', () => {
  it('without options is the weekly window: published stories crawled in the last storyAssignmentDays', () => {
    expect(longlistWhere({}, now)).toEqual({
      status: StoryStatus.published,
      dateCrawled: { gte: new Date(now.getTime() - config.content.storyAssignmentDays * DAY_MS) },
    })
  })

  it('keeps the weekly window under a filter that sets no date', () => {
    const where = longlistWhere({ minRelevance: 7, upliftingOnly: true }, now)
    expect(where.dateCrawled).toEqual({ gte: new Date(now.getTime() - config.content.storyAssignmentDays * DAY_MS) })
    expect(where.relevance).toEqual({ gte: 7 })
    expect(where.emotionTag).toBe('uplifting')
  })

  it('takes the dates in place of the window, open on the side without one', () => {
    expect(longlistWhere({ crawledAfter: '2026-01-01T00:00:00.000Z', crawledBefore: '2026-12-31T23:59:59.999Z' }, now).dateCrawled).toEqual({
      gte: new Date('2026-01-01T00:00:00.000Z'),
      lte: new Date('2026-12-31T23:59:59.999Z'),
    })
    expect(longlistWhere({ crawledBefore: '2026-06-30T23:59:59.999Z' }, now).dateCrawled).toEqual({ lte: new Date('2026-06-30T23:59:59.999Z') })
  })

  it('sets no date limit at all for any date, so a search alone reaches every published story', () => {
    const where = longlistWhere({ anyDate: true, search: 'malaria' }, now)
    expect(where.dateCrawled).toBeUndefined()
    expect(where.status).toBe(StoryStatus.published)
  })

  it('narrows to a topic, its subtopics included, and a text search', () => {
    const where = longlistWhere({ issueId: 'issue-1', search: 'malaria' }, now)
    expect(JSON.stringify(where.AND)).toContain('issue-1')
    expect(JSON.stringify(where.AND)).toContain('malaria')
  })
})

describe('hasLonglistOptions', () => {
  it('counts only options that are set', () => {
    expect(hasLonglistOptions({})).toBe(false)
    expect(hasLonglistOptions({ upliftingOnly: false, search: '' })).toBe(false)
    expect(hasLonglistOptions({ minRelevance: 6 })).toBe(true)
  })
})
