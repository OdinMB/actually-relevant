import type { HomepageOngoing, PublicOverviewListItem } from '@shared/types'

/*
 * What an ongoing story from the API may lack while a deploy is under way (`.context/public-website.md`,
 * "Ongoing stories"). The static site and the API deploy together, and the browser keeps an earlier
 * answer (`/api/homepage` for 60 seconds, `/api/overviews` for 300, which also ignored `?issue`), so the
 * new client can be handed items of the shape before round 3: no `activity`, `latest`, `recent`,
 * `latestTone`, `latestSummary` or `section`. The homepage's and the issue page's blocks leave such an
 * item out; `/ongoing` shows it without activity.
 */

/** A homepage development as an API from before round 3 may serve it. */
export type ServedHomepageOngoing = Omit<HomepageOngoing, 'activity' | 'latest'> & Partial<Pick<HomepageOngoing, 'activity' | 'latest'>>

type ListAdditions = 'section' | 'activity' | 'latestTone' | 'recent' | 'latestSummary'

/** A listed development as an API from before round 3 may serve it. */
export type ServedOverviewListItem = Omit<PublicOverviewListItem, ListAdditions> & Partial<Pick<PublicOverviewListItem, ListAdditions>>

/** Whether a homepage development carries what the card needs: its activity and its latest story. */
export const wholeHomepageOngoing = (d: ServedHomepageOngoing): d is HomepageOngoing => d.activity !== undefined && d.latest !== undefined

/** Whether a listed development carries every field round 3 added (a value of `null` counts: it is the newer shape's). */
export const wholeListItem = (o: ServedOverviewListItem): o is PublicOverviewListItem =>
  o.section !== undefined && o.activity !== undefined && o.latestTone !== undefined && o.recent !== undefined && o.latestSummary !== undefined

/** A listed development with what an older API left out filled in: no activity, no recent stories, no tone or summary, its area as its section. */
export function completeListItem(o: ServedOverviewListItem): PublicOverviewListItem {
  return {
    ...o,
    section: o.section ?? o.area,
    activity: o.activity ?? { earlier: 0, stories: [] },
    latestTone: o.latestTone ?? null,
    recent: o.recent ?? [],
    latestSummary: o.latestSummary ?? null,
  }
}
