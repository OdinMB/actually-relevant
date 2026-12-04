import { Link } from 'react-router-dom'
import { FOCUS_RING } from '../../lib/control-classes'
import AiBadge from '../ai/AiBadge'
import { OVERVIEW_TITLE_BADGE } from './overviewCopy'

/*
 * A development's AI-written title as every ongoing element shows it (`.context/ai-transparency.md`,
 * row 17): behind the "AI" badge while `OVERVIEW_TITLE_BADGE` says so, marked `data-ai-generated="title"`.
 * The title is the way into the development's page: `OngoingTitleLink` adds the arrow that nudges
 * right on hover or keyboard focus (not with reduced motion).
 */

export const ongoingPath = (slug: string): string => `/ongoing/${encodeURIComponent(slug)}`

/** `badge={false}` where the card shows the badge in its label row above a large title (`AreaBadgeRow`). */
export function OngoingTitleText({ title, className = '', badge = true }: { title: string; className?: string; badge?: boolean }) {
  return (
    <span data-ai-generated="title" className={className || undefined}>
      {OVERVIEW_TITLE_BADGE && badge && (
        <>
          <AiBadge className="mr-1.5 align-[2px]" />{' '}
        </>
      )}
      {title}
    </span>
  )
}

/**
 * The label row above a large title: the "AI" badge, then the area's name, as story cards carry their
 * badge above the headline (the owner, 2026-12-04: a small badge in front of a large title looked
 * misplaced).
 */
export function AreaBadgeRow({ area, color }: { area: string | null; color: string }) {
  return (
    <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest" style={{ color }}>
      {OVERVIEW_TITLE_BADGE && <AiBadge />} {area && <span>{area}</span>}
    </p>
  )
}

/** The title as the link to the development's page, with its arrow in `arrowColor` (the area's text shade). */
export function OngoingTitleLink({
  slug,
  title,
  arrowColor,
  className = '',
  badge = true,
}: {
  slug: string
  title: string
  arrowColor: string
  className?: string
  badge?: boolean
}) {
  return (
    <Link to={ongoingPath(slug)} className={`group/title rounded ${FOCUS_RING} ${className}`.trim()}>
      <OngoingTitleText title={title} badge={badge} className="decoration-2 underline-offset-4 group-hover/title:underline" />
      <span
        aria-hidden="true"
        className="ml-1.5 inline-block whitespace-nowrap motion-safe:transition-transform motion-safe:group-hover/title:translate-x-[3px] motion-safe:group-focus-visible/title:translate-x-[3px]"
        style={{ color: arrowColor }}
      >
        &rarr;
      </span>
    </Link>
  )
}
