/**
 * Each show's podcast RSS document and its cache. Hand-built RSS 2.0 with the itunes, podcast
 * (Podcasting 2.0), atom and content namespaces (ADR-0010): the channel and every item carry
 * `<podcast:txt purpose="ai-content">true</podcast:txt>`, every item description starts with the
 * episode's AI line, the GUID is the row id and the enclosure the CDN URL with its exact byte length.
 * The channel's identity (title, links, `podcast:guid`, artwork) is the show's own.
 */
import { createHash } from 'node:crypto'
import type { PodcastEdition } from '@prisma/client'
import { config } from '../config.js'
import { TTLCache, cached } from '../lib/cache.js'
import { registerPublicCache } from '../lib/publicCaches.js'
import { SITE_LANGUAGE } from '../lib/siteLanguage.js'
import { prepareRepresentation, type Representation } from '../lib/httpRepresentation.js'
import { escapeXml } from '../lib/xml.js'
import { episodeDescriptionHtml, episodeDescriptionText, podcastShowInfo, type PodcastCategory, type PublishedEpisode } from './podcastShow.js'

const NAMESPACES = [
  'xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"',
  'xmlns:podcast="https://podcastindex.org/namespace/1.0"',
  'xmlns:atom="http://www.w3.org/2005/Atom"',
  'xmlns:content="http://purl.org/rss/1.0/modules/content/"',
].join(' ')

const AI_CONTENT_TXT = '<podcast:txt purpose="ai-content">true</podcast:txt>'

/** `<name>escaped text</name>` */
const el = (name: string, text: string) => `<${name}>${escapeXml(text)}</${name}>`

/** HH:MM:SS, as Apple recommends for itunes:duration. */
export function formatItunesDuration(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec))
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
}

function categoryXml({ name, subcategory }: PodcastCategory): string {
  const open = `<itunes:category text="${escapeXml(name)}"`
  return subcategory ? `${open}><itunes:category text="${escapeXml(subcategory)}"/></itunes:category>` : `${open}/>`
}

function itemXml(episode: PublishedEpisode, artworkUrl: string): string {
  const parts = [
    el('title', episode.title),
    el('itunes:title', episode.title),
    el('description', episodeDescriptionText(episode)),
    el('content:encoded', episodeDescriptionHtml(episode)),
    // The episode's own page (Apple asks for one per episode), not the show page the channel links.
    el('link', `${config.siteUrl}/podcast/${encodeURIComponent(episode.id)}/transcript`),
    `<guid isPermaLink="false">${escapeXml(episode.id)}</guid>`,
    el('pubDate', episode.publishedAt.toUTCString()),
    `<enclosure url="${escapeXml(episode.audioUrl)}" length="${episode.audioBytes}" type="audio/mpeg"/>`,
    ...(episode.durationSec != null ? [el('itunes:duration', formatItunesDuration(episode.durationSec))] : []),
    el('itunes:episodeType', 'full'),
    el('itunes:explicit', 'false'),
    `<itunes:image href="${escapeXml(artworkUrl)}"/>`,
    ...(episode.transcriptUrl
      ? [`<podcast:transcript url="${escapeXml(episode.transcriptUrl)}" type="text/vtt" language="${escapeXml(SITE_LANGUAGE)}"/>`]
      : []),
    // Episodes made before chapters existed have none; apps then fall back to their own.
    ...(episode.chaptersUrl ? [`<podcast:chapters url="${escapeXml(episode.chaptersUrl)}" type="application/json+chapters"/>`] : []),
    AI_CONTENT_TXT,
  ]
  return `<item>${parts.join('')}</item>`
}

/**
 * The show's feed for the given published episodes (newest first). Pure; an empty list is a valid feed.
 */
