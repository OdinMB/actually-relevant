import { AppBskyEmbedExternal, AppBskyFeedDefs, AtpAgent, RichText, type AppBskyFeedGetAuthorFeed, type BlobRef } from '@atproto/api'
import { config } from '../config.js'
import { createLogger } from './logger.js'
import { isConnectionNotEstablished, withRetry } from './retry.js'
import { SITE_LANGUAGE } from './siteLanguage.js'

const log = createLogger('bluesky')

/**
 * A post's `langs`: the site's language (`.context/site-profile.md`, "Language"), since the posts are
 * written in it ("en" on this site). Every post and reply carries it: Bluesky's language feeds and
 * filters read `langs`, not the text.
 */
export function postLangs(tag: string): { langs: string[] } {
  return { langs: [tag] }
}

let agent: AtpAgent | null = null
let sessionActive = false

function isConfigured(): boolean {
  return Boolean(config.bluesky.handle && config.bluesky.appPassword)
}

async function getAgent(): Promise<AtpAgent> {
  if (!isConfigured()) {
    throw new Error('Bluesky credentials not configured. Set BLUESKY_HANDLE and BLUESKY_APP_PASSWORD.')
  }

  if (!agent) {
    agent = new AtpAgent({ service: config.bluesky.serviceUrl })
  }

  if (!sessionActive) {
    log.info({ handle: config.bluesky.handle }, 'creating Bluesky session')
    await agent.login({
      identifier: config.bluesky.handle,
      password: config.bluesky.appPassword,
    })
    sessionActive = true
    log.info('Bluesky session established')
  }

  return agent
}

/** Reset session so next call re-authenticates. */
function resetSession(): void {
  sessionActive = false
}

/** Run `fn` with the session, logging in again and running it once more on a 401, which Bluesky answers before doing anything. */
async function withSession<T>(fn: (agent: AtpAgent) => Promise<T>): Promise<T> {
  const a = await getAgent()
  try {
    return await fn(a)
  } catch (err: unknown) {
    const e = err as { status?: unknown; response?: { status?: unknown } } | null
    const status = e?.status ?? e?.response?.status
    if (status === 401) {
      log.warn('Bluesky session expired, re-authenticating')
      resetSession()
      const refreshed = await getAgent()
      return await fn(refreshed)
    }
    throw err
  }
}

const RETRY = { retries: 2, baseDelayMs: 2000 }

/** Retry wrapper that re-authenticates on 401. */
async function withSessionRetry<T>(fn: (agent: AtpAgent) => Promise<T>): Promise<T> {
  return withRetry(() => withSession(fn), RETRY)
}

/**
 * True when a failed post certainly made nothing: Bluesky refused it as rate-limited (429), or no
 * connection was made, on the error or the fetch failure it wraps. A timeout, a reset or a 5xx may
 * come after Bluesky accepted the post.
 */
function postCertainlyNotMade(err: unknown): boolean {
  if ((err as { status?: unknown } | null)?.status === 429) return true
  return isConnectionNotEstablished(err) || isConnectionNotEstablished((err as { cause?: unknown } | null)?.cause)
}

// ---------------------------------------------------------------------------
// Post creation
// ---------------------------------------------------------------------------

export interface LinkCardMeta {
  uri: string
  title: string
  description: string
  thumbUrl?: string
}

export interface CreatePostResult {
  uri: string
  cid: string
}

/** A closing line of hashtags only ("\n#Climate #Science"), which the publisher's name is never looked for in. */
const CLOSING_HASHTAG_LINE = /\n#[^\s#]+(?: #[^\s#]+)*\s*$/u

/**
 * Where the publisher's name to link starts: its last mention above a closing hashtag line, which is
 * the metadata line's "found on <name>" in a story post, never a hashtag spelling the same word
 * (a feed named "Science" beside "#Science"). -1 when it is not there.
 */
function publisherNameStart(text: string, name: string): number {
  return text.replace(CLOSING_HASHTAG_LINE, '').lastIndexOf(name)
}

/**
 * Create a Bluesky post with rich text and an external link card embed. Retried on any transient
 * error, so it can post twice when a timeout follows an accepted post: a caller that must post at
 * most once uses `createPostAtMostOnce`.
 *
 * @param fullText - Complete post text (title + blurb + footer, pre-assembled)
 * @param linkCard - External embed (Actually Relevant story page)
 * @param publisherName - Publisher display name to link in the footer
 * @param publisherUrl - Original article URL for the publisher link
 */
