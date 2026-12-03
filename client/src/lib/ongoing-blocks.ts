import type { HomepageOngoing, PublicOverviewListItem, PublicStory } from '@shared/types'
import { ongoingShowsAt } from './mix-stories'
import { byLastStory, newInWeeks } from './ongoing-index'
import { type ServedHomepageOngoing, type ServedOverviewListItem, wholeHomepageOngoing, wholeListItem } from './ongoing-served'

/*
 * Which developments the homepage's and the issue pages' ongoing blocks show (`.context/public-website.md`,
 * "Homepage" and "Issue pages"; the owner's H5 and I4 of 2026-12-03). Both apply the dial's tone rule
 * (`ongoingShowsAt`) to every development, and a block left with none is not shown. Both leave out a
 * development an older API served without the fields they draw (`ongoing-served.ts`). Pure.
 */

/** How many developments the homepage's list under a section names, after its card. */
const HOMEPAGE_MORE = 5
/** How many open developments the issue page's block shows before its fold. */
const ISSUE_VISIBLE = 6

/** A homepage section's ongoing block: its card, the list under the section, and the "All N" count. */
export interface HomepageOngoingBlock {
  /** The busiest development, in the section's last compact slot. */
  card: HomepageOngoing
  /** The next five, newest last story first. */
  more: HomepageOngoing[]
  /** The section's open developments, before any filter. */
  total: number
}

/**
 * A homepage section's block: of its open developments (the server's `ongoing`, every one of the
 * section) those no story the section shows, nor the hero, is part of, at the dial's tone; the
 * busiest in the card (stories in six weeks, then the newest last story), the next five by newest last
 * story in the list. Null when none qualifies: the section shows neither.
 */
export function homepageOngoingBlock(
  ongoing: readonly ServedHomepageOngoing[] | undefined,
  section: string,
  stories: readonly PublicStory[],
  positivity: number,
  heroOverviewSlug: string | null,
  now: Date,
): HomepageOngoingBlock | null {
  const inSection = (ongoing ?? []).filter(d => d.section === section)
  const featured = new Set([...stories.map(s => s.overview?.slug), heroOverviewSlug].filter(Boolean))
  const eligible = inSection.filter(wholeHomepageOngoing).filter(d => !featured.has(d.slug) && ongoingShowsAt(d.latestTone, positivity))
  const busiest = [...eligible].sort((a, b) => newInWeeks(b.activity, now) - newInWeeks(a.activity, now) || byLastStory(a, b))[0]
  if (!busiest) return null
  return {
    card: busiest,
    more: eligible
      .filter(d => d !== busiest)
      .sort(byLastStory)
      .slice(0, HOMEPAGE_MORE),
    total: inSection.length,
  }
}

/** An issue page's block: the rows it shows, those behind its fold, and how many of those are quiet. */
export interface IssueOngoingBlock {
  /** Whether any open development is shown; when not, the one row is the newest quiet one. */
  open: boolean
  visible: PublicOverviewListItem[]
  folded: PublicOverviewListItem[]
  /** Folded developments that are not open (quiet, faded or closed), shown in grey. */
  quietFolded: number
}

/**
 * An issue page's block: the issue's developments (its area, or its area's section) at the dial's
 * tone; up to six open ones, newest last story first, then the rest behind a fold, the open ones before
 * the quiet ones. With none open, the newest quiet one stands alone and the other quiet ones fold.
 * Null when the issue has none the dial shows.
 */
export function issueOngoingBlock(overviews: readonly ServedOverviewListItem[], issueSlug: string, positivity: number): IssueOngoingBlock | null {
  const shown = overviews
    .filter(wholeListItem)
    .filter(o => (o.area?.slug === issueSlug || o.section?.slug === issueSlug) && ongoingShowsAt(o.latestTone, positivity))
  if (shown.length === 0) return null
  const open = shown.filter(o => o.status === 'open').sort(byLastStory)
  const quiet = shown.filter(o => o.status !== 'open').sort(byLastStory)
  const visible = open.length > 0 ? open.slice(0, ISSUE_VISIBLE) : quiet.slice(0, 1)
  const folded = [...open, ...quiet].filter(o => !visible.includes(o))
  return { open: open.length > 0, visible, folded, quietFolded: folded.filter(o => o.status !== 'open').length }
}
