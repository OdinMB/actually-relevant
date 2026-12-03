import type { OverviewActivity, PublicOverviewListItem } from '@shared/types'
import { completeListItem, type ServedOverviewListItem } from './ongoing-served'

/*
 * How `/ongoing` arranges the developments (`.context/public-website.md`, "Ongoing stories"; the
 * owner's B3 of 2026-12-03): the busiest open ones lead, the other open ones follow grouped by issue
 * area, and everything that is not open has gone quiet. Pure; the page passes its own clock.
 */

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

/** How many leaders "Most active now" shows at most. */
const LEADERS = 3

/** Stories published in the last `weeks` weeks (six: the index's and the homepage's "new"). */
export function newInWeeks(activity: OverviewActivity, now: Date, weeks = 6): number {
  const from = now.getTime() - weeks * WEEK_MS
  return activity.stories.filter(s => Date.parse(s.datePublished) >= from).length
}

/** One area's open developments under "Also developing". */
export interface OngoingGroup {
  /** The area; null for developments with none ("Other"). */
  area: { name: string; slug: string } | null
  /** The area's section, named beside it in grey when it is not the area itself. */
  section: { name: string; slug: string } | null
  /** Most recently active first. */
  overviews: PublicOverviewListItem[]
}

export interface OngoingArrangement {
  /** "Most active now": up to three open developments with a story in six weeks, the busiest first. */
  leaders: PublicOverviewListItem[]
  /** "Also developing": the other open ones by area, the busiest area first. */
  groups: OngoingGroup[]
  /** "Gone quiet": quiet, faded and closed ones, the newest last story first. */
  quiet: PublicOverviewListItem[]
}

const lastTime = (o: Pick<PublicOverviewListItem, 'lastEntryAt'>) => (o.lastEntryAt ? Date.parse(o.lastEntryAt) : 0)

/** The newest last story first. */
export const byLastStory = (a: Pick<PublicOverviewListItem, 'lastEntryAt'>, b: Pick<PublicOverviewListItem, 'lastEntryAt'>) => lastTime(b) - lastTime(a)

/** The arrangement; a development an older API listed without its activity counts as having none (`ongoing-served.ts`). */
export function arrangeOngoing(served: readonly ServedOverviewListItem[], now: Date): OngoingArrangement {
  const overviews = served.map(completeListItem)
  const recent = new Map(overviews.map(o => [o.slug, newInWeeks(o.activity, now)]))
  const heat = (o: PublicOverviewListItem) => recent.get(o.slug) ?? 0
  const open = overviews.filter(o => o.status === 'open')
  const leaders = open
    .filter(o => heat(o) > 0)
    .sort((a, b) => heat(b) - heat(a) || b.stories - a.stories)
    .slice(0, LEADERS)

  const groups = new Map<string, OngoingGroup>()
  for (const o of open.filter(o => !leaders.includes(o))) {
    const area = o.area ?? o.section
    const key = area?.slug ?? ''
    const group = groups.get(key) ?? { area, section: o.section, overviews: [] }
    group.overviews.push(o)
    groups.set(key, group)
  }
  const groupHeat = (g: OngoingGroup) => g.overviews.reduce((sum, o) => sum + heat(o), 0)
  // "Other" last whatever its size: it is no area
  const sorted = [...groups.values()]
    .map(g => ({ ...g, overviews: [...g.overviews].sort(byLastStory) }))
    .sort((a, b) => Number(a.area === null) - Number(b.area === null) || groupHeat(b) - groupHeat(a) || b.overviews.length - a.overviews.length)

  return { leaders, groups: sorted, quiet: overviews.filter(o => o.status !== 'open').sort(byLastStory) }
}
