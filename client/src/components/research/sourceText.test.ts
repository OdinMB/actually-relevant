import { describe, it, expect } from 'vitest'
import { DAY_YEAR, SHORT_MONTH_YEAR, siteDate } from '../../test/siteDates'
import { initialOf, sourceDate } from './sourceText'

describe('sourceDate', () => {
  it('names the day of an outside source and only the month of our earlier story, on the date as given', () => {
    expect(sourceDate({ date: '2026-11-12', origin: 'source' })).toBe(siteDate('2026-11-12', DAY_YEAR))
    expect(sourceDate({ date: '2026-11-12T23:30:00Z', origin: 'original' })).toBe(siteDate('2026-11-12', DAY_YEAR))
    expect(sourceDate({ date: '2026-03-01', origin: 'earlier' })).toBe(siteDate('2026-03-01', SHORT_MONTH_YEAR))
  })

  it('leaves out a missing or unreadable date', () => {
    expect(sourceDate({ date: null, origin: 'source' })).toBeNull()
    expect(sourceDate({ date: 'last Tuesday', origin: 'source' })).toBeNull()
  })
})

describe('initialOf', () => {
  it("takes the outlet's first letter, capitalized, and a question mark for a blank name", () => {
    expect(initialOf(' cleantechnica.com')).toBe('C')
    expect(initialOf('  ')).toBe('?')
  })
})
