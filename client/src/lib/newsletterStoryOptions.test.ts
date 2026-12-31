import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LONGLIST_FORM,
  DEFAULT_SELECT_FORM,
  longlistFormError,
  longlistOptions,
  longlistText,
  selectFormError,
  selectOptions,
} from './newsletterStoryOptions'

const today = new Date('2026-12-31T15:00:00.000Z')
const limits = { maxPerTopic: 10, maxTotal: 50, maxBriefChars: 1000 }

describe('longlistOptions', () => {
  it('sends nothing for an untouched form, so the server builds the weekly longlist', () => {
    expect(longlistOptions(DEFAULT_LONGLIST_FORM, today)).toEqual({})
  })

  it('turns each period into whole UTC days', () => {
    expect(longlistOptions({ ...DEFAULT_LONGLIST_FORM, period: 'last30' }, today)).toEqual({ crawledAfter: '2026-12-01T00:00:00.000Z' })
    expect(longlistOptions({ ...DEFAULT_LONGLIST_FORM, period: 'thisYear' }, today)).toEqual({ crawledAfter: '2026-01-01T00:00:00.000Z' })
    expect(longlistOptions({ ...DEFAULT_LONGLIST_FORM, period: 'lastYear' }, today)).toEqual({
      crawledAfter: '2025-01-01T00:00:00.000Z',
      crawledBefore: '2025-12-31T23:59:59.999Z',
    })
    expect(longlistOptions({ ...DEFAULT_LONGLIST_FORM, period: 'any', search: 'malaria' }, today)).toEqual({ anyDate: true, search: 'malaria' })
    expect(longlistOptions({ ...DEFAULT_LONGLIST_FORM, period: 'custom', from: '2026-03-01', to: '' }, today)).toEqual({
      crawledAfter: '2026-03-01T00:00:00.000Z',
    })
  })

  it('sends only the filters that are set, the search trimmed', () => {
    const form = { ...DEFAULT_LONGLIST_FORM, issueId: 'issue-1', search: '  malaria ', minRelevance: '7', upliftingOnly: true }
    expect(longlistOptions(form, today)).toEqual({ issueId: 'issue-1', search: 'malaria', minRelevance: 7, upliftingOnly: true })
    expect(longlistOptions({ ...DEFAULT_LONGLIST_FORM, search: '   ' }, today)).toEqual({})
  })

  it('refuses a start date after the end date', () => {
    expect(longlistFormError({ ...DEFAULT_LONGLIST_FORM, period: 'custom', from: '2026-06-01', to: '2026-05-01' })).not.toBeNull()
    expect(longlistFormError({ ...DEFAULT_LONGLIST_FORM, period: 'custom', from: '2026-05-01', to: '2026-05-01' })).toBeNull()
  })
})

describe('longlistText', () => {
  it('names the size, and the matches when the longlist kept only the most relevant', () => {
    expect(longlistText({ storyIds: ['a'], matched: 1 })).toBe('Longlist: 1 story')
    expect(longlistText({ storyIds: ['a', 'b'], matched: 2 })).toBe('Longlist: 2 stories')
    expect(longlistText({ storyIds: ['a', 'b'], matched: 9 })).toBe('Longlist: the 2 most relevant of 9 matching stories')
  })
})

describe('selectOptions', () => {
  it('sends nothing for the weekly mode with no brief', () => {
    expect(selectOptions(DEFAULT_SELECT_FORM)).toEqual({})
    expect(selectOptions({ mode: 'weekly', count: '7', brief: '  ' })).toEqual({})
  })

  it('sends the count for its mode, and the brief trimmed', () => {
    expect(selectOptions({ mode: 'perTopic', count: '3', brief: '' })).toEqual({ perTopic: 3 })
    expect(selectOptions({ mode: 'total', count: '12', brief: ' The year in review ' })).toEqual({ total: 12, brief: 'The year in review' })
    expect(selectOptions({ mode: 'weekly', count: '', brief: 'Climate first' })).toEqual({ brief: 'Climate first' })
  })

  it('refuses a count that is not a whole number within the limits, and an over-long brief', () => {
    expect(selectFormError({ mode: 'total', count: '', brief: '' }, limits)).not.toBeNull()
    expect(selectFormError({ mode: 'total', count: '51', brief: '' }, limits)).not.toBeNull()
    expect(selectFormError({ mode: 'perTopic', count: '11', brief: '' }, limits)).not.toBeNull()
    expect(selectFormError({ mode: 'perTopic', count: '2.5', brief: '' }, limits)).not.toBeNull()
    expect(selectFormError({ mode: 'total', count: '50', brief: '' }, limits)).toBeNull()
    expect(selectFormError({ mode: 'weekly', count: '', brief: 'x'.repeat(1001) }, limits)).not.toBeNull()
  })
})