export async function createPost(fullText: string, linkCard: LinkCardMeta, publisherName?: string, publisherUrl?: string): Promise<CreatePostResult> {
  return withSessionRetry(a => postWithCard(a, fullText, linkCard, publisherName, publisherUrl))
}

/**
 * Create a post with a link card and no publisher link (a weekly post), tried again only when the
 * failure shows it certainly made nothing (`postCertainlyNotMade`), so it never goes out twice.
 */
export async function createPostAtMostOnce(fullText: string, linkCard: LinkCardMeta): Promise<CreatePostResult> {
  return withRetry(() => withSession(a => postWithCard(a, fullText, linkCard)), { ...RETRY, retryOn: postCertainlyNotMade })
}

async function postWithCard(a: AtpAgent, fullText: string, linkCard: LinkCardMeta, publisherName?: string, publisherUrl?: string): Promise<CreatePostResult> {
  // Parse rich text to detect facets
  const rt = new RichText({ text: fullText })
  await rt.detectFacets(a)

  // Add publisher name link facet
  const pubStart = publisherName && publisherUrl ? publisherNameStart(fullText, publisherName) : -1
  if (publisherName && publisherUrl && pubStart >= 0) {
    const encoder = new TextEncoder()
    const byteStart = encoder.encode(fullText.substring(0, pubStart)).length
    const byteEnd = byteStart + encoder.encode(publisherName).length
    const existingFacet = rt.facets?.find(f => f.index.byteStart === byteStart && f.index.byteEnd === byteEnd)
    if (!existingFacet) {
      if (!rt.facets) {
        rt.facets = []
      }
      rt.facets.push({
        index: { byteStart, byteEnd },
        features: [{ $type: 'app.bsky.richtext.facet#link', uri: publisherUrl }],
      })
    }
  }

  // Build external embed (link card)
  let thumb: BlobRef | undefined
  if (linkCard.thumbUrl) {
    try {
      const MAX_OG_IMAGE_BYTES = 1_000_000 // Bluesky max blob size
      const imgResponse = await fetch(linkCard.thumbUrl, { signal: AbortSignal.timeout(10_000) })
      if (imgResponse.ok) {
        // Read body in chunks to avoid buffering huge responses
        const reader = imgResponse.body?.getReader()
        if (reader) {
          const chunks: Uint8Array[] = []
          let totalBytes = 0
          let oversized = false
          while (true) {
            const { done, value } = await reader.read()
            if (done) break
            totalBytes += value.byteLength
            if (totalBytes > MAX_OG_IMAGE_BYTES) {
              await reader.cancel()
              oversized = true
              break
            }
            chunks.push(value)
          }
          if (oversized) {
            log.warn({ url: linkCard.thumbUrl }, 'og:image too large, skipping thumbnail')
          } else if (totalBytes > 0) {
            const buffer = Buffer.concat(chunks)
            const contentType = imgResponse.headers.get('content-type') || 'image/jpeg'
            const uploadResult = await a.uploadBlob(buffer, { encoding: contentType })
            thumb = uploadResult.data.blob
          }
        }
      }
    } catch (err) {
      log.warn({ err, url: linkCard.thumbUrl }, 'failed to fetch og:image for link card')
    }
  }

  const external: AppBskyEmbedExternal.External = {
    uri: linkCard.uri,
    title: linkCard.title,
    description: linkCard.description,
    ...(thumb ? { thumb } : {}),
  }

  log.info({ textLength: fullText.length, linkCard: linkCard.uri }, 'creating Bluesky post')

  const result = await a.post({
    text: rt.text,
    facets: rt.facets,
    ...postLangs(SITE_LANGUAGE),
    embed: { $type: 'app.bsky.embed.external', external },
    createdAt: new Date().toISOString(),
  })

  log.info({ uri: result.uri, cid: result.cid }, 'Bluesky post created')

  return { uri: result.uri, cid: result.cid }
}

