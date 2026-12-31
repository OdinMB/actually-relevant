/**
 * Which stories an Actually Uplifting issue carries (ADR-0052, `.context/newsletter-podcast.md`,
 * "Editions"). The lifecycle's assign and select moves call these for an issue of that edition, in
 * place of `newsletterLonglist.ts`'s `fullLonglist` and `newsletter.ts`'s `pickShortlist`; every rule
 * of the moves holds as for the full edition.
 *
 * - Longlist: the published stories tagged `uplifting` crawled in the last `storyAssignmentDays`
 *   days that no other built Actually Uplifting issue carries on its shortlist, most relevant first,
 *   then newest. Only this window, unless an editor's options give other dates (or a topic, search
 *   or minimum rating); the weekly job never reaches back into earlier weeks.
 * - Shortlist: the whole longlist while it holds at most `config.newsletter.uplifting.maxStories`
 *   stories (or the total an editor asks for), with no model call; with more, the newsletter
 *   selection model picks that many, following an editor's brief when one is given. The select move
 *   then swaps a pick for newer coverage inside the longlist, as for the full edition.
 */
import { HumanMessage } from '@langchain/core/messages'
import type { Prisma } from '@prisma/client'
import prisma from '../lib/prisma.js'
import { config } from '../config.js'
import { createLogger } from '../lib/logger.js'
import { BadRequestError } from '../utils/errors.js'
import { buildUpliftingSelectPrompt } from '../prompts/index.js'
import { newsletterSelectResultSchema } from '../schemas/llm.js'
import { getLLMByTier, rateLimitDelay } from './llm.js'
import { editorChoice, type ShortlistOptions, type ShortlistPicks } from './newsletter.js'
import { hasLonglistOptions, longlistWhere, takeLonglist, type LonglistOptions, type Longlist } from './newsletterLonglist.js'
import { upliftingSelectInput } from './promptInputs.js'

const log = createLogger('uplifting-issue')

/**
 * The uplifting stories no other built Actually Uplifting issue carries, most relevant first, then
 * newest, at most `maxLonglist`; empty when there are none. Without options the week's
 * (`newsletterLonglist.ts`); an editor's options set the dates, topic, search and minimum rating, and
 * the stories are always the uplifting ones. `issueId` is the issue being built, whose own shortlist
 * does not count. The weekly job's "no issue this week" check reads the same list.
 */
export async function upliftingCandidates(client: Prisma.TransactionClient = prisma, issueId?: string, options: LonglistOptions = {}): Promise<Longlist> {
  const others = await client.newsletter.findMany({
    where: { edition: 'uplifting', html: { not: '' }, ...(issueId ? { id: { not: issueId } } : {}) },
    select: { selectedStoryIds: true },
  })
  const carried = [...new Set(others.flatMap(issue => issue.selectedStoryIds))]
  const where: Prisma.StoryWhereInput = {
    AND: [longlistWhere({ ...options, upliftingOnly: true }), ...(carried.length > 0 ? [{ id: { notIn: carried } }] : [])],
  }
  return takeLonglist(where, 'relevance', client)
}

/** This week's candidates' ids (`upliftingCandidates` without options), as the weekly jobs count them. */
export async function upliftingCandidateIds(client: Prisma.TransactionClient = prisma, issueId?: string): Promise<string[]> {
  return (await upliftingCandidates(client, issueId)).storyIds
}

/** The issue's longlist (`upliftingCandidates`); refused when no uplifting story is left to carry. */
export async function upliftingLonglist(client: Prisma.TransactionClient, issueId: string, options: LonglistOptions = {}): Promise<Longlist> {
  const longlist = await upliftingCandidates(client, issueId, options)
  if (longlist.storyIds.length > 0) return longlist
  throw new BadRequestError(hasLonglistOptions(options) ? 'No uplifting stories match these options' : 'No uplifting stories to assign this week')
}

/**
 * The shortlist of an issue with a (non-empty) longlist: all of it up to `maxStories` (or the
 * editor's `total`), else the model's pick of that many, only longlist ids and each once. With each
 * longlist story's section, for the newer-coverage swap. `perTopic` is not for this edition (the
 * select move refuses it).
 */
export async function pickUpliftingShortlist(newsletter: { id: string; storyIds: string[] }, options: ShortlistOptions = {}): Promise<ShortlistPicks> {
  const rows = await prisma.story.findMany({
    where: { id: { in: newsletter.storyIds } },
    select: {
      id: true,
      title: true,
      sourceTitle: true,
      summary: true,
      emotionTag: true,
      dateCrawled: true,
      issue: { select: { id: true, name: true, parentId: true, parent: { select: { name: true } } } },
      feed: { select: { issue: { select: { name: true, parentId: true, parent: { select: { name: true } } } } } },
    },
  })
  const editors = editorChoice(options)
  const stories = upliftingSelectInput(rows, newsletter.storyIds, Boolean(editors))
  const sections = new Map(stories.map(story => [story.id, story.issueName]))
  const maxStories = options.total ?? config.newsletter.uplifting.maxStories
  if (stories.length <= maxStories) return { storyIds: stories.map(story => story.id), sections }

  log.info({ newsletterId: newsletter.id, storyCount: stories.length, maxStories }, `selecting stories for the ${config.site.upliftingEditionName} issue`)
  await rateLimitDelay()
  const llm = getLLMByTier(config.newsletter.selectModelTier).withStructuredOutput(newsletterSelectResultSchema)
  // Retried by the OpenAI SDK (maxRetries in createChatModel), not by withRetry
  const response = await llm.invoke([new HumanMessage(buildUpliftingSelectPrompt(stories, maxStories, editors))])

  const onLonglist = new Set(sections.keys())
  const storyIds = [...new Set(response.selectedIds.filter(id => onLonglist.has(id)))].slice(0, maxStories)
  log.info({ newsletterId: newsletter.id, selectedCount: storyIds.length }, `${config.site.upliftingEditionName} story selection complete`)
  return { storyIds, sections }
}
