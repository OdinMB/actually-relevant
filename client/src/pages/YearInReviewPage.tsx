import { Link, useParams } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import { SEO, CommonOgTags } from '../lib/seo'
import { getCategoryColor } from '../lib/category-colors'
import { TEXT_LINK } from '../lib/control-classes'
import { loadStateOf, prerenderWaitProps } from '../lib/loadState'
import { buildBreadcrumbSchema, buildYearReviewSchema } from '../lib/structured-data'
import { type YearInReview, reviewYearOf, shownStories } from '../lib/yearInReview'
import { picksOf } from '../lib/yearPicks'
import { findingsOf } from '../lib/yearFindings'
import { bakedReviewKey, useYearInReview, type BakedReview } from '../hooks/useYearInReview'
import { BakedData } from '../lib/bakedData'
import { isPrerendering } from '../lib/renderComplete'
import { ISSUE_LINKS } from '../layouts/public/navLinks'
import StructuredData from '../components/StructuredData'
import LoadFailure from '../components/LoadFailure'
import SubscribeForm from '../components/SubscribeForm'
import PassItOn from '../components/PassItOn'
import YearFindings from '../components/YearFindings'
import YearHero, { type ContentsEntry } from '../components/year/YearHero'
import YearSpotlight from '../components/year/YearSpotlight'
import YearMonths from '../components/year/YearMonths'
import YearChapter from '../components/year/YearChapter'
import YearGoodNews from '../components/year/YearGoodNews'
import { YEAR_CONTAINER } from '../components/year/YearHeading'
import { PodcastCrossLink } from '../components/CrossLinks'
import { YearInReviewSkeleton } from '../components/skeletons'
import { AI_DISCLOSURE_COPY } from '../components/ai/aiDisclosureCopy'
import NotFoundPage from './NotFoundPage'

/*
 * `/year/:year`, the year in review (`.context/public-website.md`, "Year in review"): the year's top
 * stories, a fixed list for a year listed in lib/yearPicks.ts (2026: selected with AI help to the owner's
 * criteria, then reviewed and changed by the owner), else chosen by a rule over the
 * ratings (lib/yearInReview.ts), loaded from the public stories API and laid out as a magazine issue:
 * the opening, the story of the year, the good news, the year month by month, a chapter per issue area,
 * then (for a year with them, lib/yearFindings.ts) the findings and the signup. Below lg the opening is
 * only the h1, and its intro follows the story of the year (components/year/YearHero.tsx).
 * Only `/year/2026` is a static page (prerendered with its stories, which it also bakes in as data for
 * the app's first render, lib/bakedData.tsx; in the sitemap). A year before 2026, or a later one that is
 * not over yet, is the site's not-found page. Blocks below the first screen rise in as they scroll into
 * view (components/year/Reveal.tsx); the static HTML shows everything.
 */

/*
 * How the page says its stories were chosen: in the intro, after "Every story below was rated, picked
 * for publication and written up by AI.", and as the months' lead. A year with a list of picks
 * (lib/yearPicks.ts) says they were chosen with AI help and reviewed by the editor (the owner's words,
 * approved 2026-12-31; `.context/ai-transparency.md`, §3); a year the rule chooses says what the rule does.
 */
const RULE_COPY = {
  selection: 'This page lists the ones it rated highest.',
  // Every year's closing sentence; a year with picks was reviewed as a page, so there it names the daily stories
  noReview: "No editor reviews anything before it's published.",
  monthsLead: 'The highest-rated story of each month.',
}
const CURATED_COPY = {
  selection: "The ones on this page were chosen with AI help and reviewed by the site's editor.",
  noReview: "No editor reviews the site's daily stories before they're published.",
  monthsLead: 'One story a month.',
}

const selectionCopyOf = (year: number) => (picksOf(year) ? CURATED_COPY : RULE_COPY)

/** How the description opens: a year by rule lists what the AI rated highest; a year with picks, what was chosen. */
const describedStories = (year: number) =>
  picksOf(year) ? `The ${year} stories that mattered most for humanity` : `The ${year} stories an AI rated most important for humanity`

/** How many topic areas the page shows, as a word ("four" on this site); the site profile's topics. */
const AREA_COUNT = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][ISSUE_LINKS.length - 1] ?? String(ISSUE_LINKS.length)

function headOf(year: number) {
  return {
    name: `What Mattered for Humanity in ${year}`,
    title: `What Mattered for Humanity in ${year}: The Year in Review - ${SEO.siteName}`,
    description: `${describedStories(year)}: the year's highest-rated story, the top stories in ${AREA_COUNT} areas and the good news.`,
    url: `${SEO.siteUrl}/year/${year}`,
  }
}