export function buildPodcastFeedXml(episodes: PublishedEpisode[], edition: PodcastEdition, now: Date = new Date()): string {
  const show = podcastShowInfo(edition)
  const channel = [
    el('title', show.title),
    el('link', show.link),
    `<atom:link href="${escapeXml(show.feedUrl)}" rel="self" type="application/rss+xml"/>`,
    el('description', show.description),
    el('itunes:summary', show.description),
    el('language', SITE_LANGUAGE),
    el('copyright', `© ${now.getUTCFullYear()} ${show.author}`),
    el('lastBuildDate', now.toUTCString()),
    el('itunes:author', show.author),
    `<itunes:owner>${el('itunes:name', show.author)}${el('itunes:email', show.ownerEmail)}</itunes:owner>`,
    `<itunes:image href="${escapeXml(show.artworkUrl)}"/>`,
    `<image>${el('url', show.artworkUrl)}${el('title', show.title)}${el('link', show.link)}</image>`,
    ...show.categories.map(categoryXml),
    el('itunes:explicit', 'false'),
    el('itunes:type', 'episodic'),
    `<podcast:locked owner="${escapeXml(show.ownerEmail)}">no</podcast:locked>`,
    el('podcast:guid', show.feedGuid),
    // No funding tag when the site profile names no donation page
    ...(config.links.kofi ? [`<podcast:funding url="${escapeXml(config.links.kofi)}">${escapeXml(config.donation.cta)}</podcast:funding>`] : []),
    `<podcast:updateFrequency rrule="${escapeXml(config.podcast.updateFrequency.rrule)}">${escapeXml(config.podcast.updateFrequency.label)}</podcast:updateFrequency>`,
    AI_CONTENT_TXT,
    ...episodes.map(episode => itemXml(episode, show.artworkUrl)),
  ]
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" ${NAMESPACES}><channel>${channel.join('')}</channel></rss>\n`
}

const feedCache = new TTLCache<Representation>(config.feed.cacheMaxAge * 1000)
registerPublicCache('podcast-feed', feedCache)
/** One cache slot per show. */
const CACHE_SLOTS: Record<PodcastEdition, string> = { full: 'podcast-feed', uplifting: 'podcast-feed-uplifting' }

/** Fixed date for comparing content: the document without its build date. */
const CONTENT_ONLY = new Date(0)

/**
 * When this process last saw each show's feed content change. A rebuild that finds the same content
 * keeps the date, so lastBuildDate, Last-Modified and the ETag stay put and apps get their 304. After
 * a restart the date is the first build's: never earlier than a real change (a config change, an
 * unpublish), at the cost of one full refetch per deploy.
 */
const contentStates: Partial<Record<PodcastEdition, { hash: string; changedAt: Date }>> = {}

function contentChangedAt(episodes: PublishedEpisode[], edition: PodcastEdition, now: Date): Date {
  const hash = createHash('sha256')
    .update(buildPodcastFeedXml(episodes, edition, CONTENT_ONLY))
    .digest('hex')
  const state = contentStates[edition]
  if (state?.hash === hash) return state.changedAt
  const changedAt = new Date(Math.floor(now.getTime() / 1000) * 1000)
  contentStates[edition] = { hash, changedAt }
  return changedAt
}

/**
 * The show's feed, ready to serve (body, gzip and deflate, ETag, Last-Modified), cached in-process for
 * `config.feed.cacheMaxAge`; `load` reads its published episodes. lastBuildDate is the time the
 * content last changed, so it matches Last-Modified.
 */
export function getFeed(edition: PodcastEdition, load: () => Promise<PublishedEpisode[]>, now: Date = new Date()): Promise<Representation> {
  return cached(feedCache, CACHE_SLOTS[edition], async () => {
    const episodes = await load()
    const changedAt = contentChangedAt(episodes, edition, now)
    return prepareRepresentation(buildPodcastFeedXml(episodes, edition, changedAt), changedAt)
  })
}

/** Drop both shows' cached feeds, so the next request rebuilds them (after a publish, an unpublish or an AI-line change). */
export function invalidateFeedCache(): void {
  for (const slot of Object.values(CACHE_SLOTS)) feedCache.invalidate(slot)
}
