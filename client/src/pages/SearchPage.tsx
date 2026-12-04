import { useState, useEffect, useMemo, useRef } from 'react'
import { useSearchParams, useNavigate, Link } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import { usePublicStories } from '../hooks/usePublicStories'
import StoryCard from '../components/StoryCard'
import { SearchOngoingGroup } from '../components/overview/SearchOngoingGroup'
import { SearchResultsSkeleton } from '../components/skeletons'
import LoadFailure from '../components/LoadFailure'
import { isRateLimited } from '../lib/api'
import { getCategoryColor } from '../lib/category-colors'
import { FOCUS_RING } from '../lib/control-classes'
import { loadStateOf } from '../lib/loadState'
import { searchEntries, searchSections, type SearchSort } from '../lib/search-results'
import { SEO, CommonOgTags } from '../lib/seo'

/** Searches have their own, tighter rate limit (the server's `searchLimiter`), and "Try again" passes only once its window moves on. */
const RATE_LIMIT_HINT = 'Too many searches from this network right now. Please try again in a few minutes.'

/** Every result in one request: the server fuses at most 100 (two legs of 50), and its page size tops out there. */
const ALL_RESULTS = 100
/** Entries (a story or a group) the list shows at first, and adds with each "Show more results". */
const STEP = 10

/**
 * The query's latest error, kept while "Try again" runs: TanStack Query clears `error` when a
 * query without data fetches again, and the failure's line must not change while the reader waits.
 */
function useLatestError(query: { error: unknown; isFetching: boolean }): unknown {
  const [latest, setLatest] = useState<unknown>(null)
  if (query.error != null && query.error !== latest) setLatest(query.error)
  return query.error ?? (query.isFetching ? latest : null)
}

const resultCount = (n: number) => (n === 1 ? '1 result' : `${n} results`)

/** The large search box at the top of the page; a new search keeps the sort and drops the section. */
function SearchBox({ q }: { q: string }) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [value, setValue] = useState(q)
  useEffect(() => setValue(q), [q])
  return (
    <form
      role="search"
      onSubmit={e => {
        e.preventDefault()
        const next = new URLSearchParams()
        if (value.trim()) next.set('q', value.trim())
        const sort = searchParams.get('sort')
        if (sort) next.set('sort', sort)
        navigate(`/search?${next.toString()}`)
      }}
      className="flex items-center gap-2 rounded-xl border-2 border-neutral-900 bg-white py-1.5 pl-4 pr-1.5 shadow-sm focus-within:ring-2 focus-within:ring-brand-500 focus-within:ring-offset-2"
    >
      <label htmlFor="search-page-input" className="sr-only">
        Search stories
      </label>
      <input
        id="search-page-input"
        type="search"
        value={value}
        onChange={e => setValue(e.target.value)}
        placeholder="Search stories, places, topics"
        className="min-w-0 flex-1 border-0 bg-transparent py-1.5 text-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none"
      />
      <button type="submit" className={`shrink-0 rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-700 ${FOCUS_RING}`}>
        Search
      </button>
    </form>
  )
}

