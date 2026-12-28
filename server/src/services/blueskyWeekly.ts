/**
 * The weekly Bluesky posts of newly published newsletter issues (both editions) and podcast episodes
 * (.context/bluesky.md, "Weekly posts"), run by the `bluesky_weekly_post` job: what is due, and posting
 * each once. An item is claimed with a `bluesky_weekly_posts` row before its post goes out, so a second
 * run, or a run in another process, never posts it again, and the post itself is never retried once it
 * may have reached Bluesky (`createPostAtMostOnce`); a failed post stays failed, as a story post
 * does, and a person decides about it. Bluesky only, and only while `BLUESKY_AUTO_POST_ENABLED` is on: mastodon.social's rule 1008 says accounts may not
 * solely post AI-generated content.
 */
import prisma from '../lib/prisma.js'
import { config } from '../config.js'
import { createLogger } from '../lib/logger.js'
import { createPostAtMostOnce, isBlueskyConfigured, type CreatePostResult, type LinkCardMeta } from '../lib/bluesky.js'
import { isUniqueViolation } from '../utils/errors.js'
import { newsletterIssueUrl } from './newsletterArchive.js'
import { inboxStoriesOf, topHeadlines } from './newsletterInbox.js'
import { labeledTitle } from './newsletterEdition.js'
import { publishedWhere } from './podcastPublish.js'
import { episodePageUrl, podcastShowInfo } from './podcastShow.js'
import { sectionImage } from './sectionPreview.js'
import { episodePostText, newsletterPostText } from './blueskyWeeklyText.js'

const log = createLogger('bluesky-weekly')

const DAY_MS = 24 * 60 * 60 * 1000

/** How many of an issue's headlines its post lists, as the archive lists them. */
const ISSUE_HEADLINES = 3

export type WeeklyKind = 'newsletter' | 'podcast'

export interface WeeklyItem {
  kind: WeeklyKind
  itemId: string
  /** How the item is named in logs and errors: the issue's slug or the episode's id. */
  label: string
  text: string
  linkCard: LinkCardMeta
}

async function dueIssues(since: Date): Promise<WeeklyItem[]> {
  const issues = await prisma.newsletter.findMany({
    where: { status: 'published', slug: { not: null }, publishedAt: { gte: since } },
    select: { id: true, slug: true, title: true, edition: true, content: true },
    orderBy: { publishedAt: 'asc' },
  })
  const stories = await inboxStoriesOf(issues.map(issue => issue.content ?? ''))
  return issues.flatMap((issue, i) => {
    if (!issue.slug) return []
    const headlines = topHeadlines(stories[i] ?? [], ISSUE_HEADLINES)
    return [
      {
        kind: 'newsletter' as const,
        itemId: issue.id,
        label: issue.slug,
        text: newsletterPostText(issue.edition, issue.title, headlines),
        linkCard: {
          uri: newsletterIssueUrl(issue.slug),
          title: labeledTitle(issue.edition, issue.title),
          description: headlines.join(' · '),
          // The card's description is AI headlines: the image with the "AI" badge, as the issue page's card
          thumbUrl: sectionImage(headlines.length > 0 ? 'newsletter-issue' : 'newsletter').url,
        },
      },
    ]
  })
}

async function dueEpisodes(since: Date): Promise<WeeklyItem[]> {
  const episodes = await prisma.podcast.findMany({
    // Narrowed beside the public rule, never in its place
    where: { ...publishedWhere(), AND: [{ publishedAt: { gte: since } }] },
    select: { id: true, title: true, edition: true, episodeSummary: true },
    orderBy: { publishedAt: 'asc' },
  })
  return episodes.map(episode => ({
    kind: 'podcast' as const,
    itemId: episode.id,
    label: episode.id,
    text: episodePostText(podcastShowInfo(episode.edition).title, episode.title),
    linkCard: {
      uri: episodePageUrl(episode.id),
      title: episode.title,
      description: episode.episodeSummary,
      thumbUrl: sectionImage('podcast').url,
    },
  }))
}

