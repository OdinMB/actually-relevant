import { useEffect, useMemo, useRef } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import type { ContextBoxView } from '@shared/types'
import { usePublicStory, useStoryAppearances, useStoryContext, useStoryTimeline } from '../hooks/usePublicStories'
import { sectionColor } from '../lib/category-colors'
import { cutAtWord, markdownToPlainText } from '../lib/plainText'
import { getTitleLabel, getHeadline, headlineField } from '../lib/title-label'
import { markAsRead } from '../lib/reading-history'
import BookmarkButton from '../components/BookmarkButton'
import ShareButtons from '../components/ShareButtons'
import { useFeedback } from '../components/FeedbackProvider'
import { StoryProductButtons } from '../components/CrossLinks'
import InlineSignup from '../components/InlineSignup'
import { NEWSLETTER_PITCH } from '../config'
import StoryAppearances from '../components/StoryAppearances'
import RelatedStories from '../components/RelatedStories'
import AlsoCoveredBy from '../components/AlsoCoveredBy'
import AiText from '../components/ai/AiText'
import { MetaSeparator, StoryMetaRow } from '../components/story/StoryMetaRow'
import { OngoingCallout } from '../components/overview/OngoingLink'
import { OngoingTimeline } from '../components/overview/OngoingTimeline'
import { StoryBody } from '../components/story/StoryBody'
import { StoryGlossary } from '../components/glossary/GlossaryEntry'
import { useStoryGlossary } from '../hooks/usePublicGlossary'
import { ContextNote } from '../components/context/ContextNote'
import { StoryContext } from '../components/context/StoryContext'
import { hasNotes, placeContext, placeCounts } from '../components/context/contextPlaces'
import { useNoteStacking } from '../components/context/noteStacking'
import { StoryPageSkeleton } from '../components/skeletons'
import LoadFailure from '../components/LoadFailure'
import { loadStateOf } from '../lib/loadState'
import { SEO, CommonOgTags } from '../lib/seo'
import { storyOgImageUrl } from '../lib/api'
import { buildArticleSchema, buildBreadcrumbSchema, lastUpdated, toJsonLd } from '../lib/structured-data'
import { FOCUS_RING, TEXT_LINK } from '../lib/control-classes'

/** The links under Related Stories: a 24px box each (WCAG 2.5.8), not underlined since they stand alone. */
const KEEP_READING_LINK = `inline-flex items-center min-h-6 text-brand-700 hover:text-brand-800 ${FOCUS_RING} rounded px-1`

/**
 * A story's page: the header (headline, metadata row with the actions, "Also covered by"), the
 * body, and where the reader goes next. The single-source and researched formats differ only in
 * `StoryMetaRow` and `StoryBody`, and in which of "Also covered by" and the Sources list shows.
 * A story with context cards gets them in the body: notes beside the text, the rest under More context.
 */
