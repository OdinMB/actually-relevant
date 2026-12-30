import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import type { PublicStory } from '@shared/types'
import { SEO, CommonOgTags } from '../lib/seo'
import { getCategoryColor } from '../lib/category-colors'
import { FOCUS_RING, TEXT_LINK } from '../lib/control-classes'
import { loadStateOf, prerenderWaitProps } from '../lib/loadState'
import { buildBreadcrumbSchema, buildYearReviewSchema } from '../lib/structured-data'
import { REVIEW_GROUPS, type YearInReview, reviewYearOf } from '../lib/yearInReview'
import { findingsOf } from '../lib/yearFindings'
import { bakedReviewKey, useYearInReview, type BakedReview } from '../hooks/useYearInReview'
import { BakedData } from '../lib/bakedData'
import { isPrerendering } from '../lib/renderComplete'
import { ISSUE_LINKS } from '../layouts/public/navLinks'
import StoryCard from '../components/StoryCard'
import StructuredData from '../components/StructuredData'
import LoadFailure from '../components/LoadFailure'
import SubscribeForm from '../components/SubscribeForm'
import PassItOn from '../components/PassItOn'
import YearFindings from '../components/YearFindings'
import { PodcastCrossLink } from '../components/CrossLinks'
import { YearInReviewSkeleton } from '../components/skeletons'
import { AI_DISCLOSURE_COPY } from '../components/ai/aiDisclosureCopy'
import { BRAND } from '../config'
import NotFoundPage from './NotFoundPage'

/*
 * `/year/:year`, the year in review (`.context/public-website.md`, "Year in review"): the year's
 * highest-rated stories, chosen on the client from the public stories API (lib/yearInReview.ts).
 * Only `/year/2026` is a static page (prerendered with its stories, which it also bakes in as data
 * for the app's first render, lib/bakedData.tsx; in the sitemap). A year before 2026, or a later one
 * that is not over yet, is the site's not-found page. A year with findings (lib/yearFindings.ts, 2026
 * only) adds their static section after the top story.
 */

const MORE_LINK = `shrink-0 text-sm text-brand-700 hover:text-brand-800 ${FOCUS_RING} rounded px-0.5`

/** How many topic areas the page shows, as a word ("four" on this site); the site profile's topics. */
const AREA_COUNT = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][ISSUE_LINKS.length - 1] ?? String(ISSUE_LINKS.length)

function headOf(year: number) {
  return {
    name: `What Mattered for Humanity in ${year}`,
    title: `What Mattered for Humanity in ${year}: The Year in Review - ${SEO.siteName}`,
    description: `The ${year} stories an AI rated most important for humanity: the year's highest-rated story, the top stories in ${AREA_COUNT} areas and the good news.`,
    url: `${SEO.siteUrl}/year/${year}`,
  }
}

/** Every story the page shows, each once, in the page's order: what the JSON-LD lists. */
function shownStories(review: YearInReview): PublicStory[] {
  const seen = new Map<string, PublicStory>()
  for (const story of [review.top, ...REVIEW_GROUPS.flatMap(group => review.groups[group.key] ?? [])]) {
    if (story && !seen.has(story.id)) seen.set(story.id, story)
  }
  return [...seen.values()]
}

/** An h2 section of story cards, with a link to more of its kind beside the heading. */
function StoryGroup({
  id,
  heading,
  dotClass,
  more,
  stories,
}: {
  id: string
  heading: string
  dotClass?: string
  more: { to: string; label: string }
  stories: PublicStory[]
}) {
  if (stories.length === 0) return null
  return (
    <section aria-labelledby={id} className="mt-12">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={id} className="flex items-center gap-2 text-2xl font-bold">
          {dotClass && <span className={`h-3 w-3 shrink-0 rounded-full ${dotClass}`} aria-hidden="true" />}
          {heading}
        </h2>
        <Link to={more.to} className={MORE_LINK}>
          {more.label} &rarr;
        </Link>
      </div>
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {stories.map(story => (
          <StoryCard key={story.id} story={story} variant="equal" />
        ))}
      </div>
    </section>
  )
}

