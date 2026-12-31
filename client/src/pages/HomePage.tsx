import { Helmet } from 'react-helmet-async'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useHomepageData } from '../hooks/useHomepageData'
import StoryCard from '../components/StoryCard'
import PullQuote, { getQuoteVariant } from '../components/PullQuote'
import { HeroSkeleton, IssueSectionSkeleton } from '../components/skeletons'
import LoadFailure from '../components/LoadFailure'
import { loadStateOf } from '../lib/loadState'
import type { PublicIssue } from '../lib/api'
import type { PublicStory } from '@shared/types'
import { MoreOngoingList } from '../components/overview/MoreOngoingList'
import { OngoingFoot } from '../components/overview/OngoingLink'
import { CardSources } from '../components/research/CardSources'
import { homepageOngoingBlock, type HomepageOngoingBlock } from '../lib/ongoing-blocks'
import { getCategoryColor, sectionSlugOf } from '../lib/category-colors'
import { getCategoryPattern } from '../lib/category-patterns'
import { parsePoints, stripPrefix, limitSentences } from '../lib/parse-points'
import { markdownToPlainText } from '../lib/plainText'
import { formatDate } from '../lib/format'
import { getHeadline, headlineField } from '../lib/title-label'
import StoryTitleLabel from '../components/StoryTitleLabel'
import AiText from '../components/ai/AiText'
import { quoteAttributionLine } from '../components/ai/aiDisclosureCopy'
import { SEO, CommonOgTags } from '../lib/seo'
import { buildWebSiteSchema, buildOrganizationSchema, toJsonLd } from '../lib/structured-data'
import SupportBanner from '../components/SupportBanner'
import YearReviewBanner from '../components/year/YearReviewBanner'
import NewsletterBanner, { NewsletterButton } from '../components/NewsletterBanner'
import { isUpliftingPath, usePositivity, withMix } from '../contexts/PositivityContext'
import { NEWSLETTER_PITCH, NEWSLETTER_TERMS } from '../config'
import { mixHomepageSections, pickHero } from '../lib/mix-stories'
import { TEXT_LINK } from '../lib/control-classes'
import { hideIfBroken, hideOnError } from '../lib/decorativeImage'
import { TOPIC_SLUGS } from '../siteProfile'

// ---------------------------------------------------------------------------
// Hero
// ---------------------------------------------------------------------------

/** 1 where the feed's top headings are the page's h1; 2 under a page's own h1 (UpliftingPage's intro). */
export type FeedHeadingLevel = 1 | 2

const HEADING_TAGS = { 1: 'h1', 2: 'h2' } as const

