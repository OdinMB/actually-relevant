import { useEffect, useRef } from 'react'
import { useParams, Link, useSearchParams } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import { API_BASE, topicOgImage } from '../lib/api'
import { usePublicIssue } from '../hooks/usePublicIssues'
import { useIssueStories } from '../hooks/usePublicStories'
import { usePageTurn } from '../hooks/usePageTurn'
import { usePublicOverviews } from '../hooks/usePublicOverviews'
import { sectionColor, sectionSlugOf } from '../lib/category-colors'
import { FOCUS_RING } from '../lib/control-classes'
import { issueOngoingBlock } from '../lib/ongoing-blocks'
import StoryCard from '../components/StoryCard'
import { IssueOngoingBlock } from '../components/overview/IssueOngoingBlock'
import PullQuote, { getQuoteVariant } from '../components/PullQuote'
import Pagination from '../components/Pagination'
import { IssuePageSkeleton, IssueStoriesSkeleton } from '../components/skeletons'
import LoadFailure from '../components/LoadFailure'
import { loadStateOf, prerenderWaitProps } from '../lib/loadState'
import { cutAtWord } from '../lib/plainText'
import { scrollBehavior } from '../lib/motion'
import { SEO, CommonOgTags, canonicalUrl } from '../lib/seo'
import { buildCollectionPageSchema, buildBreadcrumbSchema, toJsonLd } from '../lib/structured-data'
import { usePositivity } from '../contexts/PositivityContext'
import { positivityToEmotionTags } from '../lib/mix-stories'
import type { PublicStory } from '@shared/types'

// ---------------------------------------------------------------------------
// Story group with a specific layout variant
// ---------------------------------------------------------------------------

type LayoutVariant = 'A' | 'B' | 'C'
const LAYOUTS: LayoutVariant[] = ['A', 'B', 'C']

/**
 * Desktop columns for a row of `count` cards, so every row is full: no card sits alone on a
 * row with empty columns beside it. Four cards make two rows of two.
 */
const ROW_COLUMNS: Record<number, string> = { 1: 'md:grid-cols-1', 2: 'md:grid-cols-2', 3: 'md:grid-cols-3', 4: 'md:grid-cols-2' }

