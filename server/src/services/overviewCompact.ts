/**
 * The compact timeline a story's page shows of the ongoing story it is in (`.context/overviews.md`,
 * "Public"; `.context/public-website.md`, "Ongoing stories"), pure. The owner's pick of 2026-12-02
 * (proposal `2026-12-02_cards-timelines-sources.md`, topic 2, Option A), with what came after this
 * story spelled out since the owner's "Before and after, latest always" of 2026-12-04.
 *
 * Which rows (a development marks most of its stories as turning points, so that filter alone does
 * not thin it): the first story; of the stories between it and this one, the most recent turning
 * points (two on the newest story, one when newer stories exist), filled up with the most recent other
 * stories when fewer came before; this story. After it (`after`): the latest story always, and with
 * two or more newer stories also the next turning point after this one (else the next story). At most
 * five rows, in time order; the stories left out before this one are counted (`hidden`), as are those
 * left out before each row after it (`skipped`) and every story published after this one (`later`).
 *
 * `rows` ends at this story and `hidden` and `later` keep their meaning, so a page from before
 * `after` existed reads an answer of this shape as it always did (a deploy's minutes).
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

export interface CompactAfterRow extends CompactRow {
  /** Stories between the row shown before this one and this one that the box leaves out. */
  skipped: number
}

export interface CompactTimeline {
  /** The first story, the turns before this one, this one; oldest first. */
  rows: CompactRow[]
  /** Stories after this one the box spells out: the next turn, the latest; oldest first. */
  after: CompactAfterRow[]
  /** Stories between the first one and this one that the box leaves out. */
  hidden: number
  /** Stories published after this one. */
  later: number
}

/** How many of the turns before this story the box shows on the newest story, and when newer ones exist. */
export const RECENT_TURNS = 2
export const RECENT_TURNS_WITH_NEWER = 1

const byTime = (a: TimelineEntry, b: TimelineEntry) => a.datePublished.getTime() - b.datePublished.getTime() || a.slug.localeCompare(b.slug)

/** The most recent `n` turning points of `stories`, filled up with the most recent others; time order. */
function latestTurns(stories: TimelineEntry[], n: number): TimelineEntry[] {
  const turns = stories.filter(e => e.role === 'turning_point').slice(-n)
  if (turns.length >= n) return turns
  const others = stories.filter(e => !turns.includes(e)).slice(-(n - turns.length))
  return stories.filter(e => turns.includes(e) || others.includes(e))
}

/** The compact timeline for `storySlug` from the overview's shown entries (any order); null when the story is not among them. */
export function compactTimeline(entries: readonly TimelineEntry[], storySlug: string): CompactTimeline | null {
  const ordered = [...entries].sort(byTime)
  const at = ordered.findIndex(e => e.slug === storySlug)
  if (at < 0) return null
  const later = ordered.length - 1 - at
  const between = ordered.slice(1, at)
  const recent = latestTurns(between, later > 0 ? RECENT_TURNS_WITH_NEWER : RECENT_TURNS)
  const shown = new Set([...(at > 0 ? [ordered[0]!] : []), ...recent, ordered[at]!])

  const newer = ordered.slice(at + 1)
  const latest = newer[newer.length - 1]
  const middle = newer.slice(0, -1)
  const next = middle.find(e => e.role === 'turning_point') ?? middle[0]
  const afterShown = [next, latest].filter((e): e is TimelineEntry => e !== undefined)

  // Only the row's own fields: an entry of the overview page also carries its summary and Updates
  const row = (e: TimelineEntry): CompactRow => ({
    slug: e.slug,
    title: e.title,
    titleLabel: e.titleLabel,
    datePublished: e.datePublished,
    role: e.role,
    roleKind: e.roleKind,
    began: e === ordered[0],
    current: e === ordered[at],
  })
  let previous = at
  const after = afterShown.map(e => {
    const index = ordered.indexOf(e)
    const skipped = index - previous - 1
    previous = index
    return { ...row(e), skipped }
  })
  return {
    rows: ordered.filter(e => shown.has(e)).map(row),
    after,
    hidden: between.length - recent.length,
    later,
  }
}
