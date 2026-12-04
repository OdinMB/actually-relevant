import { Link } from 'react-router-dom'
import { FOCUS_RING } from '../../lib/control-classes'
import AiBadge from '../ai/AiBadge'
import { shortDay } from './overviewCopy'

/*
 * A development's latest story as its cards and blocks name it: "Latest · Nov 13", then the story's
 * AI headline as the link to it, behind the story's own "AI" badge (the one story cards carry) and
 * marked `data-ai-generated="title"`: it is the story's AI text, not a tag on the development
 * (`.context/ai-transparency.md`, row 17). `stacked` puts the day on a line of its own (the `/ongoing`
 * cards); `inline` runs the headline after it (the homepage card, the issue block).
 */

const LABEL = 'text-[11px] font-bold uppercase tracking-wider text-neutral-500'

export function LatestStoryLine({
  story,
  layout,
  className = '',
  headlineClassName = '',
}: {
  story: { slug: string; title: string; datePublished: string }
  layout: 'stacked' | 'inline'
  className?: string
  /** The headline's size and weight where the place calls for them. */
  headlineClassName?: string
}) {
  const link = (
    <Link
      to={`/stories/${encodeURIComponent(story.slug)}`}
      className={`rounded underline decoration-neutral-300 underline-offset-4 hover:text-brand-800 hover:decoration-current ${FOCUS_RING}`}
    >
      <span data-ai-generated="title">
        <AiBadge className="mr-1 align-[1px]" /> {story.title}
      </span>
    </Link>
  )
  if (layout === 'inline')
    return (
      <p className={`text-[13px] leading-snug text-neutral-700 ${className}`.trim()}>
        <span className={`mr-1 ${LABEL}`}>Latest · {shortDay(story.datePublished)}</span> {link}
      </p>
    )
  return (
    <div className={className || undefined}>
      <p className={LABEL}>Latest · {shortDay(story.datePublished)}</p>
      <p className={`mt-1 leading-snug text-neutral-900 ${headlineClassName}`.trim()}>{link}</p>
    </div>
  )
}
