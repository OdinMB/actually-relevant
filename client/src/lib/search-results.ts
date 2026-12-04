import type { PublicStory, PublicStoryOverview } from '@shared/types'
import { sectionSlugOf } from './category-colors'

/*
 * What the search page shows of a search's results (`.context/public-website.md`, "Search"; the owner's
 * grouped results of 2026-12-04). The server answers a search with every match at once (at most 100,
 * its two legs of 50 fused), so the section filter, the sort and the grouping are the page's. Pure.
 */

/** How a reader sorts the results: the server's fused rank, or the newest story first. */
export type SearchSort = 'best' | 'newest'

/** One entry of the results: a story, or the stories of one ongoing story that two or more results belong to. */
export type SearchEntry = { kind: 'story'; story: PublicStory } | { kind: 'group'; overview: PublicStoryOverview; stories: PublicStory[] }

/** A section filter chip: the section, its name as the stories give it, and how many results it holds. */
export interface SearchSection {
  slug: string
  name: string
  count: number
}

const sectionOfStory = (story: PublicStory): string => sectionSlugOf(story.issue ?? story.feed?.issue)

function sectionNameOf(story: PublicStory): string {
  const issue = story.issue ?? story.feed?.issue
  return issue?.parent?.name ?? issue?.name ?? 'General News'
}

/** The sections the results fall in, the one with the most results first (ties in the order they first appear). */
export function searchSections(stories: readonly PublicStory[]): SearchSection[] {
  const sections = new Map<string, SearchSection>()
  for (const story of stories) {
    const slug = sectionOfStory(story)
    const known = sections.get(slug)
    if (known) known.count += 1
    else sections.set(slug, { slug, name: sectionNameOf(story), count: 1 })
  }
  return [...sections.values()].sort((a, b) => b.count - a.count)
}

const time = (story: PublicStory): number => (story.datePublished ? Date.parse(story.datePublished) : 0)

/**
 * The entries the page lists: the results of `section` (all without one), in rank order or newest first.
 * The results that share an ongoing story with another result become one group, which stands where
 * the first of them would have stood; the rest stay single stories, so groups and stories interleave.
 */
export function searchEntries(stories: readonly PublicStory[], { sort, section }: { sort: SearchSort; section: string | null }): SearchEntry[] {
  const shown = stories.filter(s => !section || sectionOfStory(s) === section)
  const ordered = sort === 'newest' ? [...shown].sort((a, b) => time(b) - time(a)) : shown
  const members = new Map<string, PublicStory[]>()
  for (const story of ordered) {
    const slug = story.overview?.slug
    if (slug) members.set(slug, [...(members.get(slug) ?? []), story])
  }
  const entries: SearchEntry[] = []
  const placed = new Set<string>()
  for (const story of ordered) {
    const overview = story.overview
    const group = overview ? members.get(overview.slug)! : []
    if (!overview || group.length < 2) entries.push({ kind: 'story', story })
    else if (!placed.has(overview.slug)) {
      placed.add(overview.slug)
      entries.push({ kind: 'group', overview, stories: group })
    }
  }
  return entries
}
