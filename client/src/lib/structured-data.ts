import type { PublicOverview, PublicOverviewEntry, PublicPodcastEpisode, PublicStory, PublicStoryUpdate } from '@shared/types'
import { storyOgImageUrl, type PublicIssue } from './api'
import { BLUESKY_PROFILE_URL, GITHUB_REPO_URL, MASTODON_PROFILE_URL } from '../config'
import { markdownToPlainText } from './plainText'
import { podcastTranscriptPath, PODCAST_SHOWS } from './podcast'
import { SEO } from './seo'
import { SITE_LANGUAGE } from '../siteProfile'

const LOGO_URL = `${SEO.siteUrl}/images/logo.png`

/**
 * The schemas' `inLanguage`: the profile's language, left out for "en", so this site's JSON-LD is what
 * it was before the profile had a language (`.context/site-profile.md`, "Language").
 */
export const inLanguage = (language: string): { inLanguage?: string } => (language === 'en' ? {} : { inLanguage: language })

const SITE_IN_LANGUAGE = inLanguage(SITE_LANGUAGE)

// `<`, `>`, `&` and the two JS line terminators U+2028 / U+2029 (built from
// char codes so the source file stays plain ASCII).
const JSON_LD_UNSAFE = new RegExp(`[<>&${String.fromCharCode(0x2028, 0x2029)}]`, 'g')

/**
 * Serializes a schema for a `<script type="application/ld+json">` element.
 * Titles and summaries come from crawled text, so plain `JSON.stringify` could
 * carry a `</script>` that closes the element early in prerendered HTML. Each
 * unsafe character becomes a JSON `\uXXXX` escape, so the parsed value is unchanged.
 * Every JSON-LD script goes through this, whether via `StructuredData` or Helmet.
 */
