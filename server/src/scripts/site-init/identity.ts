/**
 * The names `site:init` derives from a new site's name and address: its crawler token, its Render
 * service names, its domains and its podcast feeds' permanent GUIDs.
 */
import { createHash } from 'crypto'

/** The Podcasting 2.0 namespace a feed's `podcast:guid` is made in (podcastindex.org namespace docs). */
export const PODCAST_GUID_NAMESPACE = 'ead4c236-bf58-58c6-a2c6-a6b28d128cb6'

/** The name's ASCII letters and digits as words, accents and apostrophes dropped ("Ñandú" is "Nandu", "People's" "Peoples"). */
function asciiWords(name: string): string[] {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f'\u2019]/g, '')
    .split(/[^A-Za-z0-9]+/)
    .filter(word => word !== '')
}

/** A robots.txt product token from the site's name, its words joined and each capitalized; null when none is left. */
export function crawlerToken(name: string): string | null {
  const words = asciiWords(name)
  return words.length === 0 ? null : words.map(word => word.charAt(0).toUpperCase() + word.slice(1)).join('')
}

/** The site's name as lowercase hyphenated words, for the Render service names; null when none is left. */
export function serviceSlug(name: string): string | null {
  const words = asciiWords(name)
  return words.length === 0 ? null : words.join('-').toLowerCase()
}

/** The static site's Render service name: the name's slug, else the site host's first label other than `www`. */
export function serviceName(name: string, siteUrl: string): string {
  const labels = new URL(siteUrl).hostname.split('.')
  return serviceSlug(name) ?? ((labels[0] === 'www' ? labels[1] : labels[0]) as string)
}

/** The static site's custom domains: an apex domain ("example.org") with its www name, any other host alone. */
export function siteDomains(siteUrl: string): string[] {
  const host = new URL(siteUrl).hostname
  return host.split('.').length === 2 ? [host, `www.${host}`] : [host]
}

/** A name-based UUID (RFC 4122 version 5, SHA-1) of a name in a namespace. */
export function uuidV5(namespace: string, name: string): string {
  const hash = createHash('sha1')
    .update(Buffer.concat([Buffer.from(namespace.replace(/-/g, ''), 'hex'), Buffer.from(name, 'utf8')]))
    .digest()
  hash[6] = ((hash[6] as number) & 0x0f) | 0x50
  hash[8] = ((hash[8] as number) & 0x3f) | 0x80
  const hex = hash.toString('hex', 0, 16)
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

/** A podcast feed's GUID: the UUIDv5 of its address without the scheme, as Podcasting 2.0 asks. */
export function podcastFeedGuid(siteUrl: string, feedFile: string): string {
  return uuidV5(PODCAST_GUID_NAMESPACE, `${siteUrl.replace(/^[a-z]+:\/\//i, '')}/${feedFile}`)
}
