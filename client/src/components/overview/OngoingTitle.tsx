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

export function OngoingTitleText({ title, className = '' }: { title: string; className?: string }) {
  return (
    <span data-ai-generated="title" className={className || undefined}>
      {OVERVIEW_TITLE_BADGE && (
        <>
          <AiBadge className="mr-1.5 align-[2px]" />{' '}
        </>
      )}
      {title}
    </span>
  )
}

/** The title as the link to the development's page, with its arrow in `arrowColor` (the area's text shade). */
export function OngoingTitleLink({ slug, title, arrowColor, className = '' }: { slug: string; title: string; arrowColor: string; className?: string }) {
  return (
    <Link to={ongoingPath(slug)} className={`group/title rounded ${FOCUS_RING} ${className}`.trim()}>
      <OngoingTitleText title={title} className="decoration-2 underline-offset-4 group-hover/title:underline" />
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
