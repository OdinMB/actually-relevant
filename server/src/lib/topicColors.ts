import { config } from '../config.js'
import type { SiteProfile, TopicColorName } from './siteProfile.js'

/**
 * The hex of each topic color the site profile may name, as the website draws it (the `hex` values in
 * client/src/lib/category-colors.ts): the dot before a topic's name in the newsletter email and the
 * section preview images.
 */
const PALETTE_HEX: Readonly<Record<TopicColorName, string>> = {
  amber: '#fbbf24',
  teal: '#2dd4bf',
  red: '#f87171',
  indigo: '#818cf8',
}

/** Each top-level topic's accent color, by slug, from the site profile's topics. */
export function topicColorsOf(topics: SiteProfile['topics']): Readonly<Record<string, string>> {
  return Object.fromEntries(topics.map(topic => [topic.slug, PALETTE_HEX[topic.color]]))
}

export const TOPIC_COLORS = topicColorsOf(config.site.topics)

/** Any other topic, a subtopic included, gets the brand pink. */
export const DEFAULT_TOPIC_COLOR = '#f472b6'

export function topicColor(slug: string): string {
  // An own key only: a slug such as "constructor" must not reach the object's prototype
  return Object.hasOwn(TOPIC_COLORS, slug) ? TOPIC_COLORS[slug]! : DEFAULT_TOPIC_COLOR
}
