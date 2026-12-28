import { describe, expect, it } from 'vitest'
import { SITE_LOCALE } from '../siteProfile'
import { DAY_YEAR, LONG_DAY_YEAR, MONTH_YEAR, SHORT_DAY, SHORT_MONTH, SHORT_MONTH_YEAR, siteDate } from './siteDates'

describe('siteDate', () => {
  // The tests that check a date read it from siteDate; on this site each format is the en-US text they pinned before
  it.runIf(SITE_LOCALE === 'en-US')('gives the en-US text the tests pinned on this site', () => {
    expect(siteDate('2026-11-18', SHORT_DAY)).toBe('Nov 18')
    expect(siteDate('2026-11-18', DAY_YEAR)).toBe('Nov 18, 2026')
    expect(siteDate('2026-11-18', LONG_DAY_YEAR)).toBe('November 18, 2026')
    expect(siteDate('2026-11-18', MONTH_YEAR)).toBe('November 2026')
    expect(siteDate('2026-11-18', SHORT_MONTH_YEAR)).toBe('Nov 2026')
    expect(siteDate('2026-09-01', SHORT_MONTH)).toBe('Sep')
  })

  it('reads a day and a time on it as the same UTC day, wherever the tests run', () => {
    expect(siteDate('2026-10-31T23:30:00Z', SHORT_DAY)).toBe(siteDate('2026-10-31', SHORT_DAY))
    expect(siteDate('2026-11-01T00:30:00Z', SHORT_DAY)).not.toBe(siteDate('2026-10-31', SHORT_DAY))
  })
})
