import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import type { PublicStory } from '@shared/types'
import { getCategoryColor, hexToRgba, sectionSlugOf } from '../lib/category-colors'
import { getCategoryPattern } from '../lib/category-patterns'
import { formatDate } from '../lib/format'
import { getHeadline, headlineField } from '../lib/title-label'
import { isRead } from '../lib/reading-history'
import FeedFavicon from './FeedFavicon'
import BookmarkButton from './BookmarkButton'
import StoryTitleLabel from './StoryTitleLabel'
import AiText from './ai/AiText'
import { OngoingFoot } from './overview/OngoingLink'
import { CardSources } from './research/CardSources'
import { FOCUS_RING } from '../lib/control-classes'
import { SITE_LOCALE } from '../siteProfile'

interface StoryCardProps {
  story: PublicStory
  /**
   * `result`: a line of the search page's results list, its day beside it. `spotlight`: the year in
   * review's story of the year, the largest card.
   */
  variant?: 'featured' | 'compact' | 'horizontal' | 'equal' | 'result' | 'spotlight'
  /** A result inside its ongoing story's group on the search page: no "Ongoing" tag and no foot (the owner, 2026-12-04). */
  inGroup?: boolean
  /** Fills its grid cell's height (a featured or compact card beside a taller neighbor; `equal` and `spotlight` always do). */
  fullHeight?: boolean
}

const RESULT_DAY = new Intl.DateTimeFormat(SITE_LOCALE, { month: 'short', day: 'numeric', timeZone: 'UTC' })

/** A result's day beside it: "Nov 14", and the year under it when it is not this year's. */
function ResultDay({ iso }: { iso: string | null }) {
  if (!iso) return <span />
  const date = new Date(iso)
  const thisYear = date.getUTCFullYear() === new Date().getUTCFullYear()
  return (
    <time dateTime={iso} className="pt-0.5 text-sm leading-tight tabular-nums text-neutral-500">
      {RESULT_DAY.format(date)}
      {!thisYear && <span className="block text-xs">{date.getUTCFullYear()}</span>}
    </time>
  )
}

/** The card's intro and the API field it comes from: the relevance summary, or the plain summary when it has none. */
interface Intro {
  text: string
  field: 'relevanceSummary' | 'summary'
}

function introOf(story: PublicStory): Intro | null {
  if (story.relevanceSummary) return { text: story.relevanceSummary, field: 'relevanceSummary' }
  if (story.summary) return { text: story.summary, field: 'summary' }
  return null
}

/*
 * The card's AI-written text, each marked `data-ai-generated` by the API field it comes from, as on the
 * story page (`.context/ai-transparency.md`, "Machine-readable markers"); the title label marks itself.
 */
function CardHeadline({ story, className }: { story: PublicStory; className: string }) {
  return (
    <AiText as="h3" className={className} field={headlineField(story)}>
      {getHeadline(story)}
    </AiText>
  )
}

function CardIntro({ intro, className }: { intro: Intro; className: string }) {
  return (
    <AiText as="p" className={className} field={intro.field}>
      {intro.text}
    </AiText>
  )
}

/**
 * The source line, with a researched story's extra sources as icons on every card (compact ones too since
 * the owner's rule of 2026-12-04: text only where it is shorter than the icons). The foot of the ongoing story the story belongs to goes below the card's intro (the
 * owner, 2026-12-02), or under this line on a card that shows no intro. `date={false}` where the day stands beside the card.
 */