/** A plain-text reply under `parent`, its links made clickable; `parent` is the thread's root too (our post). */
export async function createReply(text: string, parent: { uri: string; cid: string }): Promise<CreatePostResult> {
  return withSessionRetry(async a => {
    const rt = new RichText({ text })
    await rt.detectFacets(a)
    const result = await a.post({
      text: rt.text,
      facets: rt.facets,
      ...postLangs(SITE_LANGUAGE),
      reply: { root: parent, parent },
      createdAt: new Date().toISOString(),
    })
    return { uri: result.uri, cid: result.cid }
  })
}

// ---------------------------------------------------------------------------
// Metrics
// ---------------------------------------------------------------------------

export interface PostMetrics {
  likeCount: number
  repostCount: number
  replyCount: number
  quoteCount: number
}

/**
 * Fetch engagement metrics for a post by its AT URI.
 */
export async function getPostMetrics(postUri: string): Promise<PostMetrics> {
  return withSessionRetry(async a => {
    const response = await a.getPostThread({ uri: postUri, depth: 0 })
    const thread = response.data.thread

    if (!AppBskyFeedDefs.isThreadViewPost(thread)) {
      throw new Error(`Unexpected thread type: ${thread.$type}`)
    }

    const view = thread.post
    return {
      likeCount: view.likeCount ?? 0,
      repostCount: view.repostCount ?? 0,
      replyCount: view.replyCount ?? 0,
      quoteCount: view.quoteCount ?? 0,
    }
  })
}

// ---------------------------------------------------------------------------
// Deletion
// ---------------------------------------------------------------------------

/**
 * Delete a post from Bluesky by its AT URI.
 */
export async function deletePost(postUri: string): Promise<void> {
  return withSessionRetry(async a => {
    log.info({ postUri }, 'deleting Bluesky post')
    await a.deletePost(postUri)
    log.info({ postUri }, 'Bluesky post deleted')
  })
}

// ---------------------------------------------------------------------------
// Author feed
// ---------------------------------------------------------------------------

export interface AuthorFeedItem {
  uri: string
  cid: string
  text: string
  createdAt: string
  indexedAt: string
  likeCount: number
  repostCount: number
  replyCount: number
  quoteCount: number
  isRepost: boolean
  embed?: {
    uri?: string
    title?: string
    description?: string
    thumbUrl?: string
  }
}

export interface AuthorFeedResult {
  items: AuthorFeedItem[]
  cursor?: string
}

/**
 * Fetch the authenticated user's feed from Bluesky.
 */
export async function getAuthorFeed(cursor?: string, limit = 25): Promise<AuthorFeedResult> {
  return withSessionRetry(async a => {
    const params: AppBskyFeedGetAuthorFeed.QueryParams = {
      actor: config.bluesky.handle,
      limit,
      filter: 'posts_no_replies',
      ...(cursor ? { cursor } : {}),
    }

    log.info({ limit, cursor: cursor ?? null }, 'fetching Bluesky author feed')
    const response = await a.getAuthorFeed(params)

    const items: AuthorFeedItem[] = response.data.feed.map(entry => {
      const post = entry.post
      const record = post.record // an open record ({ [key]: unknown }): read only string fields
      const isRepost = AppBskyFeedDefs.isReasonRepost(entry.reason)

      // Extract external embed if present
      let embed: AuthorFeedItem['embed']
      if (AppBskyEmbedExternal.isView(post.embed)) {
        const ext = post.embed.external
        embed = {
          uri: ext.uri,
          title: ext.title,
          description: ext.description,
          thumbUrl: ext.thumb,
        }
      }

      return {
        uri: post.uri,
        cid: post.cid,
        text: typeof record.text === 'string' ? record.text : '',
        createdAt: typeof record.createdAt === 'string' ? record.createdAt : post.indexedAt,
        indexedAt: post.indexedAt,
        likeCount: post.likeCount ?? 0,
        repostCount: post.repostCount ?? 0,
        replyCount: post.replyCount ?? 0,
        quoteCount: post.quoteCount ?? 0,
        isRepost,
        embed,
      }
    })

    log.info({ itemCount: items.length, cursor: response.data.cursor ?? null }, 'fetched Bluesky author feed')
    return { items, cursor: response.data.cursor }
  })
}

/**
 * Check if Bluesky is configured (credentials present).
 */
export { isConfigured as isBlueskyConfigured }