export default function StoryPage() {
  const { slug } = useParams<{ slug: string }>()
  const navigate = useNavigate()
  const { openFeedback } = useFeedback()
  const storyQuery = usePublicStory(slug || '')
  const story = storyQuery.data
  // Never prerendered: the real states always show (lib/loadState.ts)
  const loadState = loadStateOf(storyQuery, false)
  // The issue and episode the story was in, for the cards at the end; by the address's slug, so also alongside the story
  const appearances = useStoryAppearances(slug).data
  // Its context cards, alongside the story too; the skeleton waits for them so they never shift the text
  const contextQuery = useStoryContext(slug)
  const context = contextQuery.data
  // The compact timeline of its ongoing story, alongside too, waited for like the context
  const timelineQuery = useStoryTimeline(slug)
  const timeline = timelineQuery.data?.timeline ?? null
  // Its glossary entries, after the body; not waited for, since they sit below the text and never shift it
  const glossary = useStoryGlossary(slug).data?.entries
  const placed = useMemo(() => (story && context ? placeContext(context.boxes, placeCounts(story, story.research ?? null)) : null), [story, context])
  const noted = placed !== null && hasNotes(placed)
  const bodyRef = useRef<HTMLDivElement>(null)
  useNoteStacking(bodyRef, noted, placed)

  // Redirect to primary story's URL if this slug was a non-primary cluster member
  useEffect(() => {
    if (story?.slug && slug && story.slug !== slug) {
      navigate(`/stories/${story.slug}`, { replace: true })
    }
  }, [story, slug, navigate])

  // Track reading history
  useEffect(() => {
    if (slug && story) markAsRead(slug)
  }, [slug, story])

  // A failed context or timeline request settles too: the page then shows without context, the plain callout for the timeline, and no error
  if (loadState === 'loading' || (loadState === 'ready' && (contextQuery.isLoading || timelineQuery.isLoading))) {
    return <StoryPageSkeleton />
  }

  const backHome = (
    <Link to="/" className={`text-brand-700 hover:text-brand-800 font-normal ${FOCUS_RING} rounded px-1`}>
      &larr; Back to home
    </Link>
  )

  if (loadState === 'failed') {
    return (
      <LoadFailure title="This story couldn't load" query={storyQuery} className="page-section">
        {backHome}
      </LoadFailure>
    )
  }

  if (!story) {
    return (
      <div className="page-section text-center">
        {/* The address answers 200 (a removed story included), so the view itself keeps search engines away */}
        <Helmet>
          <meta name="robots" content="noindex" />
        </Helmet>
        <h1 className="page-title">Story Not Found</h1>
        <p className="text-neutral-500 mb-6">This story may have been removed or is not yet published.</p>
        {backHome}
      </div>
    )
  }

  const titleLabel = getTitleLabel(story)
  const headline = getHeadline(story)
  const displayTitle = titleLabel ? `${titleLabel}: ${headline}` : headline

  // Previews and share text cannot render Markdown; the server builds the same description for crawlers
  const description = markdownToPlainText(story.summary ?? '') || displayTitle
  const shareDescription = markdownToPlainText(story.marketingBlurb ?? '') || description
  const issueSlug = story.issue?.slug ?? story.feed?.issue?.slug ?? 'general-news'
  const issueName = story.issue?.name ?? story.feed?.issue?.name ?? 'News'
  // A sub-area's story takes its section's color
  const colors = sectionColor(story.issue ?? story.feed?.issue)
  // The cited version, when the story has one and it could be served; the label keys on `researched` instead
  const research = story.research ?? null
  // The Updates show with the researched version they changed; the newest one's day is the page's modified date
  const updates = research ? (story.updates ?? []) : []
  const modified = lastUpdated(updates)
  // The story's own address: its canonical, og:url and share link, as the backend's preview names it
  const url = `${SEO.siteUrl}/stories/${story.slug}`
  // Story context: notes beside their paragraph or point, the rest under More context (.context/public-website.md)
  const contextSources = new Map((context?.sources ?? []).map(source => [source.id, source]))
  const note = (inPoint: boolean) => (box: ContextBoxView | undefined) =>
    box && <ContextNote key={box.id} box={box} sources={contextSources} colors={colors} inPoint={inPoint} />
  // From lg up a story with notes leaves room on its right for them; the header moves with the body
  const column = noted ? ' story-column-noted' : ''

  return (
    <>
      <Helmet>
        <title>
          {displayTitle} - {SEO.siteName}
        </title>
        <meta name="description" content={cutAtWord(description, 160)} />
        <link rel="canonical" href={url} />
        <meta name="author" content={`RelevanceAI by ${SEO.siteName}`} />
        <meta property="og:title" content={displayTitle} />
        <meta property="og:description" content={cutAtWord(description, 200)} />
        <meta property="og:type" content="article" />
        <meta property="og:url" content={url} />
        <meta property="article:author" content={`RelevanceAI by ${SEO.siteName}`} />
        {story.datePublished && <meta property="article:published_time" content={story.datePublished} />}
        {modified && <meta property="article:modified_time" content={modified} />}
        {/* The story's own preview image; the server injects the same tags for crawlers (.context/seo.md) */}
        {CommonOgTags({ image: storyOgImageUrl(story.slug) })}
        <script type="application/ld+json">{toJsonLd(buildArticleSchema(story, updates))}</script>
        <script type="application/ld+json">
          {toJsonLd(
            buildBreadcrumbSchema([{ name: 'Home', url: SEO.siteUrl }, { name: issueName, url: `${SEO.siteUrl}/issues/${issueSlug}` }, { name: displayTitle }]),
          )}
        </script>
      </Helmet>

      <article>
        {/* Article header with category accent */}
        <header className="border-b border-neutral-100 pb-8 mb-8">
          <div className={`page-section !pb-0 !mb-0${column}`}>
            {/* No issue link above the title (owner, 2026-11-03): the issue is linked at the end, "More in {issue}" */}
            {/* Title. AiText marks AI-written text by API field name (.context/ai-transparency.md). */}
            {titleLabel && (
              <AiText className="block text-xs font-bold uppercase tracking-widest text-neutral-500 mb-3" field="titleLabel">
                {titleLabel}
              </AiText>
            )}
            {/* Without an AI title the headline falls back to the source's own, which is not AI text */}
            <AiText as="h1" className="text-3xl md:text-4xl lg:text-5xl font-bold mb-5 leading-tight" field={headlineField(story)}>
              {headline}
            </AiText>

            {/* Metadata + share. The "|" separators are visual only (aria-hidden, or alt text '' on a phone's ::before), so screen readers don't read them out */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-neutral-500">
              <StoryMetaRow story={story} research={research} />
              {story.slug && (
                <>
                  {/* Phones: the actions take a line of their own as 44px tap targets, the first icon
                      level with the text above, so no separator leads into them */}
                  <MetaSeparator />
                  <span className="inline-flex flex-wrap items-center gap-x-3 max-md:basis-full max-md:-ml-3.5 max-md:gap-x-0.5">
                    <BookmarkButton slug={story.slug} size="sm" placement="row" />
                    <MetaSeparator />
                    <span className="inline-flex flex-wrap items-center gap-0.5">
                      <ShareButtons url={url} title={displayTitle} description={shareDescription} />
                    </span>
                  </span>
                </>
              )}
            </div>

            {/* Also covered by — cluster sources; a researched story's Sources list takes it over */}
            {story.slug && !research && <AlsoCoveredBy slug={story.slug} />}

            {/* The public ongoing story it belongs to, in its issue's color: its compact timeline, or the plain
                callout when that could not load; both absent while overviews are switched off */}
            {timeline ? (
              <OngoingTimeline timeline={timeline} accent={colors.hex} activity={story.overview?.activity} markDate={story.datePublished} className="mt-6" />
            ) : (
              <OngoingCallout overview={story.overview} accent={colors.hex} className="mt-6" />
            )}
          </div>
        </header>

        <div ref={bodyRef} className={`page-section !pt-0${column}`}>
          <StoryBody
            story={story}
            research={research}
            colors={colors}
            paragraphNotes={placed?.paragraphNotes.map(note(false))}
            pointNotes={placed?.pointNotes.map(note(true))}
            context={placed && <StoryContext boxes={placed.section} sources={contextSources} colors={colors} wide={noted} />}
            afterReasons={<InlineSignup heading={NEWSLETTER_PITCH} idPrefix="story-signup" source="story_inline" className="mb-10" />}
            updates={updates}
          />

          {/* Report an error: a note on the analysis above, so it sits right under it, small and to the side */}
          <p className="text-sm text-neutral-600 text-right">
            Spotted a mistake?{' '}
            <button type="button" onClick={() => openFeedback({ id: story.id, title: displayTitle })} className={TEXT_LINK}>
              Report an error
            </button>
          </p>

          {/* The terms the story uses that a reader may not know, each checked against its own sources */}
          <StoryGlossary entries={glossary} className="mt-10" />

          {/* The issue and episode this story was in */}
          <StoryAppearances appearances={appearances} className="mt-6" />

          {/* Keep reading: related stories, then the topic and a search for similar ones */}
          {story.slug && <RelatedStories slug={story.slug} />}
          <div className="mt-6 flex flex-wrap justify-center gap-x-8 gap-y-2 text-sm">
            <Link to={`/issues/${issueSlug}`} className={KEEP_READING_LINK}>
              More in {issueName} &rarr;
            </Link>
            <Link to={`/search?q=${encodeURIComponent(headline)}`} className={KEEP_READING_LINK}>
              Find similar stories &rarr;
            </Link>
          </div>

          {/* Where the reader finishes: the two weekly products */}
          <StoryProductButtons className="mt-12" />
        </div>
      </article>
    </>
  )
}
