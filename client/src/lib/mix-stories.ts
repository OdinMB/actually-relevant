// The mix rule here is copied in client/public/widget.js and server/src/lib/feedMix.ts: change all
// three together (.context/public-website.md, "Widgets and the Mood Dial").
import type { OverviewTone, PublicStory } from '@shared/types'

export interface StoryBuckets {
  uplifting: PublicStory[]
  calm: PublicStory[]
  negative: PublicStory[]
}

/**
 * Mix story buckets for a fixed number of slots (homepage sections).
 *
 * At 100%: strictly uplifting only — no backfill from calm or negative.
 * At 0–75%: uplifting+calm are combined as "positive" and mixed with negative
 * using the same ratio logic as before.
 */
export function mixHomepageStories(buckets: StoryBuckets, slots: number, positivity: number): PublicStory[] {
  // At 100%, strict uplifting only — return however many we have, up to slots
  if (positivity === 100) {
    return buckets.uplifting.slice(0, slots).sort(byDateDesc)
  }

  // For all other settings, combine uplifting+calm as "positive"
  const positive = [...buckets.uplifting, ...buckets.calm].sort(byDateDesc)
  const negative = buckets.negative

  const positiveCount = Math.round((slots * positivity) / 100)
  const negativeCount = slots - positiveCount

  const picked: PublicStory[] = []
  const usedIds = new Set<string>()

  // Take from positive bucket
  for (const s of positive) {
    if (picked.length >= positiveCount) break
    picked.push(s)
    usedIds.add(s.id)
  }

  // Take from negative bucket
  for (const s of negative) {
    if (picked.length >= positiveCount + negativeCount) break
    if (!usedIds.has(s.id)) {
      picked.push(s)
      usedIds.add(s.id)
    }
  }

  // Fill shortfalls from either bucket
  if (picked.length < slots) {
    for (const s of [...positive, ...negative]) {
      if (picked.length >= slots) break
      if (!usedIds.has(s.id)) {
        picked.push(s)
        usedIds.add(s.id)
      }
    }
  }

  return picked.sort(byDateDesc)
}

export interface HomepageSection<I> {
  issue: I
  /** The issue's mix, hero included: what its pull quote is drawn from */
  mixed: PublicStory[]
  /** What the section shows: the mix without the hero, never empty */
  stories: PublicStory[]
}

/**
 * The homepage's issue sections for a mix, in the order of `issues`: each issue's
 * `mixHomepageStories`, less the hero shown above them. An issue the mix leaves with no story to
 * show gets no section, so the page lays out, and places its banners by, the sections it shows.
 */
export function mixHomepageSections<I extends { slug: string }>(
  issues: I[],
  storiesByIssue: Record<string, StoryBuckets>,
  slots: number,
  positivity: number,
  heroId: string | null,
): HomepageSection<I>[] {
  return issues.flatMap(issue => {
    const buckets = storiesByIssue[issue.slug]
    const mixed = buckets ? mixHomepageStories(buckets, slots, positivity) : []
    const stories = mixed.filter(s => s.id !== heroId)
    return stories.length > 0 ? [{ issue, mixed, stories }] : []
  })
}

/**
 * Pick the hero story from all issue buckets based on positivity.
 * Returns the most recent story from the appropriate emotion pool.
 */
export function pickHero(storiesByIssue: Record<string, StoryBuckets>, positivity: number): PublicStory | null {
  const all: PublicStory[] = []

  for (const buckets of Object.values(storiesByIssue)) {
    if (positivity === 100) {
      all.push(...buckets.uplifting)
    } else if (positivity === 0) {
      all.push(...buckets.negative)
    } else if (positivity > 50) {
      all.push(...buckets.uplifting, ...buckets.calm)
    } else if (positivity < 50) {
      all.push(...buckets.negative)
    } else {
      // 50%: all stories
      all.push(...buckets.uplifting, ...buckets.calm, ...buckets.negative)
    }
  }

  if (all.length === 0) return null

  all.sort(byDateDesc)
  return all[0] ?? null
}

/**
 * Map positivity slider position to emotion tag filters for server-side pagination.
 * Returns undefined at 50% (no filter — show all stories).
 */
export function positivityToEmotionTags(positivity: number): string[] | undefined {
  switch (positivity) {
    case 0:
      return ['frustrating', 'scary']
    case 25:
      return ['frustrating', 'scary', 'calm']
    case 50:
      return undefined
    case 75:
      return ['uplifting', 'calm']
    case 100:
      return ['uplifting']
    default:
      return undefined
  }
}

/** The emotion tags a development's latest tone stands for. */
const TONE_TAGS: Record<OverviewTone, readonly string[]> = { uplifting: ['uplifting'], calm: ['calm'], negative: ['frustrating', 'scary'] }

/**
 * Whether the homepage and issue pages show an ongoing story at this dial position (the owner's rule
 * of 2026-12-03, "same as stories"): always at the balanced mix; elsewhere only when its newest
 * story's tone is one the position shows stories of (`positivityToEmotionTags`). A story without a
 * tone shows only at the balanced mix, as untagged stories drop out of the mix. Strips and `/ongoing`
 * are not filtered.
 */
export function ongoingShowsAt(latestTone: OverviewTone | null, positivity: number): boolean {
  const tags = positivityToEmotionTags(positivity)
  if (!tags) return true
  return latestTone !== null && TONE_TAGS[latestTone].some(tag => tags.includes(tag))
}

function byDateDesc(a: PublicStory, b: PublicStory): number {
  const da = new Date(a.datePublished ?? a.dateCrawled).getTime()
  const db = new Date(b.datePublished ?? b.dateCrawled).getTime()
  return db - da
}