function HeroSection({ story, headingLevel }: { story: PublicStory; headingLevel: FeedHeadingLevel }) {
  // A sub-area's story takes its section's pattern, as its card does
  const section = sectionSlugOf(story.issue ?? story.feed?.issue)
  const Pattern = getCategoryPattern(section)
  const dateStr = story.datePublished ? formatDate(story.datePublished) : null
  const Heading = HEADING_TAGS[headingLevel]

  return (
    <section className="hero-section">
      {Pattern && <Pattern opacity={0.2} />}
      <div className="hero-section-inner">
        {/* AI-written text is marked by the API field it comes from, as on the story page; the title label marks itself */}
        <StoryTitleLabel story={story} className="mb-2" ongoing={story.overview ? getCategoryColor(section) : null} />
        <AiText as={Heading} className="text-3xl md:text-5xl font-bold font-nexa text-neutral-900 mb-4 leading-tight" field={headlineField(story)}>
          <Link to={`/stories/${story.slug}`} className="hover:text-brand-800 transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 rounded">
            {getHeadline(story)}
          </Link>
        </AiText>

        {/* The source line as on the large cards: outlet, date, and a researched story's extra sources with their icons */}
        <div className="flex flex-wrap items-center gap-x-1 text-sm text-neutral-500 mb-6">
          <span>
            <a
              href={story.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-neutral-600 hover:text-neutral-700 transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 rounded"
            >
              {story.feed.displayTitle || story.feed.title}
              <span className="sr-only"> (opens in new tab)</span>
            </a>
            {dateStr && <> · {dateStr}</>}
          </span>
          <CardSources slug={story.slug} sources={story.sources} icons />
        </div>

        {story.relevanceReasons && parsePoints(story.relevanceReasons)[0] ? (
          <AiText as="p" className="text-lg text-neutral-600 leading-relaxed max-w-2xl" field="relevanceReasons">
            {limitSentences(stripPrefix(markdownToPlainText(parsePoints(story.relevanceReasons)[0]!)), 2)}
          </AiText>
        ) : story.quote ? (
          <AiText as="blockquote" className="decorative-quote max-w-2xl" field="quote quoteAttribution">
            {/* No italic class here — avoids loading Roboto-Italic in critical path */}
            <p className="text-lg md:text-xl text-neutral-700 leading-relaxed">&ldquo;{story.quote}&rdquo;</p>
            <p className="text-xs text-neutral-500 mt-1">{quoteAttributionLine(story.quoteAttribution)}</p>
          </AiText>
        ) : story.summary ? (
          <AiText as="p" className="text-lg text-neutral-600 leading-relaxed max-w-2xl" field="summary">
            {story.summary}
          </AiText>
        ) : null}
        {/* The ongoing story it belongs to, below the intro, the featured card's full foot (the owner, 2026-12-04) */}
        <OngoingFoot overview={story.overview} color={getCategoryColor(section)} variant="full" markDate={story.datePublished} className="mt-5 max-w-xl" />
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------
// Section heading with rules
// ---------------------------------------------------------------------------

function RuledHeading({ issue }: { issue: PublicIssue }) {
  const colors = getCategoryColor(issue.slug)

  return (
    <div className="relative z-20 mb-5">
      <div className="flex items-center justify-center gap-4 text-neutral-600">
        <span className="hidden md:block flex-1 border-t border-neutral-200" aria-hidden="true" />
        <Link
          to={`/issues/${issue.slug}`}
          className="flex items-center gap-2 hover:text-neutral-800 transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 rounded px-0.5"
        >
          <span className={`w-2.5 h-2.5 rounded-full ${colors.dotBg} shrink-0`} aria-hidden="true" />
          <h2 className="text-lg font-bold uppercase tracking-wider md:text-xl">{issue.name}</h2>
        </Link>
        <span className="hidden md:block flex-1 border-t border-neutral-200" aria-hidden="true" />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Issue section with rotating layouts
// ---------------------------------------------------------------------------

type LayoutVariant = 'A' | 'B' | 'C'

/**
 * How many of a section's stories each layout shows (A and B: the lead card and three compacts; C: three
 * columns and three compacts). The "More ongoing" list leaves out only developments of stories shown, not
 * of those the layout cuts.
 */
const SHOWN_IN_LAYOUT: Record<LayoutVariant, number> = { A: 4, B: 4, C: 6 }

function IssueSection({
  issue,
  stories,
  quoteStories,
  layout,
  divider,
  quoteVariantIndex,
  flushTop = false,
  ongoing = null,
}: {
  issue: PublicIssue
  /** What the section shows, the hero already taken out (`mixHomepageSections`) */
  stories: PublicStory[]
  /**
   * Its ongoing block (`homepageOngoingBlock`): the "More ongoing" list under the section's grid; null, none
   */
  ongoing?: HomepageOngoingBlock | null
  /** What the pull quote below the section is drawn from */
  quoteStories: PublicStory[]
  layout: LayoutVariant
  divider?: 'quote' | 'diamond' | 'none'
  quoteVariantIndex?: number
  /** No top margin: the space above it is already there (the first section, under NewsletterSlot) */
  flushTop?: boolean
}) {
  const [featured, ...rest] = stories
  if (!featured) return null
  const colors = getCategoryColor(issue.slug)
  const compacts = 3

  return (
    <>
      <section className={`relative mb-6 ${flushTop ? '' : 'mt-14 md:mt-28'}`}>
        {/* Pre-rendered PNG to avoid Chromium inline-SVG compositing bug */}
        <div className="absolute -left-12 top-0 -translate-y-[40%] z-10 pointer-events-none select-none hidden md:block w-[200px] h-[200px]">
          <img src={`/illustrations/${issue.slug}.png`} alt="" className="opacity-[0.18] w-full h-full" ref={hideIfBroken} onError={hideOnError} />
        </div>

        <RuledHeading issue={issue} />

        <div className="relative">
          {/* Layout A: 2+3 grid (featured left, compacts right) */}
          {layout === 'A' && (
            <div className="grid gap-5 md:grid-cols-3">
              <div className="md:col-span-2">
                <StoryCard story={featured} variant="featured" />
              </div>
              {rest.length > 0 && (
                <div className="space-y-3">
                  {rest.slice(0, compacts).map(story => (
                    <StoryCard key={story.id} story={story} variant="compact" />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Layout B: Full-width horizontal card + compact row below */}
          {layout === 'B' && (
            <div className="space-y-5">
              <StoryCard story={featured} variant="horizontal" />
              {rest.length > 0 && (
                <div className="grid gap-5 md:grid-cols-3">
                  {rest.slice(0, compacts).map(story => (
                    <StoryCard key={story.id} story={story} variant="compact" />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Layout C: Three equal columns + compact remainder */}
          {layout === 'C' && (
            <div className="space-y-5">
              <div className="grid gap-5 md:grid-cols-3">
                {stories.slice(0, 3).map(story => (
                  <StoryCard key={story.id} story={story} variant="equal" />
                ))}
              </div>
              {stories.length > 3 && (
                <div className="grid gap-5 md:grid-cols-3">
                  {stories.slice(3, 3 + compacts).map(story => (
                    <StoryCard key={story.id} story={story} variant="compact" />
                  ))}
                </div>
              )}
            </div>
          )}

          {ongoing && <MoreOngoingList ongoing={ongoing.more} total={ongoing.total} sectionName={issue.name} color={colors} />}
        </div>
      </section>

      {/* Section divider */}
      {divider === 'quote' && <QuoteDivider stories={quoteStories} variantIndex={quoteVariantIndex ?? 0} />}
      {divider === 'diamond' && <hr className="section-divider" />}
    </>
  )
}

// ---------------------------------------------------------------------------
// Quote divider using the new PullQuote component
// ---------------------------------------------------------------------------

function QuoteDivider({ stories, variantIndex }: { stories: PublicStory[]; variantIndex: number }) {
  const storyWithQuote = stories.find(s => s.quote)
  if (!storyWithQuote) return null

  return <PullQuote story={storyWithQuote} variant={getQuoteVariant(variantIndex)} />
}

// ---------------------------------------------------------------------------
// The newsletter button, above the first section
// ---------------------------------------------------------------------------

/**
 * "Get the newsletter" under the hero, opening the signup dialog: one button, centered, and one line
 * under it saying what the newsletter is, in the place of the first section's top margin
 * (`flushTop`), so the page keeps its spacing. No issue link (owner, 2026-12-09). The line names no
 * edition, inside Actually Uplifting too: whether a signup can choose one is in a form token's
 * answer, and the home page asks for none (the dialog's form does, once opened). Its height holds
 * the line on two lines on a phone (measured: 120px there, 112px from `md` on one line).
 */
function NewsletterSlot() {
  return (
    <div data-testid="newsletter-slot" className="flex min-h-[7.5rem] flex-col items-center justify-center gap-2 px-4 pb-6 pt-2 text-center md:min-h-28">
      <NewsletterButton describedBy="newsletter-slot-pitch" />
      <p id="newsletter-slot-pitch" className="text-sm text-neutral-600">
        {NEWSLETTER_PITCH}. {NEWSLETTER_TERMS}.
      </p>
    </div>
  )
}

// ---------------------------------------------------------------------------
// A mix with no stories
// ---------------------------------------------------------------------------

/**
 * Stories are published, but the mix the reader chose shows none of them (at "Only uplifting",
 * when no issue has an uplifting story). One link back to the balanced mix, which keeps the
 * address's other parameters and, like the slider, replaces the history entry; on the edition's
 * landing page it goes to the homepage as a new entry, as the row's and the intro's links do.
 */
function MixHasNoStories() {
  const [searchParams] = useSearchParams()
  const onLandingPage = isUpliftingPath(useLocation().pathname)

  return (
    <p role="status" className="text-center text-neutral-500 py-12">
      This mix of news has no stories right now.{' '}
      <Link to={`/?${withMix(searchParams, 50)}`} replace={!onLandingPage} preventScrollReset={!onLandingPage} className={TEXT_LINK}>
        Show the balanced mix
      </Link>
    </p>
  )
}

// ---------------------------------------------------------------------------
// Home page
// ---------------------------------------------------------------------------

/** The homepage's sections: the site profile's topics, in its order. */
const ISSUE_ORDER = TOPIC_SLUGS

const LAYOUTS: LayoutVariant[] = ['A', 'B', 'C']

export default function HomePage() {
  return (
    <>
      <Helmet>
        <title>{SEO.defaultTitle}</title>
        <meta name="description" content={SEO.defaultDescription} />
        <meta property="og:title" content={SEO.defaultTitle} />
        <meta property="og:description" content={SEO.defaultDescription} />
        <meta property="og:type" content="website" />
        <meta property="og:url" content={`${SEO.siteUrl}/`} />
        {CommonOgTags({})}
        <script type="application/ld+json">{toJsonLd(buildWebSiteSchema())}</script>
        <script type="application/ld+json">{toJsonLd(buildOrganizationSchema())}</script>
      </Helmet>

      {/* Above the feed until the end of January 2027 (public-website.md, "Year in review") */}
      <YearReviewBanner />
      <HomeStories />
    </>
  )
}

/**
 * The homepage feed at the dial's mix: the hero, the issue sections with their banners, and what the
 * page says while it loads, when it fails and when the mix has no stories. `headingLevel` is the
 * level of its top headings (the hero headline, the loading and failure headings): 2 on a page that
 * has an h1 of its own above the feed, so the page keeps exactly one.
 */
export function HomeStories({ headingLevel = 1 }: { headingLevel?: FeedHeadingLevel }) {
  const { positivity } = usePositivity()
  // Single API call — both emotion buckets per issue, mixed client-side
  const homepageQuery = useHomepageData()
  const loadState = loadStateOf(homepageQuery)
  const isLoading = loadState === 'loading'
  const data = homepageQuery.data

  const issues = data?.issues ?? []
  const storiesByIssueBuckets = data?.storiesByIssue ?? {}

  // Pick hero client-side from the issue buckets based on positivity
  const heroStory = pickHero(storiesByIssueBuckets, positivity)

  const sortedIssues = [...issues].filter(i => ISSUE_ORDER.includes(i.slug)).sort((a, b) => ISSUE_ORDER.indexOf(a.slug) - ISSUE_ORDER.indexOf(b.slug))
  // Only the sections this mix gives stories; layouts, dividers and banners count these
  const sections = mixHomepageSections(sortedIssues, storiesByIssueBuckets, 7, positivity, heroStory?.id ?? null)
  const showsStories = heroStory !== null || sections.length > 0
  // The ongoing blocks' "busiest" and their strips count by the reader's clock
  const now = new Date()
  // "No stories published yet" only when the API answered with none, never when it did not answer
  const hasPublishedStories = sortedIssues.some(issue => {
    const buckets = storiesByIssueBuckets[issue.slug]
    return !!buckets && buckets.uplifting.length + buckets.calm.length + buckets.negative.length > 0
  })

  let quoteIdx = 0

  return (
    <>
      {/* Hero — show skeleton while loading */}
      {isLoading ? <HeroSkeleton headingLevel={headingLevel} /> : heroStory ? <HeroSection story={heroStory} headingLevel={headingLevel} /> : null}

      {/* Issue sections with rotating layouts */}
      <div className="page-section-wide md:-mt-14 min-h-screen">
        {isLoading ? (
          // Show skeleton sections while data loads
          <>
            <IssueSectionSkeleton layout="A" />
            <IssueSectionSkeleton layout="B" />
            <IssueSectionSkeleton layout="C" />
            <IssueSectionSkeleton layout="A" />
          </>
        ) : loadState !== 'ready' ? (
          <LoadFailure title="The stories couldn't load" headingLevel={headingLevel} query={homepageQuery} className="py-12" />
        ) : showsStories ? (
          <>
            <NewsletterSlot />
            {sections
              .map(({ issue, mixed, stories }, idx) => {
                const layout = LAYOUTS[idx % LAYOUTS.length]!
                const isLast = idx === sections.length - 1
                const divider: 'quote' | 'diamond' | 'none' = isLast ? 'none' : idx % 2 === 0 ? 'quote' : 'none'

                const currentQuoteIdx = divider === 'quote' ? quoteIdx++ : 0

                return (
                  <IssueSection
                    key={issue.id}
                    issue={issue}
                    stories={stories}
                    quoteStories={mixed}
                    layout={layout}
                    divider={divider}
                    quoteVariantIndex={currentQuoteIdx}
                    flushTop={idx === 0}
                    ongoing={homepageOngoingBlock(
                      data?.ongoing,
                      issue.slug,
                      stories.slice(0, SHOWN_IN_LAYOUT[layout]),
                      positivity,
                      heroStory?.overview?.slug ?? null,
                      now,
                    )}
                  />
                )
              })
              .reduce<React.ReactNode[]>((acc, section, idx) => {
                acc.push(section)
                // Support banner after the 2nd issue section
                if (idx === 1) {
                  acc.push(<SupportBanner key="support-banner" />)
                }
                // Newsletter banner after the 3rd, well apart from the newsletter button above the
                // 1st section, so the page doesn't ask to subscribe twice in a row
                if (idx === 2) {
                  acc.push(<NewsletterBanner key="newsletter-banner" />)
                }
                return acc
              }, [])}
          </>
        ) : hasPublishedStories ? (
          <MixHasNoStories />
        ) : (
          <p className="text-center text-neutral-500 py-12">No stories published yet. Check back soon.</p>
        )}
      </div>
    </>
  )
}
