import type { OverviewRoleKind, PublicOverviewEntry, PublicOverviewHead } from '@shared/types'
import { API_BASE } from '../../lib/api'
import { SEO } from '../../lib/seo'
import { SITE_LOCALE } from '../../siteProfile'
import { AI_DISCLOSURE_COPY } from '../ai/aiDisclosureCopy'

/*
 * The words an ongoing story's page, the `/ongoing` index and the story's link use
 * (`.context/public-website.md`, "Ongoing stories"). The AI label is not here: it is the owner's
 * wording, in `AI_DISCLOSURE_COPY.overviewLabel`.
 */

const ROLE_KIND_NAMES: Record<OverviewRoleKind, string> = {
  setback: 'setback',
  response: 'response',
  spread: 'spread',
  decision: 'decision',
  escalation: 'escalation',
  deescalation: 'de-escalation',
  money: 'money',
  science: 'science',
  people: 'people',
  milestone: 'milestone',
}

/** "Turning point · setback" (or "Turning point" for a kind this client does not know); null for a routine story. */
export function roleLine(entry: Pick<PublicOverviewEntry, 'role' | 'roleKind'>): string | null {
  if (entry.role !== 'turning_point') return null
  const kind = entry.roleKind ? ROLE_KIND_NAMES[entry.roleKind as OverviewRoleKind] : undefined
  return kind ? `Turning point · ${kind}` : 'Turning point'
}

/** A turning point's kind as the story page's compact timeline names it ("setback", "turning point" for a kind this client does not know); null for a routine story. */
export function roleKindName(entry: Pick<PublicOverviewEntry, 'role' | 'roleKind'>): string | null {
  if (entry.role !== 'turning_point') return null
  return (entry.roleKind ? ROLE_KIND_NAMES[entry.roleKind as OverviewRoleKind] : undefined) ?? 'turning point'
}

/** "26 more stories", "1 more story". */
export const moreStories = (n: number): string => `${n} more ${n === 1 ? 'story' : 'stories'}`

/** "2 newer stories", "1 newer story". */
export const newerStories = (n: number): string => `${n} newer ${n === 1 ? 'story' : 'stories'}`

