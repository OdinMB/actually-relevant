import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import type { PublicStory } from '@shared/types'
import { getCategoryColor, hexToRgba, sectionSlugOf } from '../lib/category-colors'
import { getCategoryPattern } from '../lib/category-patterns'
import { formatDate } from '../lib/format'
import { getHeadline } from '../lib/title-label'
import { isRead } from '../lib/reading-history'
import FeedFavicon from './FeedFavicon'
import BookmarkButton from './BookmarkButton'
import StoryTitleLabel from './StoryTitleLabel'
import { OngoingChip } from './overview/OngoingLink'
import { CardSources } from './research/CardSources'
import { FOCUS_RING } from '../lib/control-classes'

interface StoryCardProps {
  story: PublicStory
  variant?: 'featured' | 'compact' | 'horizontal' | 'equal'
}

/** The card's intro: the relevance summary, or the plain summary when it has none. */
const introOf = (story: PublicStory) => story.relevanceSummary || story.summary

/**
 * The source line, with a researched story's extra sources as icons on every card (compact ones too since
 * the owner's rule of 2026-12-04: text only where it is shorter than the icons). The chip of the ongoing story the story belongs to goes below the card's intro (the
 * owner, 2026-12-02), or under this line on a card that shows no intro.
 */
function SourceLine({ story, size, sourceIcons }: { story: PublicStory; size: 'sm' | 'xs'; sourceIcons: boolean }) {
  const dateStr = story.datePublished ? formatDate(story.datePublished) : null
  return (
    <div className={`flex flex-wrap items-center gap-x-1 text-neutral-500 ${size === 'xs' ? 'text-xs' : 'text-sm'}`}>
      <span className="inline-flex items-center gap-1.5">
        <FeedFavicon feedId={story.feed.id} size={size === 'xs' ? 14 : 16} />
        <a
          href={story.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`text-neutral-600 hover:text-neutral-700 transition-colors ${FOCUS_RING} rounded`}
        >
          {story.feed.displayTitle || story.feed.title}
          <span className="sr-only"> (opens in new tab)</span>
        </a>
        {dateStr && <> · {dateStr}</>}
      </span>
      <CardSources slug={story.slug} sources={story.sources} icons={sourceIcons} />
    </div>
  )
}

