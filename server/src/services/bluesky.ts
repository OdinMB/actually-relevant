import { HumanMessage } from '@langchain/core/messages'
import prisma from '../lib/prisma.js'
import { config } from '../config.js'
import { createLogger } from '../lib/logger.js'
import { getLLMByTier, rateLimitDelay } from './llm.js'
import { createPost, createReply, getPostMetrics, deletePost as deleteBlueskyPost, isBlueskyConfigured, getAuthorFeed } from '../lib/bluesky.js'
import type { LinkCardMeta } from '../lib/bluesky.js'
import { buildBlueskyPostPrompt } from '../prompts/index.js'
import type { StoryForBlueskyPost } from '../prompts/index.js'
import { blueskyPostTextSchema } from '../schemas/bluesky.js'
import { pickBestStoryForSocial } from './socialMedia.js'
import type { AuthorFeedResult } from '../lib/bluesky.js'
import { TTLCache, cached } from '../lib/cache.js'
import { buildMetaLine, draftMetaParts, fitSources, type MetaLineParts, type SocialDraftStory } from './socialPostFormat.js'
import { topicHashtags } from './socialHashtags.js'
import { overviewOfStories } from './overviewPublic.js'
import { timelineUrl } from './rssItems.js'
import { storyOgImageUrl } from '../lib/storyPreviewUrls.js'
import { BadRequestError, NotFoundError } from '../utils/errors.js'

const log = createLogger('bluesky-service')

// Cache Bluesky API feed responses for 2 minutes.
// DB cross-referencing is NOT cached — it's fast and should stay real-time.
const feedCache = new TTLCache<AuthorFeedResult>(2 * 60 * 1000)

/** Clear the feed cache (call after any mutation that changes the Bluesky feed). */
export function invalidateFeedCache(): void {
  feedCache.clear()
}

// ---------------------------------------------------------------------------
// Draft generation
// ---------------------------------------------------------------------------

/** Build the title line: "titleLabel: title" or just "title" */
function buildTitleLine(titleLabel: string, title: string): string {
  return titleLabel ? `${titleLabel}: ${title}` : title
}

/** A Bluesky post's parts beside its blurb: the shared metadata line's, and the topic's hashtags (without `#`). */
export type BlueskyPostParts = MetaLineParts & { hashtags?: string[] }

/** The hashtag line, '' without hashtags. Bluesky turns each `#Tag` into a tag facet when posting. */
function hashtagLine(hashtags: string[] | undefined): string {
  return hashtags && hashtags.length > 0 ? `\n${hashtags.map(tag => `#${tag}`).join(' ')}` : ''
}

/**
 * Assemble the structured post text from parts.
 * Format: editorial text\nmetadata[\n#Tag], so the metadata line still ends with the AI label
 */
export function assemblePostText(parts: BlueskyPostParts & { blurb: string }): string {
  const metaLine = buildMetaLine(parts)
  return `${parts.blurb}\n${metaLine}${hashtagLine(parts.hashtags)}`
}

/** Calculate max chars for the LLM editorial text given the metadata line and the hashtags. */
export function calcMaxBlurbChars(parts: BlueskyPostParts): number {
  const metaLine = buildMetaLine(parts)
  // 300 grapheme limit minus metadata line, its newline and the hashtag line
  return Math.max(50, 300 - metaLine.length - 1 - hashtagLine(parts.hashtags).length)
}

/**
 * The draft prompt's input and the metadata line's parts for a story; the blurb budget is what
 * the metadata line leaves. The model-eval harness builds its post inputs with this too.
 */
export function blueskyDraftInput(story: SocialDraftStory): { parts: BlueskyPostParts; prompt: StoryForBlueskyPost } {
  const parts = fitSources<BlueskyPostParts>({ ...draftMetaParts(story), hashtags: topicHashtags(story.issue) }, calcMaxBlurbChars)
  return {
    parts,
    prompt: {
      id: story.id,
      title: story.title,
      titleLabel: story.titleLabel || '',
      summary: story.summary,
      relevanceSummary: story.relevanceSummary,
      maxChars: calcMaxBlurbChars(parts),
    },
  }
}

