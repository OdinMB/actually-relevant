import type { OverviewActivity } from '@shared/types'
import { SITE_LOCALE } from '../../siteProfile'

/*
 * The activity strip's geometry (`ActivityStrip`): one dot per story on a window of days ending now,
 * by the client's own clock; turning points a little larger, this story (a story page's) larger still;
 * a faint track from the window's first story to its last; a stub at the start for stories before it,
 * counted; faint ticks at each month start, and the month labels above a list of strips (`monthAxis`).
 * Positions are percentages of the strip's width. Pure.
 */

/** The strip's window wherever a development is shown at length: six months. */
export const STRIP_DAYS = 183
/** The homepage's and the card chip's: three months. */
export const HOME_STRIP_DAYS = 92

const DAY_MS = 24 * 60 * 60 * 1000
const MONTH = new Intl.DateTimeFormat(SITE_LOCALE, { month: 'short', timeZone: 'UTC' })

export interface StripDot {
  /** Where it sits, 0 at the window's start to 100 now. */
  left: number
  /** Its diameter in pixels. */
  size: number
  turningPoint: boolean
  /** Whether it is the marked story (a story page's own). */
  mark: boolean
}

export interface StripLayout {
  /** The window's stories, oldest first. */
  dots: StripDot[]
  /** The faint track from the first story of the window to the last; null with none. */
  track: { left: number; width: number } | null
  /** Stories before the window: the stub at its start and "+N before Jun". */
  earlier: number
  /** Month starts inside the window. */
  ticks: number[]
  /** The month the window starts in: "Jun". */
  startMonth: string
  /** Whether the marked story is one of the window's dots. */
  markShown: boolean
  /** Whether the marked story is the development's newest: its dot is the strip's last, so it needs no legend. */
  markIsLatest: boolean
}

interface Window {
  from: number
  to: number
}

const windowOf = (days: number, now: Date): Window => ({ from: now.getTime() - days * DAY_MS, to: now.getTime() })

const positionIn = (w: Window, time: number) => Math.max(0, Math.min(100, ((time - w.from) / (w.to - w.from)) * 100))

/** The first day of each month after the window's start and before its end, as times. */
function monthStarts(w: Window): number[] {
  const starts: number[] = []
  const start = new Date(w.from)
  for (let month = start.getUTCMonth() + 1, year = start.getUTCFullYear(); ; month++) {
    const time = Date.UTC(year, month, 1)
    if (time >= w.to) return starts
    starts.push(time)
  }
}

/** The strip of an activity over the last `days` days before `now`, its dots `dot` pixels wide, `markDate`'s story marked. */
export function stripLayout(
  activity: OverviewActivity,
  { days = STRIP_DAYS, now, dot = 7, markDate = null }: { days?: number; now: Date; dot?: number; markDate?: string | null },
): StripLayout {
  const w = windowOf(days, now)
  const mark = markDate ? Date.parse(markDate) : null
  const inWindow = activity.stories.filter(s => Date.parse(s.datePublished) >= w.from)
  const dots = inWindow.map(s => {
    const time = Date.parse(s.datePublished)
    const isMark = time === mark
    const size = dot + (s.turningPoint ? 2 : 0) + (isMark ? 4 : 0)
    return { left: positionIn(w, time), size, turningPoint: s.turningPoint, mark: isMark }
  })
  const first = dots[0]
  const last = dots[dots.length - 1]
  return {
    dots,
    track: first && last ? { left: first.left, width: last.left - first.left } : null,
    earlier: activity.earlier + activity.stories.length - inWindow.length,
    ticks: monthStarts(w).map(time => positionIn(w, time)),
    startMonth: MONTH.format(new Date(w.from)),
    markShown: dots.some(d => d.mark),
    markIsLatest: last?.mark ?? false,
  }
}

/** The month labels over a list of strips, at their ticks, leaving out the ones too close to either end to read. */
export function monthAxis(days: number, now: Date): { left: number; label: string }[] {
  const w = windowOf(days, now)
  return monthStarts(w)
    .filter(time => time > w.from + 5 * DAY_MS && time < w.to - 12 * DAY_MS)
    .map(time => ({ left: positionIn(w, time), label: MONTH.format(new Date(time)) }))
}
