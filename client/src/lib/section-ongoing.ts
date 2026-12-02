import type { HomepageOngoing, PublicStory } from '@shared/types'

/** How many ongoing stories a section's card names. */
export const SECTION_ONGOING_MAX = 2

/**
 * The ongoing stories a homepage section's card names (`.context/public-website.md`, "Homepage"): the
 * open ones of its area (the server's `ongoing`, most recently changed first) that no story the section
 * shows, nor the hero, is part of. At "Only uplifting" (100) only those whose newest story is uplifting,
 * as the section's stories are; at every other position any. Empty: the section shows no card.
 */
export function ongoingForSection(
  ongoing: readonly HomepageOngoing[] | undefined,
  section: string,
  stories: readonly PublicStory[],
  positivity: number,
  heroOverviewSlug: string | null = null,
): HomepageOngoing[] {
  const featured = new Set([...stories.map(s => s.overview?.slug), heroOverviewSlug].filter(Boolean))
  return (ongoing ?? [])
    .filter(d => d.section === section && !featured.has(d.slug) && (positivity !== 100 || d.latestTone === 'uplifting'))
    .slice(0, SECTION_ONGOING_MAX)
}
