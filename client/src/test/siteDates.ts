/**
 * A date as readers get it, for the tests that check a formatted date (.context/site-profile.md, "A fork's
 * own test suite"). The expectation is formatted in the profile's locale, by UTC as the components format
 * reader-facing days, so under this site's "en" it is the en-US text it always was ("Nov 18, 2026";
 * `siteDates.test.ts` pins each format) and under a fork's language that language's. Each test names the
 * format its component uses, so a component that changes its format still fails the test.
 */
import { SITE_LOCALE } from '../siteProfile'

/** "Nov 18" */
export const SHORT_DAY = { month: 'short', day: 'numeric' } as const satisfies Intl.DateTimeFormatOptions
/** "Nov 18, 2026" */
export const DAY_YEAR = { month: 'short', day: 'numeric', year: 'numeric' } as const satisfies Intl.DateTimeFormatOptions
/** "November 18, 2026" */
export const LONG_DAY_YEAR = { month: 'long', day: 'numeric', year: 'numeric' } as const satisfies Intl.DateTimeFormatOptions
/** "November 2026" */
export const MONTH_YEAR = { month: 'long', year: 'numeric' } as const satisfies Intl.DateTimeFormatOptions
/** "Nov 2026" */
export const SHORT_MONTH_YEAR = { month: 'short', year: 'numeric' } as const satisfies Intl.DateTimeFormatOptions
/** "Nov" */
export const SHORT_MONTH = { month: 'short' } as const satisfies Intl.DateTimeFormatOptions

/**
 * A pattern for any month's short name, for a test whose month depends on today: three letters in en-US
 * ("Sep"), any word without spaces or digits elsewhere ("sept", "févr.").
 */
export const SITE_MONTH_WORD = SITE_LOCALE === 'en-US' ? '\\w{3}' : '[^\\s\\d●]+'

/** `iso` (a day, "2026-11-18", or a time) in the site's locale and the given format, by UTC. */
export function siteDate(iso: string, format: Intl.DateTimeFormatOptions): string {
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00Z` : iso)
  return date.toLocaleDateString(SITE_LOCALE, { ...format, timeZone: 'UTC' })
}