export default function StoryCard({ story, variant = 'featured' }: StoryCardProps) {
  // A sub-area's story takes its section's color and pattern (Existential Threats' AI stories are red, not the general pink)
  const section = sectionSlugOf(story.issue ?? story.feed?.issue)
  const colors = getCategoryColor(section)
  const Pattern = getCategoryPattern(section)
  const [read, setRead] = useState(false)

  useEffect(() => {
    if (story.slug) setRead(isRead(story.slug))
  }, [story.slug])

  const hoverStyle = { '--card-hover-color': hexToRgba(colors.hex, 0.07) } as React.CSSProperties
  const readClass = read ? 'opacity-70' : ''

  // === HORIZONTAL variant (Layout B full-width) ===
  if (variant === 'horizontal') {
    return (
      <article
        className={`group story-card-hover relative overflow-hidden ${colors.borderThick} rounded-r-lg bg-white hover:shadow-xl hover:shadow-brand-100/50 transition-all duration-200`}
        style={hoverStyle}
      >
        {Pattern && <Pattern opacity={0.15} />}
        <div className="relative z-10 flex flex-col md:flex-row md:items-stretch">
          {/* Left: title + meta */}
          <div className="p-6 md:p-8 md:flex-1">
            <div className="flex items-start justify-between gap-2">
              <Link to={`/stories/${story.slug}`} className={`block flex-1 min-w-0 ${FOCUS_RING} rounded`}>
                <StoryTitleLabel story={story} className="mb-1" />
                <h3 className="text-2xl md:text-3xl font-bold text-neutral-900 mb-2 group-hover:text-brand-800 transition-colors">{getHeadline(story)}</h3>
              </Link>
              {story.slug && <BookmarkButton slug={story.slug} size="sm" hoverReveal className="shrink-0" />}
            </div>
            <SourceLine story={story} size="sm" sourceIcons />
            {!introOf(story) && <OngoingChip overview={story.overview} color={colors.hex} className="mt-2" />}
          </div>

          {/* Right: relevance summary or plain summary, the ongoing chip below it */}
          {introOf(story) && (
            <div className="px-6 pb-6 md:p-8 md:flex-1 md:border-l md:border-neutral-200/50 flex flex-col justify-center">
              <p className="text-neutral-600 leading-relaxed">{introOf(story)}</p>
              <OngoingChip overview={story.overview} color={colors.hex} className="mt-3" />
            </div>
          )}
        </div>
      </article>
    )
  }

  // === FEATURED variant ===
  if (variant === 'featured') {
    return (
      <article
        className={`group story-card-hover relative overflow-hidden rounded-lg border border-neutral-200 bg-white hover:shadow-xl hover:shadow-brand-100/50 transition-all duration-200`}
        style={hoverStyle}
      >
        <div className={`rounded-t-lg ${colors.dotBg}`} style={{ height: '4px' }} aria-hidden="true" />
        {Pattern && <Pattern opacity={0.12} />}
        <div className="relative z-10 p-6 md:p-8">
          <div className="flex items-start justify-between gap-2">
            <Link to={`/stories/${story.slug}`} className={`block flex-1 min-w-0 ${FOCUS_RING} rounded`}>
              <StoryTitleLabel story={story} className="mb-1" />
              <h3 className={`text-3xl md:text-4xl font-bold text-neutral-900 mb-2 group-hover:text-brand-800 transition-colors leading-tight ${readClass}`}>
                {getHeadline(story)}
              </h3>
            </Link>
            {story.slug && <BookmarkButton slug={story.slug} size="sm" hoverReveal className="shrink-0" />}
          </div>

          <SourceLine story={story} size="sm" sourceIcons />

          {introOf(story) && <p className="text-neutral-600 leading-relaxed mt-3">{introOf(story)}</p>}
          <OngoingChip overview={story.overview} color={colors.hex} className="mt-3" />
        </div>
      </article>
    )
  }

  // === EQUAL variant (Layout C — same-size columns) ===
  if (variant === 'equal') {
    return (
      <article
        className={`group story-card-hover relative overflow-hidden rounded-r-lg border border-neutral-200 border-l-4 ${colors.border} bg-white hover:shadow-xl hover:shadow-brand-100/50 transition-all duration-200 h-full`}
        style={hoverStyle}
      >
        <div className="relative z-10 p-5">
          <div className="flex items-start justify-between gap-1">
            <Link to={`/stories/${story.slug}`} className={`block flex-1 min-w-0 ${FOCUS_RING} rounded`}>
              <StoryTitleLabel story={story} className="mb-1" />
              <h3 className="text-lg font-bold text-neutral-900 mb-2 group-hover:text-brand-800 transition-colors leading-snug">{getHeadline(story)}</h3>
            </Link>
            {story.slug && <BookmarkButton slug={story.slug} size="sm" hoverReveal className="shrink-0" />}
          </div>

          <SourceLine story={story} size="xs" sourceIcons />

          {introOf(story) && <p className="text-sm text-neutral-600 leading-relaxed mt-2">{introOf(story)}</p>}
          <OngoingChip overview={story.overview} color={colors.hex} className="mt-2" />
        </div>
      </article>
    )
  }

  // === COMPACT variant ===
  return (
    <article
      className={`group story-card-hover relative overflow-hidden border-l-4 ${colors.border} rounded-r-lg bg-white pl-4 pr-4 py-4 hover:shadow-md hover:shadow-brand-100/30 transition-all duration-200`}
      style={hoverStyle}
    >
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <Link to={`/stories/${story.slug}`} className={`block ${FOCUS_RING} rounded`}>
            <StoryTitleLabel story={story} className="mb-0.5" />
            <h3 className={`text-base font-bold text-neutral-900 mb-1.5 group-hover:text-brand-800 transition-colors leading-snug ${readClass}`}>
              {getHeadline(story)}
            </h3>
          </Link>
          {/* No intro on a compact card: the chip stays under the source line */}
          <SourceLine story={story} size="xs" sourceIcons />
          <OngoingChip overview={story.overview} color={colors.hex} className="mt-2" />
        </div>
        {story.slug && <BookmarkButton slug={story.slug} size="sm" hoverReveal className="shrink-0" />}
      </div>
    </article>
  )
}
