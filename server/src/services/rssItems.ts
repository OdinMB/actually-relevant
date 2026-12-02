/**
 * What a story's RSS item says (`.context/public-website.md`, "RSS Feeds"): its AI summary behind the
 * "[AI-generated] " prefix, which always comes first (AI Act Art. 50(4): feed readers show none of the
 * site's labels); then, for a researched story with outside sources, "Sources: A, B, C and 2 more."
 * (`rssSourcesLine`, the cards' outlets); then, for a story in a public ongoing story, the link to its
 * timeline. No AI label beyond the prefix (the owner, 2026-12-02): the added lines are ours, and the
 * ongoing story's AI title is not repeated in them.
 */
import { config } from '../config.js'
import { RSS_ITEM_PREFIX } from '../lib/aiLabelCopy.js'
import { rssSourcesLine, type StorySources } from './storySources.js'

export interface RssStory {
  summary: string | null
  sources?: StorySources | null
  overview?: { slug: string } | null
  feed?: { title: string; displayTitle?: string | null } | null
}

/** The URL of an ongoing story's timeline. */
export const timelineUrl = (overviewSlug: string): string => `${config.siteUrl}/ongoing/${encodeURIComponent(overviewSlug)}`

/** The item's description; none for a story without a summary, so nothing unlabeled is ever served. */
export function rssItemDescription(story: RssStory): string | undefined {
  if (!story.summary) return undefined
  const publisher = story.feed?.displayTitle || story.feed?.title || ''
  const sources = publisher ? rssSourcesLine(publisher, story.sources ?? null) : null
  const timeline = story.overview ? `Part of an ongoing story. See the timeline: ${timelineUrl(story.overview.slug)}` : null
  return [`${RSS_ITEM_PREFIX}${story.summary}`, sources, timeline].filter(Boolean).join('\n\n')
}
