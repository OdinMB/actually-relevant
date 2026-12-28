/**
 * The hashtags a story's Bluesky post carries, from its top-level topic (.context/bluesky.md, "Post
 * Format"): tags people already follow, so a post reaches the feeds built on them. A code map, not a
 * model's choice; a subtopic takes its parent's tags.
 */

/** Hashtags per top-level topic slug, without the `#`. */
export const TOPIC_HASHTAGS: Readonly<Record<string, readonly string[]>> = {
  'planet-climate': ['Climate'],
  'human-development': ['GlobalDevelopment'],
  'science-technology': ['Science'],
  'existential-threats': ['GlobalRisks'],
}

/** A story's topic as a draft reads it: its slug and its parent's, where they were read. */
export interface HashtagTopic {
  slug?: string
  parent?: { slug: string } | null
}

/** The hashtags of the story's top-level topic; none without a topic or for one the map does not know. */
export function topicHashtags(issue: HashtagTopic | null | undefined): string[] {
  const slug = issue?.parent?.slug ?? issue?.slug
  // An own key only: a slug such as "constructor" must not reach the object's prototype
  return slug && Object.hasOwn(TOPIC_HASHTAGS, slug) ? [...TOPIC_HASHTAGS[slug]!] : []
}