function SourceLine({ story, size, sourceIcons, date = true }: { story: PublicStory; size: 'sm' | 'xs'; sourceIcons: boolean; date?: boolean }) {
  const dateStr = date && story.datePublished ? formatDate(story.datePublished) : null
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

export default function StoryCard({ story, variant = 'featured', inGroup = false, fullHeight = false }: StoryCardProps) {
  // A sub-area's story takes its section's color and pattern (Existential Threats' AI stories are red, not the general pink)
  const section = sectionSlugOf(story.issue ?? story.feed?.issue)
  const colors = getCategoryColor(section)
  const Pattern = getCategoryPattern(section)
  const [read, setRead] = useState(false)

  useEffect(() => {
    if (story.slug) setRead(isRead(story.slug))
  }, [story.slug])

  // The "Ongoing" tag's colors, for a story in an ongoing story
  const ongoingColor = story.overview ? colors : null
  const intro = introOf(story)

  const hoverStyle = { '--card-hover-color': hexToRgba(colors.hex, 0.07) } as React.CSSProperties
  const readClass = read ? 'opacity-70' : ''

  // === RESULT variant (the search page's list: the day, then the story behind its section's bar) ===
  if (variant === 'result') {
    return (
      <article className="group grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3 border-t border-neutral-100 py-4 md:grid-cols-[4.5rem_minmax(0,1fr)] md:gap-x-4">
        <ResultDay iso={story.datePublished} />
        <div className={`min-w-0 border-l-[3px] pl-4 ${colors.border}`}>
          <div className="flex items-start justify-between gap-2">
            <Link to={`/stories/${story.slug}`} className={`block flex-1 min-w-0 ${FOCUS_RING} rounded`}>
              <StoryTitleLabel story={story} className="mb-1" ongoing={inGroup ? null : ongoingColor} small />
              <CardHeadline
                story={story}
                className={`text-lg font-bold leading-snug text-neutral-900 group-hover:text-brand-800 transition-colors md:text-xl ${readClass}`}
              />
            </Link>
            {story.slug && <BookmarkButton slug={story.slug} size="sm" hoverReveal className="shrink-0" />}
          </div>
          <div className="mt-1">
            <SourceLine story={story} size="xs" sourceIcons date={false} />
          </div>
          {intro && <CardIntro intro={intro} className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-neutral-600" />}
          {!inGroup && <OngoingFoot overview={story.overview} color={colors} variant="slim" className="mt-2.5" />}
        </div>
      </article>
    )
  }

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
                <StoryTitleLabel story={story} className="mb-1" ongoing={ongoingColor} />
                <CardHeadline story={story} className="text-2xl md:text-3xl font-bold text-neutral-900 mb-2 group-hover:text-brand-800 transition-colors" />
              </Link>
              {story.slug && <BookmarkButton slug={story.slug} size="sm" hoverReveal className="shrink-0" />}
            </div>
            <SourceLine story={story} size="sm" sourceIcons />
            {!intro && <OngoingFoot overview={story.overview} color={colors} variant="slim" className="mt-3" />}
          </div>

          {/* Right: relevance summary or plain summary, the ongoing foot below it */}
          {intro && (
            <div className="px-6 pb-6 md:p-8 md:flex-1 md:border-l md:border-neutral-200/50 flex flex-col justify-center">
              <CardIntro intro={intro} className="text-neutral-600 leading-relaxed" />
              <OngoingFoot overview={story.overview} color={colors} variant="slim" className="mt-4" />
            </div>
          )}
        </div>
      </article>
    )
  }

  // === SPOTLIGHT variant (the year in review's story of the year: the featured card, larger) ===
  if (variant === 'spotlight') {
    return (
      <article
        className="group story-card-hover relative h-full overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm hover:shadow-xl hover:shadow-brand-100/50 transition-all duration-200"
        style={hoverStyle}
      >
        <div className={`h-1.5 ${colors.dotBg}`} aria-hidden="true" />
        {Pattern && <Pattern opacity={0.14} />}
        <div className="relative z-10 p-6 sm:p-8 md:p-10">
          <div className="flex items-start justify-between gap-2">
            <Link to={`/stories/${story.slug}`} className={`block flex-1 min-w-0 ${FOCUS_RING} rounded`}>
              <StoryTitleLabel story={story} className="mb-3" ongoing={ongoingColor} />
              <CardHeadline
                story={story}
                className={`text-3xl sm:text-4xl lg:text-5xl font-bold leading-[1.08] text-neutral-900 mb-4 group-hover:text-brand-800 transition-colors ${readClass}`}
              />
            </Link>
            {story.slug && <BookmarkButton slug={story.slug} size="sm" hoverReveal className="shrink-0" />}
          </div>

          <SourceLine story={story} size="sm" sourceIcons />

          {intro && <CardIntro intro={intro} className="mt-5 max-w-2xl text-lg leading-relaxed text-neutral-700 md:text-xl" />}
          <OngoingFoot overview={story.overview} color={colors} variant="full" markDate={story.datePublished} className="mt-6" />
        </div>
      </article>
    )
  }

  // === FEATURED variant ===
  if (variant === 'featured') {
    return (
      <article
        className={`group story-card-hover relative overflow-hidden rounded-lg border border-neutral-200 bg-white hover:shadow-xl hover:shadow-brand-100/50 transition-all duration-200 ${fullHeight ? 'flex h-full flex-col' : ''}`}
        style={hoverStyle}
      >
        <div className={`rounded-t-lg ${colors.dotBg}`} style={{ height: '4px' }} aria-hidden="true" />
        {Pattern && <Pattern opacity={fullHeight ? 0.2 : 0.12} />}
        {/* Stretched beside taller neighbors, the text sits at the card's foot and the pattern fills the space above, as on a cover */}
        <div className={`relative z-10 p-6 md:p-8 ${fullHeight ? 'mt-auto' : ''}`}>
          <div className="flex items-start justify-between gap-2">
            <Link to={`/stories/${story.slug}`} className={`block flex-1 min-w-0 ${FOCUS_RING} rounded`}>
              <StoryTitleLabel story={story} className="mb-1" ongoing={ongoingColor} />
              <CardHeadline
                story={story}
                className={`text-3xl md:text-4xl font-bold text-neutral-900 mb-2 group-hover:text-brand-800 transition-colors leading-tight ${readClass}`}
              />
            </Link>
            {story.slug && <BookmarkButton slug={story.slug} size="sm" hoverReveal className="shrink-0" />}
          </div>

          <SourceLine story={story} size="sm" sourceIcons />

          {intro && <CardIntro intro={intro} className="text-neutral-600 leading-relaxed mt-3" />}
          <OngoingFoot overview={story.overview} color={colors} variant="full" markDate={story.datePublished} className="mt-5" />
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
              <StoryTitleLabel story={story} className="mb-1" ongoing={ongoingColor} small />
              <CardHeadline story={story} className="text-lg font-bold text-neutral-900 mb-2 group-hover:text-brand-800 transition-colors leading-snug" />
            </Link>
            {story.slug && <BookmarkButton slug={story.slug} size="sm" hoverReveal className="shrink-0" />}
          </div>

          <SourceLine story={story} size="xs" sourceIcons />

          {intro && <CardIntro intro={intro} className="text-sm text-neutral-600 leading-relaxed mt-2" />}
          <OngoingFoot overview={story.overview} color={colors} variant="slim" className="mt-3" />
        </div>
      </article>
    )
  }

  // === COMPACT variant ===
  return (
    <article
      className={`group story-card-hover relative overflow-hidden border-l-4 ${colors.border} rounded-r-lg bg-white pl-4 pr-4 py-4 hover:shadow-md hover:shadow-brand-100/30 transition-all duration-200 ${fullHeight ? 'h-full' : ''}`}
      style={hoverStyle}
    >
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <Link to={`/stories/${story.slug}`} className={`block ${FOCUS_RING} rounded`}>
            <StoryTitleLabel story={story} className="mb-0.5" ongoing={ongoingColor} small />
            <CardHeadline
              story={story}
              className={`text-base font-bold text-neutral-900 mb-1.5 group-hover:text-brand-800 transition-colors leading-snug ${readClass}`}
            />
          </Link>
          {/* No intro on a compact card: the foot stays under the source line */}
          <SourceLine story={story} size="xs" sourceIcons />
          <OngoingFoot overview={story.overview} color={colors} variant="slim" className="mt-3" />
        </div>
        {story.slug && <BookmarkButton slug={story.slug} size="sm" hoverReveal className="shrink-0" />}
      </div>
    </article>
  )
}
