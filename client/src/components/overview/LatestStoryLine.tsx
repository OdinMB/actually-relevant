import { Link } from 'react-router-dom'
import { FOCUS_RING } from '../../lib/control-classes'
import AiText from '../ai/AiText'
import { shortDay } from './overviewCopy'

/*
 * A development's latest story as its cards and blocks name it: "Latest · Nov 13", then the story's
 * AI headline as the link to it, marked `data-ai-generated="title"`. No "AI" badge of its own: the one
 * on the development's title covers the card (the owner, 2026-12-04; `.context/ai-transparency.md`,
 * row 17). `stacked` puts the day on a line of its own (the `/ongoing`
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
      <AiText field="title">{story.title}</AiText>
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
