import { useQuery } from '@tanstack/react-query'
import type { PublicStory } from '@shared/types'
import { isNotFound, publicApi } from '../lib/api'
import { bakedData } from '../lib/bakedData'
import {
  assembleCuratedReview,
  assembleYearInReview,
  FILL_MIN_RELEVANCE,
  fillGroups,
  PREFERRED_MIN_RELEVANCE,
  yearWindow,
  type YearInReview,
} from '../lib/yearInReview'
import { pickedSlugs, picksOf, type YearPicks } from '../lib/yearPicks'

/** The API's largest page. */
const POOL_PAGE_SIZE = 100
/** At most this many pages of stories rated 7 or more (2026 has about 100); past it the 7s are ranked among the newest. */
const MAX_POOL_PAGES = 5

/** Every story of the year rated 7 or more, newest first: the first page, then the rest at once. */
async function loadPool(window: ReturnType<typeof yearWindow>): Promise<PublicStory[]> {
  const query = { ...window, minRelevance: PREFERRED_MIN_RELEVANCE, pageSize: POOL_PAGE_SIZE }
  const first = await publicApi.stories.list({ ...query, page: 1 })
  const pages = Math.min(first.totalPages, MAX_POOL_PAGES)
  const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => publicApi.stories.list({ ...query, page: i + 2 })))
  return [first, ...rest].flatMap(page => page.data)
}

/** A picked story as its cards show it, or null once it is no longer published; any other failure fails the load. */
async function loadPick(slug: string): Promise<PublicStory | null> {
  try {
    // The story page's extras (the researched version, its Updates) are not a card's, so they are not kept
    const { research, researched, updates, ...story } = await publicApi.stories.get(slug)
    return story
  } catch (error) {
    if (isNotFound(error)) return null
    throw error
  }
}

/**
 * A hand-picked year's stories (lib/yearPicks.ts): the year's total and each pick by its slug, all at
 * once, so one round trip. The API lists no stories by slug, and a story is about 2 KB compressed, so
 * this is far less than the year's rated stories that would hold the picks.
 */
async function loadCurated(year: number, picks: YearPicks): Promise<YearInReview> {
  const slugs = pickedSlugs(picks)
  const [count, ...found] = await Promise.all([publicApi.stories.list({ ...yearWindow(year), pageSize: 1 }), ...slugs.map(loadPick)])
  const stories = new Map(slugs.map((slug, i) => [slug, found[i] ?? null]))
  return assembleCuratedReview({ total: count.total, picks, stories })
}

/**
 * The review's stories (lib/yearInReview.ts). A hand-picked year loads its picks; any other year its
 * total and pool together, then a fill for each group short of stories rated 7 or more, at once. Two
 * round trips; three when the pool runs past one page.
 */
export async function loadYearInReview(year: number): Promise<YearInReview> {
  const picks = picksOf(year)
  if (picks) return loadCurated(year, picks)
  const window = yearWindow(year)
  const [count, pool] = await Promise.all([publicApi.stories.list({ ...window, pageSize: 1 }), loadPool(window)])
  const short = fillGroups(pool)
  const fillPages = await Promise.all(
    short.map(group => publicApi.stories.list({ ...window, ...group.filter, minRelevance: FILL_MIN_RELEVANCE, pageSize: group.fillPageSize })),
  )
  const fills = Object.fromEntries(short.map((group, i) => [group.key, fillPages[i]?.data ?? []]))
  return assembleYearInReview({ total: count.total, pool, fills })
}

/**
 * What the prerendered page bakes into its static HTML (`BakedData`): the review and when it was loaded.
 * `v` counts the review's shape: 2 since it carries `months` (2026-12-30); a page baked with another is ignored.
 */
export interface BakedReview {
  v: 2
  at: number
  review: YearInReview
}

/** The key the review of `year` is baked under. */
export const bakedReviewKey = (year: number) => `year-in-review:${year}`

function isBakedReview(value: unknown): value is BakedReview {
  if (typeof value !== 'object' || value === null) return false
  const { v, at, review } = value as Partial<Record<keyof BakedReview, unknown>>
  if (v !== 2 || typeof at !== 'number' || typeof review !== 'object' || review === null) return false
  const { total, months, groups } = review as Partial<Record<keyof YearInReview, unknown>>
  return typeof total === 'number' && Array.isArray(months) && typeof groups === 'object' && groups !== null
}

/** The review the static page baked for `year`, when it baked one of today's shape. */
function bakedReview(year: number | null): BakedReview | undefined {
  if (year == null) return undefined
  const value = bakedData(bakedReviewKey(year))
  return isBakedReview(value) ? value : undefined
}

/**
 * The year in review's stories. Asked for in the prerenderer too, unlike the topic pages' stories: the
 * page is an archive of a fixed year, so its static HTML is meant to carry them. A visitor starts from
 * the review the static page baked, as of the build, so the first render shows what the static page
 * shows; it is older than `staleTime`, so the stories are asked for again at once, in the background,
 * and replace it when they come (a failed refetch keeps it). A hand-picked year's stories never go
 * stale: its picks are fixed and each deploy bakes them again, and reloading them costs a visitor about
 * 40 of the public API's 100 requests per 15 minutes, which the story pages they open next need.
 */
export function useYearInReview(year: number | null) {
  return useQuery({
    queryKey: ['year-in-review', year],
    queryFn: () => loadYearInReview(year!),
    enabled: year != null,
    staleTime: year != null && picksOf(year) ? Infinity : 5 * 60 * 1000,
    initialData: () => bakedReview(year)?.review,
    initialDataUpdatedAt: () => bakedReview(year)?.at,
  })
}
