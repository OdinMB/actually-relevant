import type { EmotionTag, PublicStory } from '@shared/types'
import { ISSUE_LINKS } from '../layouts/public/navLinks'
import { sectionSlugOf } from './category-colors'
import type { YearPicks } from './yearPicks'

/*
 * The year in review (`/year/:year`, `.context/public-website.md`, "Year in review"): which stories it
 * shows. A year with a fixed list of picks (lib/yearPicks.ts, 2026) shows those (`assembleCuratedReview`);
 * every other year's are chosen by the rule below, on the client from the public stories API, which
 * lists stories newest first only.
 *
 * - The top story: the highest rated of the year, the most recent on a tie.
 * - The months: for each calendar month (UTC), its highest-rated story rated 7 or more, the most recent
 *   on a tie, never the top story. A month with none (or only the top story) is left out; it is never
 *   filled with lower-rated stories.
 * - Each issue area, then the good news (stories tagged uplifting): up to six, the highest rated first,
 *   then the most recent. Stories rated 7 or more come first; a group with fewer than six of them is
 *   filled with its most recent stories rated 6, never anything lower.
 * - Every story shows once. The lists are chosen in this order: top story, months, areas, good news,
 *   each skipping the stories an earlier one took. The page shows the good news second, but it is chosen
 *   last, so it holds the uplifting stories the rest left.
 *
 * Every story rated 7 or more in the year is loaded (the pool), so the 7s are ranked over the whole
 * year; the 6s that fill a group are its newest, since the API cannot sort by rating.
 */

/**
 * The first year with a review, valid while it still runs. Every later year is valid only once it is
 * over (from 1 January UTC of the next), so a year that has just begun is "not found", never a thin
 * indexable page.
 */
export const FIRST_REVIEW_YEAR = 2026

/** Stories rated this or more are preferred, and all of them are loaded. */
export const PREFERRED_MIN_RELEVANCE = 7
/** A group short of preferred stories is filled with stories rated this. */
export const FILL_MIN_RELEVANCE = 6
export const STORIES_PER_GROUP = 6

const UPLIFTING: EmotionTag = 'uplifting'

/** What a group asks the stories API for, and the rule a loaded story is placed in it by. */
export interface ReviewGroup {
  key: string
  filter: { issueSlug?: string; emotionTags?: string }
  /**
   * How many of the group's newest stories rated 6 or more a fill asks for: six, plus every story shown
   * above that could be among them (the top story, the twelve months' stories, and the groups above it
   * that it overlaps). Of these rows, those shown above or rated 7 or more number at most what the group
   * skips plus its own 7s, so at least as many 6s as the group lacks are among them, and they are its
   * newest.
   */
  fillPageSize: number
}

/** At most one story a month. */
const MONTHS_IN_YEAR = 12
/** Stories shown above every group: the top story and one per month. */
const SHOWN_ABOVE_GROUPS = 1 + MONTHS_IN_YEAR

/** The four issue areas, in the site's order (they never share a story), then the good news, which shares with all four. */
export const REVIEW_GROUPS: ReviewGroup[] = [
  ...ISSUE_LINKS.map(link => ({ key: link.slug, filter: { issueSlug: link.slug }, fillPageSize: STORIES_PER_GROUP + SHOWN_ABOVE_GROUPS })),
  {
    key: UPLIFTING,
    filter: { emotionTags: UPLIFTING },
    fillPageSize: STORIES_PER_GROUP + SHOWN_ABOVE_GROUPS + STORIES_PER_GROUP * ISSUE_LINKS.length,
  },
]

/** A month's story: the month (0 for January, UTC) and its highest-rated story. */
export interface ReviewMonth {
  month: number
  story: PublicStory
}

export interface YearInReview {
  /** Every story published in the year. */
  total: number
  /** The story of the year: by the rule the highest rated, null when none is rated 7 or more. */
  top: PublicStory | null
  /** A story a month in calendar order (by the rule each month's highest rated 7 or more); months without one are left out. */
  months: ReviewMonth[]
  /** Each group's stories by its key; no story is in two groups, nor is the top story or a month's in any. */
  groups: Record<string, PublicStory[]>
}

/** The year an address names, when it has a review: a plain four-digit year from 2026 up to the last finished UTC year (2026 itself always). */
export function reviewYearOf(value: string | undefined, now: Date = new Date()): number | null {
  if (!value || !/^\d{4}$/.test(value)) return null
  const year = Number(value)
  const latest = Math.max(FIRST_REVIEW_YEAR, now.getUTCFullYear() - 1)
  return year >= FIRST_REVIEW_YEAR && year <= latest ? year : null
}

/** The stories API's window for a year: 1 January 00:00 UTC, up to (not including) the next 1 January. */
export function yearWindow(year: number): { publishedSince: string; publishedBefore: string } {
  return {
    publishedSince: new Date(Date.UTC(year, 0, 1)).toISOString(),
    publishedBefore: new Date(Date.UTC(year + 1, 0, 1)).toISOString(),
  }
}

const publishedTime = (story: PublicStory) => (story.datePublished ? Date.parse(story.datePublished) : 0)

/** Highest rated first, then the most recent. */
export function rankStories(stories: PublicStory[]): PublicStory[] {
  return [...stories].sort((a, b) => (b.relevance ?? 0) - (a.relevance ?? 0) || publishedTime(b) - publishedTime(a))
}