/** The contents row's entries: each section the review shows, in the page's order. */
function contentsOf(review: YearInReview | null, hasFindings: boolean): ContentsEntry[] {
  if (!review || review.total === 0) return []
  const entries: ContentsEntry[] = []
  if (review.top) entries.push({ id: 'year-top', label: 'Story of the year' })
  if ((review.groups.uplifting ?? []).length > 0) entries.push({ id: 'year-good-news', label: 'The good news' })
  if (review.months.length > 0) entries.push({ id: 'year-months', label: 'Month by month' })
  for (const area of ISSUE_LINKS) {
    if ((review.groups[area.slug] ?? []).length > 0) entries.push({ id: `year-${area.slug}`, label: area.label, dotClass: getCategoryColor(area.slug).dotBg })
  }
  if (hasFindings) entries.push({ id: 'year-findings', label: 'The numbers' })
  return entries
}

/** Every section after the story of the year. */
function Stories({ review, year }: { review: YearInReview; year: number }) {
  if (review.total === 0) {
    return <p className={`${YEAR_CONTAINER} py-12 text-center text-neutral-500`}>No stories have been published in {year} yet.</p>
  }
  return (
    <>
      <YearGoodNews year={year} stories={review.groups.uplifting ?? []} />
      <YearMonths year={year} months={review.months} lead={selectionCopyOf(year).monthsLead} />
      {ISSUE_LINKS.map((area, i) => (
        <YearChapter key={area.slug} number={i + 1} area={area} stories={review.groups[area.slug] ?? []} />
      ))}
    </>
  )
}

/**
 * The page's intro: what the AI does, the year's count once it is known, and what is AI-made here. The
 * AI rated, picked and wrote up each story; which of them this page lists is an AI-assisted selection the
 * editor reviewed, or a fixed rule over its ratings, and the copy says which (`selectionCopyOf`).
 */
function Intro({ year, total }: { year: number; total: number | null }) {
  return (
    <>
      <p className="mb-4 max-w-2xl text-lg text-neutral-700 sm:text-xl">
        An AI reads the news every day from sources around the world and rates each story for how much it matters to humanity.
        {total != null && total > 0 && (
          <>
            {' '}
            In {year} it published {total.toLocaleString('en-US')} stories.
          </>
        )}
      </p>
      <p className="max-w-2xl text-neutral-600">
        Every story below was rated, picked for publication and written up by AI. {selectionCopyOf(year).selection} {selectionCopyOf(year).noReview}{' '}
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
  // Static, so shown while the stories load or fail too: after the stories, before the signup
  const findingsSection = findings && (
    <div className={`${YEAR_CONTAINER} mt-20 md:mt-28`}>
      <YearFindings findings={findings} />
    </div>
  )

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
      {review && isPrerendering() && <BakedData id={bakedReviewKey(year)} value={{ v: 2, at: query.dataUpdatedAt, review } satisfies BakedReview} />}

      <YearHero
        year={year}
        intro={<Intro year={year} total={review?.total ?? null} />}
        contents={contentsOf(review, findings != null)}
        // The story of the year: the opening places it, after the intro from lg and before it below
        lead={review && review.total > 0 && review.top ? <YearSpotlight year={year} story={review.top} /> : undefined}
      />

      {review ? (
        <Stories review={review} year={year} />
      ) : (
        <div className={YEAR_CONTAINER}>
          {state === 'loading' ? (
            // In the prerenderer the snapshot waits for the stories, so /year/2026's static HTML carries them
            <YearInReviewSkeleton {...prerenderWaitProps(query)} />
          ) : (
            <LoadFailure title="The stories couldn't load" headingLevel={2} query={query} className="py-8" />
          )}
        </div>
      )}

      {findingsSection}

      <section aria-labelledby="year-subscribe-heading" className="mx-auto mb-12 mt-20 max-w-4xl px-4 md:mb-20 md:mt-28">
        <div className="rounded-2xl border border-neutral-200 bg-neutral-50 px-5 py-8 sm:px-10 sm:py-10">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-700">Next year</p>
          <h2 id="year-subscribe-heading" className="mt-2 text-2xl font-bold leading-tight text-neutral-900 md:text-3xl">
            Get what matters in {year + 1}, once a week
          </h2>
          <div className="mt-5 max-w-md">
            <SubscribeForm hideHeading idPrefix="year-review" source="year_review" />
          </div>
          <PodcastCrossLink className="mt-6" />
          <PassItOn url={head.url} subject="this year in review" className="mt-3" />
        </div>
      </section>
    </>
  )
}