/** `findings` is the year's static findings section, if it has one: after the top story, before the areas. */
function Stories({ review, year, findings }: { review: YearInReview; year: number; findings: ReactNode }) {
  if (review.total === 0) {
    return (
      <>
        <p className="py-8 text-center text-neutral-500">No stories have been published in {year} yet.</p>
        {findings}
      </>
    )
  }
  return (
    <>
      {review.top && (
        <section aria-labelledby="year-top-heading" className="mt-10">
          <h2 id="year-top-heading" className="section-heading">
            The highest-rated story of the year
          </h2>
          <StoryCard story={review.top} variant="horizontal" />
        </section>
      )}
      {findings}
      {ISSUE_LINKS.map(area => (
        <StoryGroup
          key={area.slug}
          id={`year-${area.slug}-heading`}
          heading={area.label}
          dotClass={getCategoryColor(area.slug).dotBg}
          more={{ to: area.href, label: `More in ${area.label}` }}
          stories={review.groups[area.slug] ?? []}
        />
      ))}
      <StoryGroup
        id="year-good-news-heading"
        heading={`The good news of ${year}`}
        more={{ to: '/uplifting', label: `More in ${BRAND.upliftingEdition}` }}
        stories={review.groups.uplifting ?? []}
      />
    </>
  )
}

/**
 * The page's intro: what the AI does, the year's count once it is known, and what is AI-made here. The
 * AI rated, picked and wrote up each story; which of them this page lists is a fixed rule over its
 * ratings, so the copy says "lists the ones it rated highest", not that AI selected them.
 */
function Intro({ year, total }: { year: number; total: number | null }) {
  return (
    <>
      <p className="page-intro !mb-4">
        An AI reads the news every day from sources around the world and rates each story for how much it matters to humanity.
        {total != null && total > 0 && (
          <>
            {' '}
            In {year} it published {total.toLocaleString('en-US')} stories.
          </>
        )}
      </p>
      <p className="mx-auto max-w-2xl text-center text-neutral-600">
        Every story below was rated, picked for publication and written up by AI. This page lists the ones it rated highest. No editor reviews anything before
        it&apos;s published.{' '}
        <Link to={AI_DISCLOSURE_COPY.howItWorksHref} className={TEXT_LINK}>
          {AI_DISCLOSURE_COPY.howItWorksLinkText}
        </Link>
      </p>
    </>
  )
}

export default function YearInReviewPage() {
  const { year: yearParam } = useParams<{ year: string }>()
  const year = reviewYearOf(yearParam)
  const query = useYearInReview(year)

  if (year == null) return <NotFoundPage />

  const head = headOf(year)
  const state = loadStateOf(query)
  const review = state === 'ready' ? (query.data ?? null) : null
  const findings = findingsOf(year)
  const findingsSection = findings && <YearFindings findings={findings} />

  return (
    <>
      <Helmet>
        <title>{head.title}</title>
        <meta name="description" content={head.description.slice(0, 160)} />
        <link rel="canonical" href={head.url} />
        <meta property="og:title" content={head.title} />
        <meta property="og:description" content={head.description.slice(0, 200)} />
        <meta property="og:type" content="website" />
        <meta property="og:url" content={head.url} />
        {CommonOgTags({})}
      </Helmet>
      <StructuredData data={buildBreadcrumbSchema([{ name: 'Home', url: SEO.siteUrl }, { name: `${year} in review` }])} />
      {review && <StructuredData data={buildYearReviewSchema({ year, name: head.name, description: head.description }, shownStories(review))} />}
      {/* The static page carries the review as data too, so a visitor's first render shows these stories, not a skeleton */}
      {review && isPrerendering() && <BakedData id={bakedReviewKey(year)} value={{ v: 1, at: query.dataUpdatedAt, review } satisfies BakedReview} />}

      <div className="page-section-wide">
        <h1 className="page-title">What mattered for humanity in {year}</h1>
        <Intro year={year} total={review?.total ?? null} />

        {review ? (
          <Stories review={review} year={year} findings={findingsSection} />
        ) : (
          <>
            {state === 'loading' ? (
              // In the prerenderer the snapshot waits for the stories, so /year/2026's static HTML carries them
              <YearInReviewSkeleton {...prerenderWaitProps(query)} />
            ) : (
              <LoadFailure title="The stories couldn't load" headingLevel={2} query={query} className="py-8" />
            )}
            {/* Static, so shown while the stories load or fail too */}
            {findingsSection}
          </>
        )}

        <section aria-labelledby="year-subscribe-heading" className="mt-16 border-t border-neutral-200 pt-10">
          <h2 id="year-subscribe-heading" className="section-heading">
            Get what matters in {year + 1}, once a week
          </h2>
          <div className="max-w-md">
            <SubscribeForm hideHeading idPrefix="year-review" source="year_review" />
          </div>
          <PodcastCrossLink className="mt-6" />
          <PassItOn url={head.url} subject="this year in review" className="mt-3" />
        </section>
      </div>
    </>
  )
}
