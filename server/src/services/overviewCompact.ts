/**
 * The compact timeline a story's page shows of the ongoing story it is in (`.context/overviews.md`,
 * "Public"; `.context/public-website.md`, "Ongoing stories"), pure. The owner's pick of 2026-12-02
 * (proposal `2026-12-02_cards-timelines-sources.md`, topic 2, Option A): where the development began,
 * the latest two turns before this story, and this story, with a link to the full timeline.
 *
 * Which rows (a development marks most of its stories as turning points, so that filter alone does
 * not thin it): the first story; of the stories between it and this one, the two most recent turning
 * points, filled up with the most recent other stories when fewer than two came before; this story.
 * At most four rows, in time order; the stories left out between are counted (`hidden`), and so are
 * the stories published after this one (`later`), which the full timeline shows.
 */

/** One story of an overview's timeline, as the overview page serves it. */
export interface TimelineEntry {
  slug: string
  title: string
  titleLabel: string | null
  datePublished: Date
  role: 'turning_point' | 'routine'
  roleKind: string | null
}

export interface CompactRow extends TimelineEntry {
  /** The development's first story. */
  began: boolean
  /** The story whose page shows the box. */
  current: boolean
}

export interface CompactTimeline {
  rows: CompactRow[]
  /** Stories between the first one and this one that the box leaves out. */
  hidden: number
  /** Stories published after this one. */
  later: number
}

/** How many of the turns before this story the box shows. */
export const RECENT_TURNS = 2

const byTime = (a: TimelineEntry, b: TimelineEntry) => a.datePublished.getTime() - b.datePublished.getTime() || a.slug.localeCompare(b.slug)

/** The compact timeline for `storySlug` from the overview's shown entries (any order); null when the story is not among them. */
export function compactTimeline(entries: readonly TimelineEntry[], storySlug: string): CompactTimeline | null {
  const ordered = [...entries].sort(byTime)
  const at = ordered.findIndex(e => e.slug === storySlug)
  if (at < 0) return null
  const between = ordered.slice(1, at)
  const turns = between.filter(e => e.role === 'turning_point').slice(-RECENT_TURNS)
  const others = between.filter(e => !turns.includes(e))
  const recent = turns.length >= RECENT_TURNS ? turns : [...turns, ...others.slice(-(RECENT_TURNS - turns.length))]
  const shown = new Set([...(at > 0 ? [ordered[0]!] : []), ...recent, ordered[at]!])
  return {
    // Only the row's own fields: an entry of the overview page also carries its summary and Updates
    rows: ordered
      .filter(e => shown.has(e))
      .map(e => ({
        slug: e.slug,
        title: e.title,
        titleLabel: e.titleLabel,
        datePublished: e.datePublished,
        role: e.role,
        roleKind: e.roleKind,
        began: e === ordered[0],
        current: e === ordered[at],
      })),
    hidden: between.length - recent.length,
    later: ordered.length - 1 - at,
  }
}