const MONTH_YEAR = new Intl.DateTimeFormat(SITE_LOCALE, { month: 'long', year: 'numeric', timeZone: 'UTC' })
const DAY = new Intl.DateTimeFormat(SITE_LOCALE, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

/** "November 2026" (UTC, as the server's link preview writes it). */
export const monthYear = (iso: string): string => MONTH_YEAR.format(new Date(iso))

/** "Nov 18, 2026" (UTC). */
export const dayOf = (iso: string): string => DAY.format(new Date(iso))

/**
 * The header's first line: "Ongoing story · since November 2026"; "No new reporting since Nov 18, 2026"
 * while quiet, and once faded, which reads like a quiet one (its last story's day, not the fade's);
 * "Ended Nov 18, 2026" once closed otherwise, by an editor's Close.
 */
export function statusLine(o: Pick<PublicOverviewHead, 'status' | 'since' | 'closedAt' | 'closedReason' | 'lastEntryAt'>): string {
  const quietOrFaded = o.status === 'quiet' || (o.status === 'closed' && o.closedReason === 'faded')
  if (quietOrFaded && o.lastEntryAt) return `No new reporting since ${dayOf(o.lastEntryAt)}`
  if (o.status === 'closed' && o.closedAt) return `Ended ${dayOf(o.closedAt)}`
  return `Ongoing story · since ${monthYear(o.since)}`
}

/** "12 stories", "1 story". */
export const storyCount = (n: number): string => `${n} ${n === 1 ? 'story' : 'stories'}`

/**
 * Whether a development's AI title carries the "AI" badge wherever an ongoing element shows it
 * (`OngoingTitleText`, the cards' ongoing row, the story page's callout). The owner confirmed on
 * 2026-12-03 that titles keep it, though the round-3 mockups drew none (`.context/ai-transparency.md`,
 * row 17); dropping it would be this line and row 17.
 */
export const OVERVIEW_TITLE_BADGE: boolean = true

const SHORT_DAY = new Intl.DateTimeFormat(SITE_LOCALE, { month: 'short', day: 'numeric', timeZone: 'UTC' })
const SHORT_MONTH = new Intl.DateTimeFormat(SITE_LOCALE, { month: 'short', timeZone: 'UTC' })

/** "Nov 14" (UTC). */
export const shortDay = (iso: string): string => SHORT_DAY.format(new Date(iso))

/** "20 new": a leader card's count of stories in six weeks, in the area's color. */
export const newCount = (n: number): string => `${n} new`

/** "in 6 weeks · 92 stories since May": the rest of a leader card's line after its `newCount`. */
export const newLine = (o: Pick<PublicOverviewHead, 'stories' | 'since'>): string =>
  `in 6 weeks · ${storyCount(o.stories)} since ${SHORT_MONTH.format(new Date(o.since))}`

/**
 * "4 stories · latest Nov 14" (before a card's "· 2 new"); "4 stories · quiet since Nov 14" once quiet
 * or faded, as `statusLine` reads a faded one; "4 stories · ended Sep 14" once an editor closed it
 * ("last story Nov 14" should its closing day be missing).
 */
export function cardMeta(o: Pick<PublicOverviewHead, 'stories' | 'lastEntryAt' | 'status' | 'closedReason' | 'closedAt'>): string {
  const count = storyCount(o.stories)
  if (o.status === 'closed' && o.closedReason !== 'faded') {
    if (o.closedAt) return `${count} · ended ${shortDay(o.closedAt)}`
    return o.lastEntryAt ? `${count} · last story ${shortDay(o.lastEntryAt)}` : count
  }
  if (!o.lastEntryAt) return count
  return `${count} · ${o.status === 'open' ? 'latest' : 'quiet since'} ${shortDay(o.lastEntryAt)}`
}

/** "12 stories · last change Nov 18, 2026". */
export function countLine(o: Pick<PublicOverviewHead, 'stories' | 'lastChange'>): string {
  return `${storyCount(o.stories)} · last change ${dayOf(o.lastChange)}`
}
const { lead, tail } = AI_DISCLOSURE_COPY.overviewLabel

/** The AI label as one line of text, the badge as the word "AI": the server's OVERVIEW_AI_LABEL. */
export const OVERVIEW_LABEL_TEXT = `${lead} ${AI_DISCLOSURE_COPY.badgeText}${tail}`

/**
 * The page's title and description, the AI label last. The backend writes the same for crawlers
 * that run no JavaScript (`overviewPreview` in server/src/services/pagePreviews.ts); change both together.
 */
export function overviewHead(o: Pick<PublicOverviewHead, 'title' | 'stories' | 'since'>): { title: string; description: string } {
  const count = `${o.stories} ${o.stories === 1 ? 'story' : 'stories'} since ${monthYear(o.since)}`
  return { title: `${o.title}: ongoing story - ${SEO.siteName}`, description: `${count}, followed as one ongoing story. ${OVERVIEW_LABEL_TEXT}` }
}

/** Its RSS feed (`GET /api/feed/ongoing/:slug`). */
export const ongoingFeedUrl = (slug: string): string => `${API_BASE}/feed/ongoing/${encodeURIComponent(slug)}`

/** The page's address. */
export const overviewUrl = (slug: string): string => `${SEO.siteUrl}/ongoing/${encodeURIComponent(slug)}`

/** The methodology page's "Ongoing Stories" section, which the page's "How it works" leads to (shown only while the module is on, as the page). */
export const ONGOING_METHOD_ID = 'ongoing-stories'
export const ONGOING_METHOD_HREF = `/methodology#${ONGOING_METHOD_ID}`
