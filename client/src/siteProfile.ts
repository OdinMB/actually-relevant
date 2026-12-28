/**
 * Who this site is, from shared/site-profile.json: the one file a fork edits (`.context/site-profile.md`).
 * The server reads and validates the same file at startup (server/src/lib/siteProfile.ts, whose
 * tests check every field); the client takes it in at build time, so a change needs a new build.
 * Read it through `config.ts` and `lib/seo.tsx`, not here.
 */
import profileJson from '../../shared/site-profile.json'

/** The topic colors with a palette and a pattern (lib/category-colors.ts, lib/category-patterns.tsx). */
export type TopicColorName = 'amber' | 'teal' | 'red' | 'indigo'

export interface SiteTopic {
  slug: string
  name: string
  color: TopicColorName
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
  siteUrl: string
  apiUrl: string
  operator: Person & { email: string; editoriallyResponsible: Person; founderProfile: boolean }
  crawler: { productToken: string; infoUrl: string }
  support: { url: string; cta: string; pitch: string } | null
  social: { githubRepo: string; bluesky: string | null; mastodon: string | null; applePodcasts: string | null }
  topics: SiteTopic[]
}

export const SITE_PROFILE: SiteProfile = profileJson as SiteProfile

/** The top-level topics' slugs, in the order the homepage, the menu and the topic lists show them. */
export const TOPIC_SLUGS = SITE_PROFILE.topics.map(topic => topic.slug)

/** The color the profile gives a top-level topic; undefined for any other slug. */
export function topicColorName(slug: string): TopicColorName | undefined {
  return SITE_PROFILE.topics.find(topic => topic.slug === slug)?.color
}

/** A Mastodon profile address as the handle `fediverse:creator` takes: https://mastodon.social/@name -> @name@mastodon.social. */
export function mastodonHandle(profileUrl: string): string {
  const url = new URL(profileUrl)
  return `${url.pathname.replace(/^\//, '').replace(/\/$/, '')}@${url.host}`
}
