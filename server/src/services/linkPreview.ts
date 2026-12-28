/**
 * Link previews for the site's pages that are not prerendered (.context/seo.md, "Link previews").
 * A crawler that runs no JavaScript would see only index.html's homepage tags there, so the static
 * site's rewrites send these pages to the backend, which answers with the built client's app shell
 * (its index.html before any page is prerendered into it: an empty app root and no homepage head;
 * fetched from the static site and cached briefly) carrying the page's own title, description,
 * canonical, og:* and twitter:* tags in its head.
 *
 * This module is what every such page shares: the shell, the tags and the failure rule. What each
 * page's tags say is in `pagePreviews.ts` (and `storyPreview.ts` for stories). Anything that goes
 * wrong leaves the shell unchanged.
 */
import { config } from '../config.js'
import { createLogger } from '../lib/logger.js'
import { withRetry } from '../lib/retry.js'
import { BoundedCache } from '../lib/boundedCache.js'
import { registerPublicCache } from '../lib/publicCaches.js'
import { escapeHtml } from '../lib/xml.js'
import { cutAtWord } from '../lib/plainText.js'

const log = createLogger('link-preview')

export const SITE_NAME = 'Actually Relevant'

export interface PreviewImage {
  url: string
  /** og:image:type, where it is known. */
  type?: string
  width: number
  height: number
}

/** What a page's head says about it: the values its Helmet sets. */
export interface LinkPreview {
  /** The document's `<title>`. */
  documentTitle: string
  /** og:title and twitter:title. */
  title: string
  /** Plain text. Cut at a word to 160 characters for `description`, to 200 for og:description and twitter:description. */
  description: string
  /** The page's address on the site: og:url and the canonical link, as every page's head names itself. */
  url: string
  type: 'article' | 'website'
  image: PreviewImage
  /** article:author. Only story pages carry one. */
  author?: string
  /** article:published_time, ISO 8601. */
  publishedTime?: string
}

// --- The shell ---

interface Shell {
  html: string
  /** The shell cut once at `</head>`, its own page tags taken out (`splitShell`); null when it has no head. */
  parts: ShellParts | null
  etag: string | null
  lastModified: string | null
  fetchedAt: number
}

interface ShellParts {
  head: string
  rest: string
}

let shell: Shell | null = null
let inflight: Promise<string | null> | null = null
// Clearing only marks the shell stale: the next request revalidates it and keeps the last good copy if the fetch fails
registerPublicCache('client-shell', {
  get size() {
    return shell ? 1 : 0
  },
  clear() {
    if (shell) shell = { ...shell, fetchedAt: 0 }
  },
})

class ShellFetchError extends Error {
  constructor(public response: { status: number }) {
    super(`shell fetch failed with HTTP ${response.status}`)
  }
}

async function fetchShell(previous: Shell | null): Promise<Shell> {
  const headers: Record<string, string> = { Accept: 'text/html' }
  if (previous?.etag) headers['If-None-Match'] = previous.etag
  if (previous?.lastModified) headers['If-Modified-Since'] = previous.lastModified
  const res = await withRetry(
    async () => {
      const response = await fetch(config.storyPreview.shellUrl, {
        headers,
        signal: AbortSignal.timeout(config.storyPreview.shellFetchTimeoutMs),
      })
      if (response.status >= 500) throw new ShellFetchError(response)
      return response
    },
    { retries: 1, baseDelayMs: 200 },
  )
  if (res.status === 304 && previous) return { ...previous, fetchedAt: Date.now() }
  if (!res.ok) throw new ShellFetchError(res)
  const html = await res.text()
  if (!/<\/head>/i.test(html) || !/<div id="root"/.test(html)) throw new Error('shell is not the client index.html')
  const problems = shellProblems(html)
  // Once per shell, not on each revalidation: until a client build has written the file, the static site answers with the homepage
  if (problems.length > 0 && previous?.html !== html) {
    log.warn(
      { url: config.storyPreview.shellUrl, problems },
      'the fetched shell is not the empty app shell: link-preview pages carry its content until their script runs',
    )
  }
  return { html, parts: splitShell(html), etag: res.headers.get('etag'), lastModified: res.headers.get('last-modified'), fetchedAt: Date.now() }
}

/** What makes a fetched shell more than the build's empty app shell (ADR-0091); served anyway, since it still boots the app. */
function shellProblems(html: string): string[] {
  return [
    ...(/<div id="root"[^>]*>\s*<\/div>/.test(html) ? [] : ['its #root is not empty']),
    ...(html.includes('api/homepage') ? ['it preloads /api/homepage'] : []),
  ]
}

/**
 * The client's app shell (`config.storyPreview.shellUrl`), fetched from the static site and reused for
 * `shellCacheSeconds`, then revalidated. If a fetch fails, the last good copy is served;
 * null only when the shell has never been fetched.
 */
