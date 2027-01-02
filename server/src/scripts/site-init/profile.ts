/**
 * A new site's profile (shared/site-profile.json, `.context/site-profile.md`) from the flags of
 * `site:init` and a starter kit, built on the profile it replaces so the file's notes stay. Checked
 * with the server's own schema before anything is written.
 */
import { ZodError } from 'zod'
import { parseSiteProfile, TOPIC_COLOR_NAMES } from '../../lib/siteProfile.js'
import { isUpstreamProfile } from '../../lib/upstreamSite.js'
import type { Kit } from '../kits/kit.js'
import type { SiteInitOptions } from './args.js'
import { crawlerToken, podcastFeedGuid } from './identity.js'

type Json = Record<string, unknown>

export interface BuiltProfile {
  profile: Json
  /** Fields holding a TODO placeholder, because no flag gave them. */
  placeholders: string[]
  /** Fields the script filled with a value of its own, for the person to check. */
  derived: string[]
  /** Whether the podcast feed GUIDs are the replaced profile's (a fork's own, permanent once public) rather than new ones. */
  guidsKept: boolean
}

/** The reader-facing texts the script writes in English when no flag gives them, with the flag that does. */
export const TEXT_FLAGS = {
  titleTagline: '--tagline',
  claim: '--claim',
  claimSupport: '--claim-support',
  upliftingEditionName: '--uplifting-name',
} as const

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * The two feed GUIDs of the profile being replaced, when they are a fork's own: a feed's GUID never
 * changes once the feed is public, even when its address moves. This site's are never kept, and a
 * profile without two valid ones gives none.
 */
function forkGuids(base: Json): { full: string; uplifting: string } | null {
  if (isUpstreamProfile({ name: String(base.name), siteUrl: String(base.siteUrl) })) return null
  const full = child(child(base, 'podcast'), 'feedGuid')
  const uplifting = child(child(child(base, 'podcast'), 'uplifting'), 'feedGuid')
  return typeof full === 'string' && typeof uplifting === 'string' && UUID.test(full) && UUID.test(uplifting) ? { full, uplifting } : null
}

const isRecord = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
/** The `$comment` of an object of the profile being replaced, to carry over. */
const note = (value: unknown): Json => (isRecord(value) && typeof value.$comment === 'string' ? { $comment: value.$comment } : {})
const child = (value: unknown, key: string): unknown => (isRecord(value) ? value[key] : undefined)

function hostOf(siteUrl: string): string {
  try {
    return new URL(siteUrl).hostname
  } catch {
    throw new Error(`--site-url is not an address: ${siteUrl}`)
  }
}