/**
 * Count graphemes in a string using Intl.Segmenter (what Bluesky uses).
 * Falls back to .length if Segmenter is unavailable.
 */
function countGraphemes(text: string): number {
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' })
    return [...segmenter.segment(text)].length
  }
  return text.length
}

/**
 * Generate a Bluesky post draft for a story using LLM.
 * Saves a BlueskyPost record with status "draft".
 */
export async function generateDraft(storyId: string) {
  const story = await prisma.story.findUnique({
    where: { id: storyId },
    include: {
      feed: true,
      // The parent gives a subtopic's story its topic's hashtags
      issue: { include: { parent: true } },
    },
  })

  if (!story) throw new NotFoundError('Story not found')
  if (!story.title || !story.summary) throw new BadRequestError('Story must be fully analyzed (title and summary required)')

  // Prevent duplicate posts
  const existingPost = await prisma.blueskyPost.findFirst({
    where: { storyId },
  })
  if (existingPost) throw new BadRequestError('Story already has a Bluesky post')

  const { parts, prompt: storyForPrompt } = blueskyDraftInput({ ...story, title: story.title, summary: story.summary })
  const { maxChars } = storyForPrompt

  const prompt = buildBlueskyPostPrompt(storyForPrompt)
  const llm = getLLMByTier(config.bluesky.postModelTier)
  const structuredLlm = llm.withStructuredOutput(blueskyPostTextSchema)

  await rateLimitDelay()
  log.info({ storyId, maxChars }, 'generating Bluesky post draft')
  const result = await structuredLlm.invoke([new HumanMessage(prompt)])

  // Trim LLM output to maxChars if it overshot
  let blurb = result.postText.trim()
  if (blurb.length > maxChars) {
    log.warn({ storyId, blurbLength: blurb.length, maxChars }, 'LLM blurb exceeded max chars, trimming')
    blurb = blurb.slice(0, maxChars - 1) + '\u2026'
  }

  const fullText = assemblePostText({ blurb, ...parts })

  // Final grapheme count safety check
  const graphemeCount = countGraphemes(fullText)
  if (graphemeCount > 300) {
    log.warn({ storyId, graphemeCount }, 'assembled post exceeds 300 graphemes')
  }

  const post = await prisma.blueskyPost.create({
    data: {
      storyId,
      postText: fullText,
      status: 'draft',
    },
    include: { story: { include: { feed: true, issue: true } } },
  })

  log.info({ postId: post.id, storyId, textLength: fullText.length }, 'draft generated')
  return post
}

// ---------------------------------------------------------------------------
// Pick best story
// ---------------------------------------------------------------------------

/**
 * Pick the best story from a set and generate a draft for it. The shared picker skips stories
 * that already have a Bluesky post (socialMedia.ts).
 */
export async function pickAndDraft(storyIds: string[]) {
  const { storyId, reasoning } = await pickBestStoryForSocial(storyIds, 'bluesky')
  const post = await generateDraft(storyId)
  return { ...post, pickReasoning: reasoning }
}

// ---------------------------------------------------------------------------
// Draft management
// ---------------------------------------------------------------------------

export async function updateDraft(postId: string, postText: string) {
  const post = await prisma.blueskyPost.findUnique({ where: { id: postId } })
  if (!post) throw new NotFoundError('Post not found')
  if (post.status !== 'draft') throw new BadRequestError('Can only edit draft posts')

  return prisma.blueskyPost.update({
    where: { id: postId },
    data: { postText },
    include: { story: { include: { feed: true, issue: true } } },
  })
}

/**
 * Delete a Bluesky post. For published posts, also deletes from Bluesky.
 */