/** A pill that is pressed or not: the section filters and the sort switch. */
function Pill({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors ${FOCUS_RING} ${
        pressed ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400'
      }`}
    >
      {children}
    </button>
  )
}

export default function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const q = searchParams.get('q') || ''
  const sort: SearchSort = searchParams.get('sort') === 'newest' ? 'newest' : 'best'
  const section = searchParams.get('section')

  const resultsQuery = usePublicStories({ search: q || undefined, page: 1, pageSize: ALL_RESULTS })
  const loadState = loadStateOf(resultsQuery)
  const rateLimited = isRateLimited(useLatestError(resultsQuery))

  const stories = useMemo(() => resultsQuery.data?.data ?? [], [resultsQuery.data])
  const sections = useMemo(() => searchSections(stories), [stories])
  // A section no result is in (an old link) filters nothing
  const activeSection = section && sections.some(s => s.slug === section) ? section : null
  const entries = useMemo(() => searchEntries(stories, { sort, section: activeSection }), [stories, sort, activeSection])
  const shownCount = activeSection ? (sections.find(s => s.slug === activeSection)?.count ?? 0) : stories.length

  const setParam = (key: 'sort' | 'section', value: string | null) => {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    setSearchParams(next, { replace: true })
  }

  return (
    <>
      <Helmet>
        <title>
          {q ? `Search: ${q}` : 'Search'} - {SEO.siteName}
        </title>
        <meta name="description" content={q ? `Search results for "${q}" on Actually Relevant` : 'Search stories on Actually Relevant'} />
        <meta property="og:title" content={q ? `Search: ${q} - ${SEO.siteName}` : `Search - ${SEO.siteName}`} />
        <meta property="og:type" content="website" />
        {CommonOgTags({})}
      </Helmet>

      <div className="page-section-wide">
        <div className="mx-auto max-w-3xl">
          <header className="mb-5">
            <h1 className="mb-4 text-xl font-bold md:text-2xl">{q ? <>Search results for &ldquo;{q}&rdquo;</> : 'Search'}</h1>
            <SearchBox q={q} />
          </header>

          {!q ? (
            <p className="py-8 text-center text-neutral-500">Enter a search term to find stories.</p>
          ) : loadState === 'loading' ? (
            <SearchResultsSkeleton />
          ) : loadState !== 'ready' ? (
            <LoadFailure
              title="The search results couldn't load"
              headingLevel={2}
              hint={rateLimited ? RATE_LIMIT_HINT : undefined}
              query={resultsQuery}
              className="py-8"
            />
          ) : stories.length === 0 ? (
            <div className="py-8 text-center">
              <p className="mb-2 text-sm text-neutral-500">0 results</p>
              <p className="mb-4 text-neutral-500">No results found for &ldquo;{q}&rdquo;.</p>
              <Link to="/" className={`rounded px-1 font-normal text-brand-700 hover:text-brand-800 ${FOCUS_RING}`}>
                &larr; Back to home
              </Link>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-neutral-600" aria-live="polite">
                  {resultCount(shownCount)}
                </p>
                <div role="group" aria-label="Sort results" className="flex gap-1.5">
                  <Pill pressed={sort === 'best'} onClick={() => setParam('sort', null)}>
                    Best match
                  </Pill>
                  <Pill pressed={sort === 'newest'} onClick={() => setParam('sort', 'newest')}>
                    Newest
                  </Pill>
                </div>
              </div>
              {sections.length > 1 && (
                <div role="group" aria-label="Filter by section" className="mt-3 flex flex-wrap gap-2">
                  <Pill pressed={!activeSection} onClick={() => setParam('section', null)}>
                    All <span className={activeSection ? 'text-neutral-400' : 'text-neutral-300'}>{stories.length}</span>
                  </Pill>
                  {sections.map(s => (
                    <Pill key={s.slug} pressed={activeSection === s.slug} onClick={() => setParam('section', s.slug)}>
                      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${getCategoryColor(s.slug).dotBg}`} />
                      {s.name} <span className={activeSection === s.slug ? 'text-neutral-300' : 'text-neutral-400'}>{s.count}</span>
                    </Pill>
                  ))}
                </div>
              )}
              {/* A new search, sort or filter starts the list over at its first entries */}
              <ResultList key={`${q}|${sort}|${activeSection ?? ''}`} entries={entries} />
            </>
          )}
        </div>
      </div>
    </>
  )
}

/**
 * The results, groups and stories interleaved, the first ten entries and ten more with each "Show more
 * results"; focus moves to the first entry it adds, so a keyboard reader goes on where they were.
 */
function ResultList({ entries }: { entries: ReturnType<typeof searchEntries> }) {
  const [shown, setShown] = useState(STEP)
  const listRef = useRef<HTMLDivElement>(null)
  const focusFrom = useRef<number | null>(null)

  useEffect(() => {
    if (focusFrom.current === null) return
    const entry = listRef.current?.children[focusFrom.current]
    focusFrom.current = null
    entry?.querySelector<HTMLElement>('a[href]')?.focus()
  }, [shown])

  return (
    <>
      <div ref={listRef} className="mt-5 border-b border-neutral-100">
        {entries
          .slice(0, shown)
          .map(entry =>
            entry.kind === 'group' ? (
              <SearchOngoingGroup key={`group-${entry.overview.slug}`} overview={entry.overview} stories={entry.stories} />
            ) : (
              <StoryCard key={entry.story.id} story={entry.story} variant="result" />
            ),
          )}
      </div>
      {entries.length > shown && (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={() => {
              focusFrom.current = shown
              setShown(n => n + STEP)
            }}
            className={`rounded-full border border-neutral-300 px-5 py-2 text-sm font-semibold text-neutral-800 hover:border-neutral-500 ${FOCUS_RING}`}
          >
            Show more results
          </button>
        </div>
      )}
    </>
  )
}