function StoryGroup({ stories, layout }: { stories: PublicStory[]; layout: LayoutVariant }) {
  const [first, ...rest] = stories
  if (!first) return null

  // Layout A: featured (2-col) + compact sidebar; the featured card takes the row alone
  if (layout === 'A') {
    if (rest.length === 0) return <StoryCard story={first} variant="featured" />
    return (
      <div className="grid gap-5 md:grid-cols-3">
        <div className="md:col-span-2">
          <StoryCard story={first} variant="featured" />
        </div>
        <div className="space-y-3">
          {rest.map(story => (
            <StoryCard key={story.id} story={story} variant="compact" />
          ))}
        </div>
      </div>
    )
  }

  // Layout B: full-width horizontal card + compact row
  if (layout === 'B') {
    return (
      <div className="space-y-5">
        <StoryCard story={first} variant="horizontal" />
        {rest.length > 0 && (
          <div className={`grid gap-5 ${ROW_COLUMNS[rest.length] ?? 'md:grid-cols-3'}`}>
            {rest.map(story => (
              <StoryCard key={story.id} story={story} variant="compact" />
            ))}
          </div>
        )}
      </div>
    )
  }

  // Layout C: equal cards, columns matched to the count (four as two by two)
  return (
    <div className={`grid gap-5 ${ROW_COLUMNS[stories.length] ?? 'md:grid-cols-3'}`}>
      {stories.map(story => (
        <StoryCard key={story.id} story={story} variant="equal" />
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Quote divider using the PullQuote component
// ---------------------------------------------------------------------------

function QuoteDivider({ stories, variantIndex }: { stories: PublicStory[]; variantIndex: number }) {
  const storyWithQuote = stories.find(s => s.quote)
  if (!storyWithQuote) return null

  return <PullQuote story={storyWithQuote} variant={getQuoteVariant(variantIndex)} />
}

// ---------------------------------------------------------------------------
// Issue page
// ---------------------------------------------------------------------------

/** Split an array into chunks of a given size */
function chunk<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size))
  }
  return chunks
}

const PAGE_SIZE = 12

export default function IssuePage() {
  const { slug } = useParams<{ slug: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const page = parseInt(searchParams.get('page') ?? '1', 10) || 1
  const { positivity } = usePositivity()
  const issueQuery = usePublicIssue(slug ?? '')
  const issue = issueQuery.data
  const issueState = loadStateOf(issueQuery)

  const emotionTags = positivityToEmotionTags(positivity)

  // Server-side pagination with emotion tag filtering
  const storiesQuery = useIssueStories({
    issueSlug: slug,
    emotionTags: emotionTags?.join(','),
    page,
    pageSize: PAGE_SIZE,
  })
  const storiesData = storiesQuery.data
  const storiesState = loadStateOf(storiesQuery)
  // The issue's ongoing stories, for the block on page 1. Gated on TanStack's own `isLoading`, never
  // on `loadStateOf`: disabled while prerendering, the query is pending but not loading, so the
  // snapshot never waits for it and the static HTML carries no block
  const listQuery = usePublicOverviews({ issue: slug ?? '' })
  const listLoading = page === 1 && listQuery.isLoading
  const headingRef = useRef<HTMLHeadingElement>(null)
  const pageTurn = usePageTurn({
    heading: headingRef,
    page,
    totalPages: storiesData?.totalPages ?? 1,
    settled: storiesState === 'ready' && !storiesQuery.isPlaceholderData,
  })

  // Back to page 1 when the reader changes the positivity, never on arrival: a link to a later page opens that page
  const shownPositivity = useRef(positivity)
  useEffect(() => {
    if (shownPositivity.current === positivity) return
    shownPositivity.current = positivity
    if (page !== 1) {
      setSearchParams(prev => {
        prev.delete('page')
        return prev
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positivity])

  if (issueState === 'loading') {
    // The four top-level topics are prerendered: the snapshot waits for the topic, so their static
    // HTML carries the topic's own head (.context/seo.md, "The static route list")
    return <IssuePageSkeleton {...prerenderWaitProps(issueQuery)} />
  }

  const allIssues = (
    <Link to="/issues" className={`text-brand-700 hover:text-brand-800 font-normal ${FOCUS_RING} rounded px-1`}>
      &larr; View all issues
    </Link>
  )

  if (issueState === 'failed') {
    return (
      <LoadFailure title="This issue couldn't load" query={issueQuery} className="page-section">
        {allIssues}
      </LoadFailure>
    )
  }

  if (!issue) {
    return (
      <div className="page-section text-center">
        {/* The address answers 200, so the view itself keeps search engines away */}
        <Helmet>
          <meta name="robots" content="noindex" />
        </Helmet>
        <h1 className="page-title">Issue Not Found</h1>
        <p className="text-neutral-500 mb-6">This issue category does not exist.</p>
        {allIssues}
      </div>
    )
  }

  const stories = storiesData?.data ?? []
  const totalPages = storiesData?.totalPages ?? 1
  // A sub-area's page takes its section's color, as its stories do
  const colors = sectionColor(issue)
  // The block on page 1 only; a failed list shows none
  const ongoing = page === 1 && listQuery.data?.on ? issueOngoingBlock(listQuery.data.overviews, issue.slug, positivity) : null
  const ongoingBlock = ongoing && <IssueOngoingBlock block={ongoing} issueName={issue.name} color={colors} className="my-5" />

  // Only show children with published stories
  const activeChildren = (issue.children ?? []).filter(child => (child.publishedStoryCount ?? 0) > 0)

  const hasAboutContent = (issue.evaluationCriteria?.length ?? 0) > 0 || (issue.sourceNames?.length ?? 0) > 0 || (issue.makeADifference?.length ?? 0) > 0

  // Break stories into groups of 4 for layout rotation
  const storyGroups = chunk(stories, 4)

  return (
    <>
      {/* The backend writes the same tags for a topic that is not prerendered (server/src/services/pagePreviews.ts): change both together */}
      <Helmet>
        <title>
          {issue.name} - {SEO.siteName}
        </title>
        <meta name="description" content={cutAtWord(issue.intro || issue.description, 160)} />
        <meta property="og:title" content={`${issue.name} - ${SEO.siteName}`} />
        <meta property="og:description" content={cutAtWord(issue.intro || issue.description, 200)} />
        <meta property="og:type" content="website" />
        {/* Past the first page the list's page is part of the address */}
        <link rel="canonical" href={canonicalUrl(`/issues/${slug}`, page)} />
        <meta property="og:url" content={canonicalUrl(`/issues/${slug}`, page)} />
        {CommonOgTags(topicOgImage(issue.slug))}
        <link rel="alternate" type="application/rss+xml" title={`${issue.name} RSS Feed`} href={`${API_BASE}/feed/${slug}`} />
        <script type="application/ld+json">{toJsonLd(buildCollectionPageSchema(issue))}</script>
        <script type="application/ld+json">
          {toJsonLd(
            buildBreadcrumbSchema([
              { name: 'Home', url: SEO.siteUrl },
              ...(issue.parent ? [{ name: issue.parent.name, url: `${SEO.siteUrl}/issues/${issue.parent.slug}` }] : []),
              { name: issue.name },
            ]),
          )}
        </script>
      </Helmet>

      <div className="page-section-wide">
        {/* Header — compact inline */}
        <header className="mb-5">
          {issue.parent && (
            <Link
              to={`/issues/${issue.parent.slug}`}
              className={`text-xs text-brand-700 hover:text-brand-800 font-normal ${FOCUS_RING} rounded px-0.5 mb-1 inline-block`}
            >
              &larr; {issue.parent.name}
            </Link>
          )}
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <span className={`w-3 h-3 rounded-full ${colors.dotBg} shrink-0`} aria-hidden="true" />
              {/* Focus comes here when the reader picks another page of stories; a heading is not a control, so no outline */}
              <h1 ref={headingRef} className="text-xl md:text-2xl font-bold focus:outline-none">
                {issue.name}
              </h1>
            </div>
            <a
              href={`${API_BASE}/feed/${slug}`}
              className={`shrink-0 p-1.5 text-neutral-500 hover:text-brand-700 transition-colors ${FOCUS_RING} rounded`}
              title={`RSS feed for ${issue.name}`}
              aria-label={`RSS feed for ${issue.name}`}
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M6.18 15.64a2.18 2.18 0 0 1 2.18 2.18C8.36 19 7.38 20 6.18 20C5 20 4 19 4 17.82a2.18 2.18 0 0 1 2.18-2.18M4 4.44A15.56 15.56 0 0 1 19.56 20h-2.83A12.73 12.73 0 0 0 4 7.27V4.44m0 5.66a9.9 9.9 0 0 1 9.9 9.9h-2.83A7.07 7.07 0 0 0 4 12.93V10.1Z" />
              </svg>
            </a>
          </div>
        </header>
        <p role="status" className="sr-only">
          {pageTurn.announcement}
        </p>

        {/* Sub-topics — only those with stories */}
        {activeChildren.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-5">
            {activeChildren.map(child => {
              // A sub-topic is in this page's section: its color
              const childColors = sectionColor({ slug: child.slug, parent: { slug: sectionSlugOf(issue) } })
              return (
                <Link
                  key={child.slug}
                  to={`/issues/${child.slug}`}
                  className={`inline-flex items-center gap-1.5 bg-neutral-50 hover:bg-neutral-100 text-neutral-700 text-sm font-normal px-3 py-1.5 rounded-full transition-colors ${FOCUS_RING}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${childColors.dotBg}`} aria-hidden="true" />
                  {child.name}
                </Link>
              )
            })}
          </div>
        )}

        {/* Stories — rotating magazine layouts; the ongoing block after the first group, before its divider */}
        {storiesState === 'loading' || listLoading ? (
          <IssueStoriesSkeleton />
        ) : storiesState !== 'ready' ? (
          <LoadFailure title="The stories couldn't load" headingLevel={2} query={storiesQuery} className="py-8" />
        ) : stories.length > 0 ? (
          <>
            {storyGroups.map((group, idx) => {
              const layout = LAYOUTS[idx % LAYOUTS.length]!
              const isLast = idx === storyGroups.length - 1
              const useQuote = idx % 2 === 0

              return (
                <div key={idx}>
                  <StoryGroup stories={group} layout={layout} />
                  {idx === 0 && ongoingBlock}

                  {/* Divider between groups */}
                  {!isLast && (useQuote ? <QuoteDivider stories={group} variantIndex={idx} /> : <hr className="section-divider" />)}
                </div>
              )
            })}

            <Pagination
              page={storiesData?.page ?? 1}
              totalPages={totalPages}
              onPageChange={newPage => {
                setSearchParams(prev => {
                  if (newPage === 1) prev.delete('page')
                  else prev.set('page', String(newPage))
                  return prev
                })
                pageTurn.turned(newPage)
                window.scrollTo({ top: 0, behavior: scrollBehavior() })
              }}
            />
          </>
        ) : (
          // The block is about developments, with its own tone rule: it still shows when the dial leaves no story
          <>
            {ongoingBlock}
            <p className="text-neutral-500 py-8 text-center">No stories published yet in this category.</p>
          </>
        )}

        {/* About this issue — collapsible on mobile, always visible on md+ */}
        {hasAboutContent && (
          <>
            <hr className="section-divider" />

            {/* Mobile: collapsible */}
            <details className="group mb-8 md:hidden">
              <summary
                className={`cursor-pointer select-none text-sm font-semibold text-neutral-500 uppercase tracking-wide py-3 list-none flex items-center gap-2 hover:text-neutral-700 transition-colors ${FOCUS_RING} rounded`}
              >
                <svg className="w-4 h-4 transition-transform group-open:rotate-90" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
                About {issue.name}
              </summary>

              <div className="pt-4 pb-2 grid gap-8">
                {/* Evaluation criteria */}
                {issue.evaluationCriteria?.length > 0 && (
                  <div>
                    <h3 className="text-sm font-bold text-neutral-700 mb-2">How We Evaluate</h3>
                    {issue.evaluationIntro && <p className="text-sm text-neutral-500 mb-2">{issue.evaluationIntro}</p>}
                    <ol className="list-decimal list-inside space-y-1 text-sm text-neutral-600">
                      {issue.evaluationCriteria.map((criterion, i) => (
                        <li key={i}>{criterion}</li>
                      ))}
                    </ol>
                  </div>
                )}

                {/* Sources */}
                {issue.sourceNames?.length > 0 && (
                  <div>
                    <h3 className="text-sm font-bold text-neutral-700 mb-2">Our Sources</h3>
                    <div className="flex flex-wrap gap-1.5">
                      {issue.sourceNames.map(source => (
                        <span key={source} className="bg-neutral-100 text-neutral-600 text-xs px-2 py-0.5 rounded-full">
                          {source}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Make a difference */}
                {issue.makeADifference?.length > 0 && (
                  <div>
                    <h3 className="text-sm font-bold text-neutral-700 mb-2">Make a Difference</h3>
                    <ul className="space-y-1">
                      {issue.makeADifference.map(link => (
                        <li key={link.url}>
                          <a
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`text-sm text-brand-700 hover:text-brand-800 ${FOCUS_RING} rounded`}
                          >
                            {link.label}
                            <span className="sr-only"> (opens in new tab)</span>{' '}
                            <svg className="inline w-3.5 h-3.5 -mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                              />
                            </svg>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </details>

            {/* Desktop: always visible, no collapse */}
            <div className="hidden md:block mb-8">
              <h2 className="text-sm font-semibold text-neutral-500 uppercase tracking-wide py-3">About {issue.name}</h2>

              <div className="pt-4 pb-2 grid gap-8" style={{ gridTemplateColumns: '3fr 2fr' }}>
                {/* Evaluation criteria — left column (~60%) */}
                {issue.evaluationCriteria?.length > 0 && (
                  <div>
                    <h3 className="text-sm font-bold text-neutral-700 mb-2">How We Evaluate</h3>
                    {issue.evaluationIntro && <p className="text-sm text-neutral-500 mb-2">{issue.evaluationIntro}</p>}
                    <ol className="list-decimal list-inside space-y-1 text-sm text-neutral-600">
                      {issue.evaluationCriteria.map((criterion, i) => (
                        <li key={i}>{criterion}</li>
                      ))}
                    </ol>
                  </div>
                )}

                {/* Right column (~40%) — Sources stacked above Make a Difference */}
                <div className="space-y-6">
                  {/* Sources */}
                  {issue.sourceNames?.length > 0 && (
                    <div>
                      <h3 className="text-sm font-bold text-neutral-700 mb-2">Our Sources</h3>
                      <div className="flex flex-wrap gap-1.5">
                        {issue.sourceNames.map(source => (
                          <span key={source} className="bg-neutral-100 text-neutral-600 text-xs px-2 py-0.5 rounded-full">
                            {source}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Make a difference */}
                  {issue.makeADifference?.length > 0 && (
                    <div>
                      <h3 className="text-sm font-bold text-neutral-700 mb-2">Make a Difference</h3>
                      <ul className="space-y-1">
                        {issue.makeADifference.map(link => (
                          <li key={link.url}>
                            <a
                              href={link.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`text-sm text-brand-700 hover:text-brand-800 ${FOCUS_RING} rounded`}
                            >
                              {link.label}
                              <span className="sr-only"> (opens in new tab)</span>{' '}
                              <svg className="inline w-3.5 h-3.5 -mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                                />
                              </svg>
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  )
}