export async function deletePostRecord(postId: string) {
  const post = await prisma.blueskyPost.findUnique({ where: { id: postId } })
  if (!post) throw new NotFoundError('Post not found')

  // If published with a URI, delete from Bluesky first
  if (post.status === 'published' && post.postUri) {
    try {
      await deleteBlueskyPost(post.postUri)
      log.info({ postId, postUri: post.postUri }, 'deleted post from Bluesky')
    } catch (err) {
      log.warn({ err, postId, postUri: post.postUri }, 'failed to delete post from Bluesky, removing DB record anyway')
    }
  }

  await prisma.blueskyPost.delete({ where: { id: postId } })
  invalidateFeedCache()
  log.info({ postId, status: post.status }, 'deleted Bluesky post record')
}

// ---------------------------------------------------------------------------
// Publishing
// ---------------------------------------------------------------------------

/** The reply under a post whose story is in a public ongoing story: no AI text, so no label of its own (the owner, 2026-12-02). */
export const timelineReplyText = (overviewSlug: string): string => `Part of an ongoing story. See the timeline: ${timelineUrl(overviewSlug)}`

/**
 * For a story in a public ongoing story, a reply in the post's thread linking its timeline: the post's
 * 300 graphemes already hold the blurb and the metadata line, so the link goes below rather than
 * costing the blurb. A failed reply never fails the post, which is out already; it is logged.
 */
async function replyWithTimeline(storyId: string, post: { uri: string; cid: string }): Promise<void> {
  try {
    const overview = (await overviewOfStories([storyId])).get(storyId)
    if (!overview) return
    const reply = await createReply(timelineReplyText(overview.slug), post)
    log.info({ storyId, uri: reply.uri }, 'timeline reply posted to Bluesky')
  } catch (err) {
    log.warn({ err, storyId }, 'failed to post the timeline reply to Bluesky')
  }
}

/**
 * Publish a draft post to Bluesky.
 */
export async function publishPost(postId: string) {
  if (!isBlueskyConfigured()) {
    throw new BadRequestError('Bluesky credentials not configured')
  }

  const post = await prisma.blueskyPost.findUnique({
    where: { id: postId },
    include: { story: { include: { feed: true } } },
  })

  if (!post) throw new NotFoundError('Post not found')
  if (post.status !== 'draft') throw new BadRequestError('Can only publish draft posts')

  const story = post.story
  const storyUrl = `${config.siteUrl}/stories/${story.slug}`
  const publisherName = story.feed.displayTitle || story.feed.title
  const publisherUrl = story.sourceUrl

  const cardTitle = buildTitleLine(story.titleLabel || '', story.title || story.sourceTitle)

  const linkCard: LinkCardMeta = {
    uri: storyUrl,
    title: cardTitle,
    description: story.marketingBlurb || story.summary || '',
  }

  // The story's own preview image (the same URL as its page's og:image); the global one without a slug
  linkCard.thumbUrl = story.slug ? storyOgImageUrl(story.slug) : `${config.siteUrl}/images/og-image.png`

  try {
    const result = await createPost(post.postText, linkCard, publisherName, publisherUrl)

    const updated = await prisma.blueskyPost.update({
      where: { id: postId },
      data: {
        status: 'published',
        postUri: result.uri,
        postCid: result.cid,
        publishedAt: new Date(),
      },
      include: { story: { include: { feed: true, issue: true } } },
    })

    invalidateFeedCache()
    log.info({ postId, uri: result.uri }, 'post published to Bluesky')
    await replyWithTimeline(story.id, result)
    return updated
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : 'Unknown error'
    await prisma.blueskyPost.update({
      where: { id: postId },
      data: { status: 'failed', error: errorMessage },
    })
    log.error({ err, postId }, 'failed to publish to Bluesky')
    throw err
  }
}

// ---------------------------------------------------------------------------
// Metrics
// ---------------------------------------------------------------------------

/**
 * Update engagement metrics for all recent published posts.
 */
