import { SEO } from '../../lib/seo'
import { SITE_LOCALE } from '../../siteProfile'

/*
 * The glossary's own words and addresses (`.context/glossary.md`, "Public"). The AI label is in
 * `aiDisclosureCopy.ts` (`glossaryLabel`), not here.
 */

const MONTH_YEAR = new Intl.DateTimeFormat(SITE_LOCALE, { month: 'short', year: 'numeric', timeZone: 'UTC' })

/** "Checked Dec 2026": when the entry was written and checked against its sources. */
export function checkedLine(checkedAt: string): string {
  return `Checked ${MONTH_YEAR.format(new Date(checkedAt))}`
}

/** "Explains 3 stories". */
export function storiesLine(stories: number): string {
  return `Explains ${stories.toLocaleString('en-US')} ${stories === 1 ? 'story' : 'stories'}`
}

export const glossaryPath = (slug: string) => `/glossary/${encodeURIComponent(slug)}`
export const glossaryUrl = (slug: string) => `${SEO.siteUrl}${glossaryPath(slug)}`

/**
 * The entry page's title and description, as its Helmet sets them; the backend writes the same for
 * crawlers (`glossaryPreview`, server/src/services/pagePreviews.ts), the AI label after the first
 * sentence, cut so the 160-character description keeps it.
 */
export function glossaryHead(entry: { headword: string; sentences: { text: string }[] }, aiLabel: string): { title: string; description: string } {
  const first = entry.sentences[0]?.text ?? ''
  const room = 158 - aiLabel.length
  const cut = first.length > room ? `${first.slice(0, room - 1).trimEnd()}…` : first
  return { title: `${entry.headword}: glossary - ${SEO.siteName}`, description: `${cut} ${aiLabel}` }
}
