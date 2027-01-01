/**
 * Which published stories an issue's longlist takes (`.context/newsletter-podcast.md`, "Story
 * selection"). With no options it is the weekly longlist, the stories crawled in the last
 * `storyAssignmentDays` days, exactly as the weekly job builds it. An editor's options narrow or move
 * it: a date range (any date replaces the weekly window), a topic, a text search, a minimum relevance
 * rating, uplifting stories only. Whatever matches, the longlist keeps at most
 * `config.newsletter.choice.maxLonglist` stories, the most relevant when more match.
 *
 * Reads only; the lifecycle's assign move writes what these return.
 */
import { EmotionTag, type Prisma } from '@prisma/client'
import prisma from '../lib/prisma.js'
import { config } from '../config.js'
import { BadRequestError } from '../utils/errors.js'
import { publishedStoryWhere } from './storyQueries.js'

const DAY_MS = 24 * 60 * 60 * 1000

/** Generate Longlist's options (`longlistOptionsSchema`); every one optional. */
export interface LonglistOptions {
  crawledAfter?: string
  crawledBefore?: string
  /** No date limit: every published story, whenever it was found. */
  anyDate?: boolean
  issueId?: string
  search?: string
  minRelevance?: number
  upliftingOnly?: boolean
}

/** The longlist, and how many stories matched before the cut at `maxLonglist`. */
export interface Longlist {
  storyIds: string[]
  matched: number
}

/** Whether any option is set: none means the weekly longlist. */
export function hasLonglistOptions(options: LonglistOptions): boolean {
  return Object.values(options).some(value => value !== undefined && value !== '' && value !== false)
}

/**
 * The published stories a longlist may take. Without a date the weekly window (the last
 * `storyAssignmentDays` days before `now`); with either date only the range the dates give, open on
 * the side without one; with `anyDate` no date limit at all.
 */
export function longlistWhere(options: LonglistOptions, now: Date = new Date()): Prisma.StoryWhereInput {
  const dated = Boolean(options.crawledAfter || options.crawledBefore || options.anyDate)
  return publishedStoryWhere({
    crawledAfter: dated ? options.crawledAfter : new Date(now.getTime() - config.content.storyAssignmentDays * DAY_MS).toISOString(),
    crawledBefore: options.crawledBefore,
    issueId: options.issueId,
    search: options.search,
    ratingMin: options.minRelevance,
    emotionTag: options.upliftingOnly ? EmotionTag.uplifting : undefined,
  })
}

/**
 * The stories `where` matches, at most `maxLonglist`: the most relevant when more match (unrated
 * last, then newest). `order` is the longlist's order: `newest` first (the full edition's) or by
 * `relevance` (Actually Uplifting's, whose selection prompt reads the order).
 */
export async function takeLonglist(where: Prisma.StoryWhereInput, order: 'newest' | 'relevance', client: Prisma.TransactionClient = prisma): Promise<Longlist> {
  const matched = await client.story.count({ where })
  const rows = await client.story.findMany({
    where,
    orderBy: [{ relevance: { sort: 'desc', nulls: 'last' } }, { dateCrawled: 'desc' }],
    take: config.newsletter.choice.maxLonglist,
    select: { id: true, dateCrawled: true },
  })
  const ordered = order === 'newest' ? [...rows].sort((a, b) => b.dateCrawled.getTime() - a.dateCrawled.getTime()) : rows
  return { storyIds: ordered.map(row => row.id), matched }
}

/**
 * A full issue's longlist, newest first. Empty is refused: the weekly longlist with the error it
 * always had (a 500: an empty week is a stalled pipeline, not a bad request), an editor's options
 * with a 400 that says so.
 */
export async function fullLonglist(client: Prisma.TransactionClient, options: LonglistOptions = {}): Promise<Longlist> {
  const longlist = await takeLonglist(longlistWhere(options), 'newest', client)
  if (longlist.storyIds.length > 0) return longlist
  if (hasLonglistOptions(options)) throw new BadRequestError('No published stories match these options')
  throw new Error('No recent stories to assign')
}