export async function updateMetrics() {
  if (!isBlueskyConfigured()) {
    log.warn('Bluesky not configured, skipping metrics update')
    return
  }

  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - config.bluesky.metrics.maxAgeDays)

  const posts = await prisma.blueskyPost.findMany({
    where: {
      status: 'published',
      postUri: { not: null },
      publishedAt: { gte: cutoff },
    },
  })

  if (posts.length === 0) {
    log.info('no published posts to update metrics for')
    return
  }

  log.info({ postCount: posts.length }, 'updating Bluesky engagement metrics')

  let updated = 0
  let failed = 0

  for (const post of posts) {
    try {
      const metrics = await getPostMetrics(post.postUri!)
      await prisma.blueskyPost.update({
        where: { id: post.id },
        data: {
          likeCount: metrics.likeCount,
          repostCount: metrics.repostCount,
          replyCount: metrics.replyCount,
          quoteCount: metrics.quoteCount,
          metricsUpdatedAt: new Date(),
        },
      })
      updated++
    } catch (err) {
      log.warn({ err, postId: post.id, postUri: post.postUri }, 'failed to update metrics for post')
      failed++
    }
  }

  invalidateFeedCache()
  log.info({ updated, failed }, 'metrics update complete')
}

// ---------------------------------------------------------------------------
// Listing
// ---------------------------------------------------------------------------

export async function listPosts(options: { status?: string; page?: number; limit?: number }) {
  const { status, page = 1, limit = 20 } = options
  const skip = (page - 1) * limit

  const where = status ? { status } : {}

  const [posts, total] = await Promise.all([
    prisma.blueskyPost.findMany({
      where,
      include: { story: { include: { issue: true, feed: true } } },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.blueskyPost.count({ where }),
  ])

  return { posts, total, page, limit }
}

export async function getPostById(postId: string) {
  return prisma.blueskyPost.findUnique({
    where: { id: postId },
    include: { story: { include: { issue: true, feed: true } } },
  })
}

// ---------------------------------------------------------------------------
// Feed (merged API + DB view)
// ---------------------------------------------------------------------------

/**
 * Fetch the Bluesky author feed and cross-reference with DB records.
 * Returns feed items enriched with tracking info, plus any draft/failed DB posts
 * on the first page (no cursor).
 */
export async function getFeed(options: { cursor?: string; limit?: number }) {
  const { cursor, limit = 25 } = options

  if (!isBlueskyConfigured()) {
    return { feed: [], cursor: undefined, dbOnlyPosts: [] }
  }

  const cacheKey = `${cursor ?? ''}:${limit}`
  const apiResult = await cached(feedCache, cacheKey, () => getAuthorFeed(cursor, limit))

  // Cross-reference API post URIs with DB + fetch draft/failed in parallel
  const apiUris = apiResult.items.map(item => item.uri)

  const [trackedPosts, pendingPosts] = await Promise.all([
    apiUris.length > 0
      ? prisma.blueskyPost.findMany({
          where: { postUri: { in: apiUris } },
          include: { story: { include: { issue: true, feed: true } } },
        })
      : Promise.resolve([]),
    !cursor
      ? prisma.blueskyPost.findMany({
          where: { status: { in: ['draft', 'failed'] } },
          include: { story: { include: { issue: true } } },
          orderBy: { createdAt: 'desc' },
        })
      : Promise.resolve([]),
  ])

  const trackedByUri = new Map(trackedPosts.map(p => [p.postUri, p]))

  // Enrich API items with DB data
  const feed = apiResult.items.map(item => {
    const tracked = trackedByUri.get(item.uri)
    return {
      ...item,
      trackedPostId: tracked?.id ?? null,
      storyTitle: tracked?.story?.title ?? null,
      storySlug: tracked?.story?.slug ?? null,
      issueName: tracked?.story?.issue?.name ?? null,
      dbStatus: tracked?.status ?? null,
    }
  })

  const dbOnlyPosts = pendingPosts.map(p => ({
    id: p.id,
    postText: p.postText,
    status: p.status,
    error: p.error,
    createdAt: p.createdAt.toISOString(),
    storyTitle: p.story?.title ?? null,
    storySlug: p.story?.slug ?? null,
    issueName: p.story?.issue?.name ?? null,
  }))

  return { feed, cursor: apiResult.cursor, dbOnlyPosts }
}