export async function getShell(): Promise<string | null> {
  const fresh = shell && Date.now() - shell.fetchedAt < config.storyPreview.shellCacheSeconds * 1000
  if (shell && fresh) return shell.html
  if (!inflight) {
    inflight = fetchShell(shell)
      .then(next => {
        shell = next
        return next.html
      })
      .catch(err => {
        log.warn({ err, url: config.storyPreview.shellUrl, haveStale: Boolean(shell) }, 'failed to fetch the client shell')
        if (shell) shell = { ...shell, fetchedAt: Date.now() } // retry after another TTL, not on every request
        return shell?.html ?? null
      })
      .finally(() => {
        inflight = null
      })
  }
  return inflight
}

// --- Meta tags ---

/** The head tags a page's Helmet sets, as HTML. Marked data-rh so Helmet takes them over. */
export function buildHeadTags(preview: LinkPreview): string {
  const { image } = preview
  const meta = (attr: 'name' | 'property', key: string, content: string) => `<meta data-rh="true" ${attr}="${key}" content="${escapeHtml(content)}" />`
  const tags = [
    `<title>${escapeHtml(preview.documentTitle)}</title>`,
    meta('name', 'description', cutAtWord(preview.description, 160)),
    `<link data-rh="true" rel="canonical" href="${escapeHtml(preview.url)}" />`,
    meta('property', 'og:type', preview.type),
    meta('property', 'og:site_name', SITE_NAME),
    meta('property', 'og:title', preview.title),
    meta('property', 'og:description', cutAtWord(preview.description, 200)),
    meta('property', 'og:url', preview.url),
    meta('property', 'og:image', image.url),
    ...(image.type ? [meta('property', 'og:image:type', image.type)] : []),
    meta('property', 'og:image:width', String(image.width)),
    meta('property', 'og:image:height', String(image.height)),
    ...(preview.author ? [meta('property', 'article:author', preview.author)] : []),
    ...(preview.publishedTime ? [meta('property', 'article:published_time', preview.publishedTime)] : []),
    meta('name', 'twitter:card', 'summary_large_image'),
    meta('name', 'twitter:title', preview.title),
    meta('name', 'twitter:description', cutAtWord(preview.description, 200)),
    meta('name', 'twitter:image', image.url),
  ]
  return tags.join('\n    ')
}

/**
 * Replace the shell's head tags that a page sets (the title and every Helmet-owned tag,
 * `data-rh="true"`: description, og:*, twitter:*, canonical, JSON-LD) with the page's.
 * Returns the shell unchanged if its head cannot be found.
 */
export function injectHeadTags(html: string, tags: string): string {
  const parts = splitShell(html)
  return parts ? joinShell(parts, tags) : html
}

/** The shell's head without the tags a page sets, and everything from `</head>` on; null without a head. */
function splitShell(html: string): ShellParts | null {
  const headEnd = html.search(/<\/head>/i)
  if (headEnd < 0) return null
  const head = html
    .slice(0, headEnd)
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>\s*/gi, '')
    .replace(/<(meta|link)\b[^>]*\bdata-rh="true"[^>]*>\s*/gi, '')
    .replace(/<script\b[^>]*\bdata-rh="true"[^>]*>[\s\S]*?<\/script>\s*/gi, '')
  return { head, rest: html.slice(headEnd) }
}

function joinShell(parts: ShellParts, tags: string): string {
  return `${parts.head}  ${tags}\n  ${parts.rest}`
}

// --- Pages ---

// Each page's head tags (about 2 KB), or null for no such page; never the page itself. A whole page is
// a copy of the shell: while that was the prerendered homepage (about 340 KB on the heap each), 200 of
// them, kept full by crawlers walking story pages, held some 66 MB and tipped the 04:00 crawl past the
// heap cap on 2026-12-16 (.context/seo.md, "Link previews"). The shell is the small unprerendered one
// now, but the static site still answers with the homepage until a client build has written it.
const pageCache = new BoundedCache<string | null>(config.storyPreview.pageCacheEntries, config.storyPreview.pageCacheSeconds * 1000)
registerPublicCache('link-preview-pages', pageCache)

/** A page that gets its own preview: its cache key (its path on the site) and how to read what its head says. */
export interface PreviewTarget {
  key: string
  /** Null when there is no such page (not published, or never was). */
  find: () => Promise<LinkPreview | null>
}

/**
 * The shell with the page's tags; the unchanged shell when the path is no page with a preview,
 * the page is not found (the SPA then shows its own not-found view, which is noindex) or anything
 * fails. Null only when no shell could ever be fetched.
 */
export async function renderPreviewPage(target: PreviewTarget | null): Promise<string | null> {
  const html = await getShell()
  if (!html || !target) return html
  const parts = shell?.html === html ? shell.parts : splitShell(html)
  if (!parts) return html
  let tags = pageCache.get(target.key)
  if (tags === undefined) {
    try {
      const preview = await target.find()
      tags = preview ? buildHeadTags(preview) : null
      pageCache.set(target.key, tags)
    } catch (err) {
      log.error({ err, page: target.key }, 'failed to build link-preview tags, serving the plain shell')
      return html
    }
  }
  return tags === null ? html : joinShell(parts, tags)
}

/** Tests only: forget the cached shell and pages. */
export function _resetLinkPreviewCaches(): void {
  shell = null
  inflight = null
  pageCache.clear()
}