/** The issues and episodes published in the last `lookbackDays` that have no weekly post in any status, issues first. */
export async function dueWeeklyItems(now: Date = new Date()): Promise<WeeklyItem[]> {
  const since = new Date(now.getTime() - config.bluesky.weeklyPost.lookbackDays * DAY_MS)
  const items = [...(await dueIssues(since)), ...(await dueEpisodes(since))]
  if (items.length === 0) return []
  const existing = await prisma.blueskyWeeklyPost.findMany({
    where: { OR: items.map(item => ({ kind: item.kind, itemId: item.itemId })) },
    select: { kind: true, itemId: true },
  })
  const posted = new Set(existing.map(row => `${row.kind}:${row.itemId}`))
  return items.filter(item => !posted.has(`${item.kind}:${item.itemId}`))
}

type PostOutcome = { kind: 'posted' } | { kind: 'posted, unrecorded'; note: string } | { kind: 'claimed elsewhere' }

/**
 * Claim, post, record. 'claimed elsewhere' when another run holds the item; a failed post is recorded
 * and thrown. A post that went out but whose record could not be written is never marked failed: its
 * `draft` row keeps it from being posted again, and its URI and CID go to the error log.
 */
async function postItem(item: WeeklyItem): Promise<PostOutcome> {
  let rowId: string
  try {
    rowId = (await prisma.blueskyWeeklyPost.create({ data: { kind: item.kind, itemId: item.itemId, status: 'draft', postText: item.text } })).id
  } catch (err) {
    if (isUniqueViolation(err)) return { kind: 'claimed elsewhere' }
    throw err
  }
  let result: CreatePostResult
  try {
    result = await createPostAtMostOnce(item.text, item.linkCard)
  } catch (err) {
    const error = err instanceof Error ? err.message : 'Unknown error'
    await prisma.blueskyWeeklyPost
      .update({ where: { id: rowId }, data: { status: 'failed', error } })
      .catch(dbErr => log.error({ err: dbErr, rowId }, 'could not record the failed weekly post'))
    throw err
  }
  try {
    await prisma.blueskyWeeklyPost.update({
      where: { id: rowId },
      data: { status: 'published', postUri: result.uri, postCid: result.cid, publishedAt: new Date() },
    })
  } catch (dbErr) {
    log.error(
      { err: dbErr, rowId, kind: item.kind, item: item.label, uri: result.uri, cid: result.cid },
      'weekly post went out to Bluesky, but its record could not be written',
    )
    return { kind: 'posted, unrecorded', note: `${item.kind} ${item.label}: ${result.uri} (cid ${result.cid})` }
  }
  log.info({ kind: item.kind, item: item.label, uri: result.uri }, 'weekly post published to Bluesky')
  return { kind: 'posted' }
}

export interface WeeklyPostOutcome {
  /** Posts that went out, recorded or not. */
  posted: number
  /** Each failed post as "<kind> <item>: <error>". */
  failed: string[]
  /** Each post that went out without its record as "<kind> <item>: <uri> (cid <cid>)". */
  unrecorded: string[]
  /** Why nothing was read or posted, when a switch or a missing connection held the run back. */
  skipped: string | null
}

/** Why no weekly post may go out now, or null: the credentials, and the kill switch the story posts share. */
function heldBack(): string | null {
  if (!isBlueskyConfigured()) return 'Bluesky is not connected'
  if (!config.bluesky.autoPost.enabled) return 'BLUESKY_AUTO_POST_ENABLED is off'
  return null
}

/**
 * Post every due item, one after another with the channel's delay between posts. Nothing is read or
 * posted while Bluesky is not connected or `BLUESKY_AUTO_POST_ENABLED` is off.
 */
export async function postWeeklyItems(now: Date = new Date()): Promise<WeeklyPostOutcome> {
  const skipped = heldBack()
  if (skipped) {
    log.info({ reason: skipped }, 'no weekly Bluesky posts')
    return { posted: 0, failed: [], unrecorded: [], skipped }
  }
  const items = await dueWeeklyItems(now)
  let posted = 0
  const failed: string[] = []
  const unrecorded: string[] = []
  for (const item of items) {
    if (posted + failed.length > 0 && config.bluesky.postDelayMs > 0) await new Promise(resolve => setTimeout(resolve, config.bluesky.postDelayMs))
    try {
      const outcome = await postItem(item)
      if (outcome.kind === 'claimed elsewhere') continue
      posted++
      if (outcome.kind === 'posted, unrecorded') unrecorded.push(outcome.note)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error'
      log.error({ err, kind: item.kind, item: item.label }, 'weekly post to Bluesky failed')
      failed.push(`${item.kind} ${item.label}: ${message}`)
    }
  }
  return { posted, failed, unrecorded, skipped: null }
}
