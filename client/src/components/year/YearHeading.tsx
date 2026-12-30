import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { FOCUS_RING } from '../../lib/control-classes'

/** The year in review's width for its story sections: wider than the site's reading column, as a magazine spread. */
export const YEAR_CONTAINER = 'mx-auto max-w-6xl px-4'

/** A link to more of a section's kind, beside its heading. */
export const MORE_LINK = `inline-flex min-h-6 shrink-0 items-center text-sm font-bold text-brand-700 hover:text-brand-800 ${FOCUS_RING} rounded px-0.5`

/**
 * A section's heading: a small kicker over the h2 in Nexa, an optional "more" link beside it and an
 * optional lead under it. `accent` colors the kicker (a hue's 700 shade, 4.5:1 or more on white).
 */
export default function YearHeading({
  id,
  kicker,
  title,
  accent,
  more,
  lead,
  center = false,
  className = 'mb-8 md:mb-10',
}: {
  id: string
  kicker: string
  title: ReactNode
  accent?: string
  more?: { to: string; label: string }
  lead?: ReactNode
  /** Centered from md up (a heading with no "more" link) */
  center?: boolean
  className?: string
}) {
  return (
    <div className={`${className} ${center ? 'md:text-center' : ''}`}>
      <div className={`flex flex-wrap items-end gap-x-6 gap-y-2 ${center ? 'md:justify-center' : 'justify-between'}`}>
        <div className="min-w-0">
          <p className={`text-xs font-bold uppercase tracking-[0.2em] ${accent ? '' : 'text-brand-700'}`} style={accent ? { color: accent } : undefined}>
            {kicker}
          </p>
          <h2 id={id} className="mt-2 text-3xl font-bold leading-tight text-neutral-900 md:text-4xl">
            {title}
          </h2>
        </div>
        {more && (
          <Link to={more.to} className={MORE_LINK}>
            {more.label} &rarr;
          </Link>
        )}
      </div>
      {lead && <p className={`mt-3 max-w-2xl text-lg text-neutral-600 ${center ? 'md:mx-auto' : ''}`}>{lead}</p>}
    </div>
  )
}
