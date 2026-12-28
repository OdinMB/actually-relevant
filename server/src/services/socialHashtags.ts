/**
 * The hashtags a story's Bluesky post carries, from its top-level topic (.context/bluesky.md, "Post
 * Format"): tags people already follow, so a post reaches the feeds built on them. The site profile's
 * `hashtags` of each topic (shared/site-profile.json), not a model's choice; a subtopic takes its
 * parent's tags.
 */
import { config } from '../config.js'
import type { SiteProfile } from '../lib/siteProfile.js'

/** Hashtags per top-level topic slug, without the `#`, from the profile's topics; a topic without any is left out. */
export function topicHashtagsOf(topics: SiteProfile['topics']): Readonly<Record<string, readonly string[]>> {
  return Object.fromEntries(topics.filter(topic => topic.hashtags?.length).map(topic => [topic.slug, topic.hashtags!]))
}

export const TOPIC_HASHTAGS = topicHashtagsOf(config.site.topics)

/** A story's topic as a draft reads it: its slug and its parent's, where they were read. */
export interface HashtagTopic {
  slug?: string
  parent?: { slug: string } | null
}

/** The hashtags of the story's top-level topic; none without a topic or for one the profile gives none. */
export function topicHashtags(issue: HashtagTopic | null | undefined): string[] {
  const slug = issue?.parent?.slug ?? issue?.slug
  // An own key only: a slug such as "constructor" must not reach the object's prototype
  return slug && Object.hasOwn(TOPIC_HASHTAGS, slug) ? [...TOPIC_HASHTAGS[slug]!] : []
}
