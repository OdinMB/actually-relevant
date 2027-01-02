/**
 * Who this site is, from shared/site-profile.json: the one file a fork edits (`.context/site-profile.md`).
 * The server reads and validates the same file at startup (server/src/lib/siteProfile.ts); the client
 * takes it in at build time, so a change needs a new build, and the build ships the operator's
 * details as character codes and none of the file's notes (lib/siteProfileModule.ts). The name, brand
 * and links are read through `config.ts` and `lib/seo.tsx`; topics, the crawler and the operator here.
 */
import profileJson from '../../shared/site-profile.json'

/** The topic colors with a palette and a pattern (lib/category-colors.ts, lib/category-patterns.tsx). */
export type TopicColorName = 'amber' | 'teal' | 'red' | 'indigo'

export interface SiteTopic {
  slug: string
  name: string
  color: TopicColorName
  /** The hashtags of the topic's Bluesky posts; only the server reads them. */
  hashtags?: string[]
}

interface Person {
  name: string
  postalAddress: string[]
}

export interface SiteProfile {
  name: string
  titleTagline: string
  claim: string
  claimSupport: string
  upliftingEditionName: string
  /** The BCP 47 tag readers get; English when left out (`.context/site-profile.md`, "Language"). The server validates it. */
  language?: string
  siteUrl: string
  apiUrl: string
  operator: Person & { email: string; editoriallyResponsible: Person; founderProfile: boolean }
  crawler: { productToken: string; infoUrl: string }
  support: { url: string; cta: string; pitch: string } | null
  social: { githubRepo: string; bluesky: string | null; mastodon: string | null; applePodcasts: string | null }
  /** Visitor statistics (lib/analytics.ts); none counted when left out or null. */
  analytics?: { pirschCode: string | null }
  topics: SiteTopic[]
}

export const SITE_PROFILE: SiteProfile = profileJson as SiteProfile

/** The site's language tag: `<html lang>`, the JSON-LD's `inLanguage`. */
export const SITE_LANGUAGE = SITE_PROFILE.language ?? 'en'

/** The locale to format a reader's dates in: "en-US" for English left at "en", what the site formatted in before it had a language. */
export function localeFor(language: string | undefined): string {
  return !language || language === 'en' ? 'en-US' : language
}

/** The locale reader-facing dates are formatted in. The admin's own dates and counts stay en-US. */
export const SITE_LOCALE = localeFor(SITE_PROFILE.language)

/** The top-level topics' slugs, in the order the homepage, the menu and the topic lists show them. */
export const TOPIC_SLUGS = SITE_PROFILE.topics.map(topic => topic.slug)

/** The profile's topic at `index`, counting round a shorter list: documentation examples name the site's own topics. */
export function exampleTopic(index: number): SiteTopic {
  const topic = SITE_PROFILE.topics[index % SITE_PROFILE.topics.length]
  if (!topic) throw new Error('the site profile lists no topics')
  return topic
}

/** The color the profile gives a top-level topic; undefined for any other slug. */
export function topicColorName(slug: string): TopicColorName | undefined {
  return SITE_PROFILE.topics.find(topic => topic.slug === slug)?.color
}

/** A Mastodon profile address as the handle `fediverse:creator` takes: https://mastodon.social/@name -> @name@mastodon.social. */
export function mastodonHandle(profileUrl: string): string {
  const url = new URL(profileUrl)
  return `${url.pathname.replace(/^\//, '').replace(/\/$/, '')}@${url.host}`
}