/** Whether a loaded story belongs to a group, by the rule the API applies to the group's filter. */
function inGroup(story: PublicStory, group: ReviewGroup): boolean {
  const { issueSlug, emotionTags } = group.filter
  // A story without an issue of its own counts in its feed's, as the API's issue filter does
  if (issueSlug && sectionSlugOf(story.issue ?? story.feed?.issue) !== issueSlug) return false
  if (emotionTags && !emotionTags.split(',').includes(story.emotionTag ?? '')) return false
  return true
}

/** Each month's best story of the pool (rated 7 or more), in calendar order, skipping those already shown. */
function pickMonths(pool: PublicStory[], shown: Set<string>): ReviewMonth[] {
  const best = new Map<number, PublicStory>()
  for (const story of rankStories(pool)) {
    if (!story.datePublished || shown.has(story.id) || (story.relevance ?? 0) < PREFERRED_MIN_RELEVANCE) continue
    const month = new Date(story.datePublished).getUTCMonth()
    if (!best.has(month)) best.set(month, story)
  }
  return [...best.entries()].sort(([a], [b]) => a - b).map(([month, story]) => ({ month, story }))
}

/**
 * The top story, the months and each group's pick, in the page's order, from the pool and whatever
 * fills there are: a group takes its six best not shown above it, rated 6 or more.
 */
function pick(pool: PublicStory[], fills: Record<string, PublicStory[]>, groups: ReviewGroup[]) {
  const top = rankStories(pool)[0] ?? null
  const shown = new Set(top ? [top.id] : [])
  const months = pickMonths(pool, shown)
  for (const { story } of months) shown.add(story.id)
  const byGroup: Record<string, PublicStory[]> = {}
  for (const group of groups) {
    const candidates = new Map<string, PublicStory>()
    for (const story of [...pool.filter(s => inGroup(s, group)), ...(fills[group.key] ?? [])]) {
      if (!shown.has(story.id) && (story.relevance ?? 0) >= FILL_MIN_RELEVANCE) candidates.set(story.id, story)
    }
    const picked = rankStories([...candidates.values()]).slice(0, STORIES_PER_GROUP)
    for (const story of picked) shown.add(story.id)
    byGroup[group.key] = picked
  }
  return { top, months, groups: byGroup }
}

/** Every story the page shows, each once, in the page's order (top, good news, months, areas): what the JSON-LD lists. */
export function shownStories(review: YearInReview, groups: ReviewGroup[] = REVIEW_GROUPS): PublicStory[] {
  const seen = new Map<string, PublicStory>()
  const areas = groups.filter(group => group.key !== UPLIFTING)
  const inOrder = [
    review.top,
    ...(review.groups[UPLIFTING] ?? []),
    ...review.months.map(m => m.story),
    ...areas.flatMap(group => review.groups[group.key] ?? []),
  ]
  for (const story of inOrder) {
    if (story && !seen.has(story.id)) seen.set(story.id, story)
  }
  return [...seen.values()]
}

/** The groups that the pool alone leaves with fewer than six stories, which need a fill. */
export function fillGroups(pool: PublicStory[], groups: ReviewGroup[] = REVIEW_GROUPS): ReviewGroup[] {
  const { groups: picked } = pick(pool, {}, groups)
  return groups.filter(group => (picked[group.key]?.length ?? 0) < STORIES_PER_GROUP)
}

/**
 * The review from the year's total, its pool (every story rated 7 or more) and each filled group's fill
 * (its newest stories rated 6 or more).
 */
export function assembleYearInReview({
  total,
  pool,
  fills,
  groups = REVIEW_GROUPS,
}: {
  total: number
  pool: PublicStory[]
  fills: Record<string, PublicStory[]>
  groups?: ReviewGroup[]
}): YearInReview {
  return { total, ...pick(pool, fills, groups) }
}

/**
 * The review of a year with a fixed list of picks (lib/yearPicks.ts), from the year's total and the picked
 * stories by slug (null, or absent, for a pick no longer published). Each list keeps the picks' order
 * and skips a pick that is missing or already shown above it, in the page's order: the story of the
 * year, the good news (the uplifting group), the months, the areas. A month's story shows under the
 * month it was published in (UTC).
 */
export function assembleCuratedReview({
  total,
  picks,
  stories,
  groups = REVIEW_GROUPS,
}: {
  total: number
  picks: YearPicks
  stories: ReadonlyMap<string, PublicStory | null>
  groups?: ReviewGroup[]
}): YearInReview {
  const shown = new Set<string>()
  const take = (slugs: string[]) =>
    slugs.flatMap(slug => {
      const story = stories.get(slug)
      if (!story || shown.has(story.id)) return []
      shown.add(story.id)
      return [story]
    })
  const top = take([picks.top])[0] ?? null
  const byGroup: Record<string, PublicStory[]> = { [UPLIFTING]: take(picks.goodNews) }
  const months = take(picks.months).flatMap(story => (story.datePublished ? [{ month: new Date(story.datePublished).getUTCMonth(), story }] : []))
  for (const group of groups) {
    if (group.key !== UPLIFTING) byGroup[group.key] = take(picks.areas[group.key] ?? [])
  }
  return { total, top, months, groups: byGroup }
}
