import { useQuery } from '@tanstack/react-query'
import type { PublicStory } from '@shared/types'
import { publicApi } from '../lib/api'
import { bakedData } from '../lib/bakedData'
import { assembleYearInReview, FILL_MIN_RELEVANCE, fillGroups, PREFERRED_MIN_RELEVANCE, yearWindow, type YearInReview } from '../lib/yearInReview'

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

/**
 * The review's stories (lib/yearInReview.ts): the year's total and its pool together, then a fill for
 * each group short of stories rated 7 or more, at once. Two round trips; three when the pool runs past
 * one page.
 */
export async function loadYearInReview(year: number): Promise<YearInReview> {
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
 * and replace it when they come (a failed refetch keeps it).
 */
export function useYearInReview(year: number | null) {
  return useQuery({
    queryKey: ['year-in-review', year],
    queryFn: () => loadYearInReview(year!),
    enabled: year != null,
    staleTime: 5 * 60 * 1000,
    initialData: () => bakedReview(year)?.review,
    initialDataUpdatedAt: () => bakedReview(year)?.at,
  })
}