export function toJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(JSON_LD_UNSAFE, ch => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`)
}

const publisher = {
  '@type': 'Organization',
  name: SEO.siteName,
  url: SEO.siteUrl,
  logo: {
    '@type': 'ImageObject',
    url: LOGO_URL,
  },
}

/** The day of a story's newest Update (they come newest first), or null for a story never updated: its modified date for search engines. */
export const lastUpdated = (updates: readonly Pick<PublicStoryUpdate, 'date'>[] | undefined): string | null => updates?.[0]?.date ?? null

/** `updates`: the story's Updates, newest first; the newest one's day is the article's `dateModified`. */
export function buildArticleSchema(story: PublicStory, updates?: readonly Pick<PublicStoryUpdate, 'date'>[]) {
  const displayTitle = story.titleLabel && story.title ? `${story.titleLabel}: ${story.title}` : story.title || ''
  const issueName = story.issue?.name ?? story.feed?.issue?.name ?? 'News'
  const modified = lastUpdated(updates)

  return {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    ...SITE_IN_LANGUAGE,
    headline: displayTitle.slice(0, 110),
    description: (markdownToPlainText(story.summary ?? '') || displayTitle).slice(0, 200),
    datePublished: story.datePublished || story.dateCrawled,
    ...(modified ? { dateModified: modified } : {}),
    author: {
      '@type': 'Organization',
      name: SEO.siteName,
      url: SEO.siteUrl,
    },
    publisher,
    // The page that explains that AI writes and selects the story text
    publishingPrinciples: `${SEO.siteUrl}/methodology`,
    mainEntityOfPage: `${SEO.siteUrl}/stories/${story.slug}`,
    // The story's own preview image, the page's og:image
    image: storyOgImageUrl(story.slug),
    articleSection: issueName,
  }
}

export function buildWebSiteSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    ...SITE_IN_LANGUAGE,
    name: SEO.siteName,
    url: SEO.siteUrl,
    description: SEO.defaultDescription,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${SEO.siteUrl}/search?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  }
}

export function buildOrganizationSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SEO.siteName,
    url: SEO.siteUrl,
    logo: LOGO_URL,
    // The project's own profiles, so search engines tie them to the site; a link the profile leaves out is left out
    sameAs: [BLUESKY_PROFILE_URL, MASTODON_PROFILE_URL, GITHUB_REPO_URL].filter((url): url is string => url !== null),
  }
}

export function buildCollectionPageSchema(issue: PublicIssue) {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    ...SITE_IN_LANGUAGE,
    name: `${issue.name} - ${SEO.siteName}`,
    description: (issue.intro || issue.description).slice(0, 200),
    url: `${SEO.siteUrl}/issues/${issue.slug}`,
    isPartOf: {
      '@type': 'WebSite',
      name: SEO.siteName,
    },
  }
}

/** A published podcast episode, described on its transcript page. */
export function buildPodcastEpisodeSchema(
  episode: Pick<PublicPodcastEpisode, 'id' | 'title' | 'summary' | 'publishedAt' | 'durationSec' | 'audioUrl' | 'edition'>,
) {
  const sec = episode.durationSec
  const show = PODCAST_SHOWS[episode.edition]
  return {
    '@context': 'https://schema.org',
    '@type': 'PodcastEpisode',
    ...SITE_IN_LANGUAGE,
    name: episode.title,
    description: episode.summary.slice(0, 200),
    datePublished: episode.publishedAt,
    url: `${SEO.siteUrl}${podcastTranscriptPath(episode.id)}`,
    ...(sec != null ? { timeRequired: `PT${Math.floor(sec / 60)}M${sec % 60}S` } : {}),
    associatedMedia: { '@type': 'MediaObject', contentUrl: episode.audioUrl, encodingFormat: 'audio/mpeg' },
    partOfSeries: {
      '@type': 'PodcastSeries',
      name: episode.edition === 'uplifting' ? show.name : SEO.siteName,
      url: `${SEO.siteUrl}${show.path}`,
      webFeed: `${SEO.siteUrl}${show.feedPath}`,
    },
    publisher,
    // The page that explains that AI writes the episodes
    publishingPrinciples: `${SEO.siteUrl}/methodology`,
  }
}

/**
 * An ongoing story's page: a collection of our stories on one development, newest first, last
 * changed when its last story, its "Where this stands" or an editor's Close came.
 */
export function buildOverviewSchema(
  overview: Pick<PublicOverview, 'slug' | 'title' | 'lastChange' | 'since'> & { entries: Pick<PublicOverviewEntry, 'slug' | 'title'>[] },
  description: string,
) {
  const url = `${SEO.siteUrl}/ongoing/${encodeURIComponent(overview.slug)}`
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    ...SITE_IN_LANGUAGE,
    name: overview.title,
    description: description.slice(0, 200),
    url,
    dateCreated: overview.since,
    dateModified: overview.lastChange,
    isPartOf: { '@type': 'WebSite', name: SEO.siteName, url: SEO.siteUrl },
    publisher,
    // The page that explains that AI writes the summary and orders the timeline
    publishingPrinciples: `${SEO.siteUrl}/methodology`,
    mainEntity: {
      '@type': 'ItemList',
      itemListOrder: 'https://schema.org/ItemListOrderDescending',
      numberOfItems: overview.entries.length,
      itemListElement: overview.entries.map((entry, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: entry.title,
        url: `${SEO.siteUrl}/stories/${encodeURIComponent(entry.slug)}`,
      })),
    },
  }
}

/**
 * The year in review (`/year/<year>`): a collection of the year's top stories (picked, or the highest rated by the rule), each once, in
 * the order the page shows them. Stories without a page (no slug) are left out.
 */
export function buildYearReviewSchema(
  review: { year: number; name: string; description: string },
  stories: Pick<PublicStory, 'slug' | 'title' | 'sourceTitle'>[],
) {
  const listed = stories.filter((story): story is typeof story & { slug: string } => !!story.slug)
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    ...SITE_IN_LANGUAGE,
    name: review.name,
    description: review.description.slice(0, 200),
    url: `${SEO.siteUrl}/year/${review.year}`,
    temporalCoverage: String(review.year),
    isPartOf: { '@type': 'WebSite', name: SEO.siteName, url: SEO.siteUrl },
    publisher,
    // The page that explains that AI rates and selects the stories and writes their text
    publishingPrinciples: `${SEO.siteUrl}/methodology`,
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: listed.length,
      itemListElement: listed.map((story, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: story.title || story.sourceTitle,
        url: `${SEO.siteUrl}/stories/${encodeURIComponent(story.slug)}`,
      })),
    },
  }
}

export function buildBreadcrumbSchema(items: { name: string; url?: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      ...(item.url ? { item: item.url } : {}),
    })),
  }
}
