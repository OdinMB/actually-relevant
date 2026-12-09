import type { OverviewActivity } from '@shared/types'
import { monthAxis, STRIP_DAYS, stripLayout } from './stripLayout'

/*
 * The activity strip (`.context/public-website.md`, "Ongoing stories"; the owner's one strip for every
 * ongoing element, 2026-12-03): one dot per story over the last `days` days, by the reader's own clock,
 * turning points a little larger and more solid, a faint track from the first story to the last, a
 * stub at the start for the stories before the window. `labels` adds "+N before Jun … Now" under it;
 * `markDate` rings that story in the brand color, with "● This story" between the two labels while it
 * is in the window and not the newest story (the newest is the last dot, which needs no legend). Decorative (`aria-hidden`): the counts beside it say the same in text. The geometry
 * is `stripLayout.ts`'s; positions change with every story, so they are inline styles.
 */

const MARK_COLOR = '#b01a6a'
const GREY = '#a3a3a3'

interface ActivityStripProps {
  activity: OverviewActivity
  /** The area's color (hex). */
  color: string
  days?: number
  /** The strip's height in pixels. */
  height?: number
  /** A routine story's dot in pixels. */
  dot?: number
  labels?: boolean
  /** A story's `datePublished`: the story page's own, ringed. */
  markDate?: string | null
  /** In grey: a development that has gone quiet. */
  grey?: boolean
  now?: Date
  className?: string
}

export function ActivityStrip({
  activity,
  color,
  days = STRIP_DAYS,
  height = 16,
  dot = 7,
  labels = false,
  markDate = null,
  grey = false,
  now = new Date(),
  className = '',
}: ActivityStripProps) {
  const layout = stripLayout(activity, { days, now, dot, markDate })
  const tint = grey ? GREY : color
  return (
    <span aria-hidden="true" data-testid="activity-strip" className={`block w-full ${className}`.trim()}>
      <span className="relative block" style={{ height }}>
        {layout.ticks.map(left => (
          <span key={left} className="absolute inset-y-0 w-px bg-neutral-100" style={{ left: `${left}%` }} />
        ))}
        {layout.earlier > 0 && <span className="absolute left-0 top-1/2 -mt-px h-0.5 w-1.5 opacity-50" style={{ backgroundColor: tint }} />}
        {layout.track && (
          <span
            className="absolute top-1/2 -mt-px h-0.5 rounded-sm opacity-30"
            style={{ left: `${layout.track.left}%`, width: `${layout.track.width}%`, backgroundColor: tint }}
          />
        )}
        {layout.dots.map((d, i) => (
          <span
            key={i}
            data-mark={d.mark || undefined}
            className={`absolute top-1/2 rounded-full ${d.mark ? 'z-[2] shadow-[0_0_0_2px_#fff]' : ''}`.trim()}
            style={{
              left: `${d.left}%`,
              width: d.size,
              height: d.size,
              margin: `-${d.size / 2}px 0 0 -${d.size / 2}px`,
              backgroundColor: d.mark ? MARK_COLOR : tint,
              opacity: d.mark ? 1 : d.turningPoint ? 0.95 : 0.6,
            }}
          />
        ))}
      </span>
      {labels && (
        <span className="mt-[3px] flex justify-between text-xs leading-3 text-neutral-500">
          <span>
            {layout.earlier > 0 && `+${layout.earlier} before `}
            {layout.startMonth}
          </span>
          {layout.markShown && !layout.markIsLatest && <span className="font-semibold text-brand-700">&#9679; This story</span>}
          <span>Now</span>
        </span>
      )}
    </span>
  )
}

/** The month labels over a list of strips of the same window, each over its tick, "Now" at the end. */
export function MonthAxis({ days = STRIP_DAYS, now = new Date(), className = '' }: { days?: number; now?: Date; className?: string }) {
  return (
    <span aria-hidden="true" className={`relative block h-3 ${className}`.trim()}>
      {monthAxis(days, now).map(m => (
        <span key={m.label} className="absolute -translate-x-1/2" style={{ left: `${m.left}%` }}>
          {m.label}
        </span>
      ))}
      <span className="absolute right-0">Now</span>
    </span>
  )
}