export function buildSiteProfile(options: SiteInitOptions, kit: Kit, base: Json): BuiltProfile {
  const host = hostOf(options.siteUrl)
  const token = options.crawlerToken ?? crawlerToken(options.name)
  if (token === null) throw new Error("the site's name has no letter or digit for the crawler's robots.txt token: pass --crawler-token")

  const placeholders: string[] = []
  const orPlaceholder = <T>(given: T | undefined, field: string, placeholder: T): T => {
    if (given !== undefined) return given
    placeholders.push(field)
    return placeholder
  }
  const operatorName = orPlaceholder(options.operator.name, 'operator.name', 'TODO: the name of the person or organization running the site')
  const address = orPlaceholder(options.operator.address.length > 0 ? options.operator.address : undefined, 'operator.postalAddress', [
    'TODO: street',
    'TODO: postcode and city',
  ])
  const email = orPlaceholder(options.operator.email, 'operator.email', `todo-contact@${host}`)
  const derived = [
    ...(options.tagline === undefined ? ['titleTagline'] : []),
    ...(options.claim === undefined ? ['claim'] : []),
    ...(options.claimSupport === undefined ? ['claimSupport'] : []),
    ...(options.upliftingName === undefined ? ['upliftingEditionName'] : []),
    'podcast.audioBaseUrl',
    'podcast.artworkUrl',
  ]
  const upliftingName = options.upliftingName ?? `${options.name} Good News`
  const audioBaseUrl = `https://audio.${host.replace(/^www\./, '')}`

  const podcast = child(base, 'podcast')
  const kept = forkGuids(base)
  const guids = kept ?? { full: podcastFeedGuid(options.siteUrl, 'podcast.xml'), uplifting: podcastFeedGuid(options.siteUrl, 'podcast-uplifting.xml') }
  const baseTopics = child(base, 'topics')
  const topics = kit.issues
    .filter(issue => issue.parentSlug === null)
    .map((issue, i) => ({
      ...(i === 0 && Array.isArray(baseTopics) ? note(baseTopics[0]) : {}),
      slug: issue.slug,
      name: issue.name,
      color: TOPIC_COLOR_NAMES[i % TOPIC_COLOR_NAMES.length],
    }))

  const profile: Json = {
    ...note(base),
    name: options.name,
    titleTagline: options.tagline ?? kit.name,
    claim: options.claim ?? `News on ${kit.name}.`,
    claimSupport: options.claimSupport ?? 'Curated by AI.',
    upliftingEditionName: upliftingName,
    language: options.language ?? 'en',
    siteUrl: options.siteUrl,
    apiUrl: options.apiUrl,
    operator: {
      ...note(child(base, 'operator')),
      name: operatorName,
      postalAddress: address,
      email,
      editoriallyResponsible: { name: operatorName, postalAddress: address },
      founderProfile: false,
    },
    crawler: { ...note(child(base, 'crawler')), productToken: token, infoUrl: options.siteUrl },
    support: null,
    social: { ...note(child(base, 'social')), githubRepo: options.githubRepo, bluesky: null, mastodon: null, applePodcasts: null },
    // Never the replaced site's: a fork's visitors would count in its statistics
    analytics: { ...note(child(base, 'analytics')), pirschCode: null },
    podcast: {
      ...note(podcast),
      showTitle: options.name,
      showAuthor: options.name,
      ownerEmail: email,
      audioBaseUrl,
      artworkUrl: `${audioBaseUrl}/show/artwork.jpg`,
      feedGuid: guids.full,
      categories: [{ name: 'News' }],
      listenLinks: [],
      uplifting: {
        ...note(child(podcast, 'uplifting')),
        showTitle: upliftingName,
        artworkUrl: '',
        feedGuid: guids.uplifting,
        listenLinks: [],
      },
    },
    topics,
  }

  try {
    parseSiteProfile(profile)
  } catch (err) {
    if (err instanceof ZodError)
      throw new Error(`the profile would not load: ${err.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ')}`, { cause: err })
    throw err
  }
  return { profile, placeholders, derived, guidsKept: kept !== null }
}

/** The widest line a short object or list is kept on, as the repository's Prettier width. */
const WIDTH = 160

/** A value on one line (`{ "a": 1 }`, `[1, 2]`), or null when it carries a note, which gets lines of its own. */
function inline(value: unknown): string | null {
  if (!isRecord(value) && !Array.isArray(value)) return JSON.stringify(value)
  if (isRecord(value) && '$comment' in value) return null
  const parts = (Array.isArray(value) ? value : Object.values(value)).map(inline)
  if (parts.some(part => part === null)) return null
  if (Array.isArray(value)) return `[${parts.join(', ')}]`
  const keys = Object.keys(value)
  return keys.length === 0 ? '{}' : `{ ${keys.map((key, i) => `${JSON.stringify(key)}: ${parts[i]}`).join(', ')} }`
}

function format(value: unknown, indent: string, lead: number): string {
  const short = inline(value)
  if (short !== null && lead + short.length + 1 <= WIDTH) return short
  if (!isRecord(value) && !Array.isArray(value)) return JSON.stringify(value)
  const inner = `${indent}  `
  const lines = Array.isArray(value)
    ? value.map(item => `${inner}${format(item, inner, inner.length)}`)
    : Object.entries(value).map(([key, item]) => `${inner}${JSON.stringify(key)}: ${format(item, inner, inner.length + key.length + 4)}`)
  const [open, close] = Array.isArray(value) ? ['[', ']'] : ['{', '}']
  return `${open}\n${lines.join(',\n')}\n${indent}${close}`
}

/** JSON as the profile is written by hand: short objects and lists on one line, the rest two-space indented. */
export function formatJson(value: unknown): string {
  return `${format(value, '', 0)}\n`
}
