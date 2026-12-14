/**
 * What an issue's email shows in the inbox before it is opened: the subject line and the hidden
 * preview text (preheader). Built from the issue's stored content and its stories' stored
 * relevance, with no model call; the stories are the headings the email shows, so a heading edited
 * by hand appears as edited. The archive and the web edition keep the issue title; the web
 * edition's link preview takes the subject's form for its og:title (`pagePreviews.ts`).
 *
 * - Subject: `<label>: <lead headline>`, where the label is "Week 43" for a weekly title
 *   ("Week 43, 2026", `getWeekTitle()`) and the whole title otherwise, and the lead is the story with
 *   the highest `relevance` (ties and unrated stories in the issue's order, unrated last). No story:
 *   the title alone, as before. An Actually Uplifting issue's subject starts with its edition's
 *   label: "Actually Uplifting · Week 43: …".
 * - Preview text: the AI marker (`NEWSLETTER_PREVIEW_AI_MARKER`), then the next two stories by the
 *   same ranking. One story: the email's own top label (`NEWSLETTER_TOP_LABEL`), so the subject's AI
 *   headline always has a label beside it. None: empty.
 *
 * Both are plain text on one line; `renderHtml()` escapes the preview text into the email.
 *
 * The web archive lists each issue with the same ranking's top headlines (`topHeadlines`,
 * `newsletterArchive.ts`), ranked by today's ratings, so it matches the email's subject and preview
 * unless a story was re-rated after the send.
 */
import type { NewsletterEdition, Prisma } from '@prisma/client'
import { NEWSLETTER_PREVIEW_AI_MARKER, NEWSLETTER_TOP_LABEL } from '../lib/aiLabelCopy.js'
import prisma from '../lib/prisma.js'
import { storyHeadings } from './newsletterContent.js'
import { editionCopy } from './newsletterEdition.js'

/** A story as the email shows it: its heading, and its stored rating (null: unrated or not found). */
export interface InboxStory {
  headline: string
  relevance: number | null
}

export interface InboxPreview {
  subject: string
  /** Empty only when the issue has no story: the email then carries no preview block. */
  preheader: string
}

/** The longest subject, in characters, before the lead headline is shortened. */
export const SUBJECT_MAX_CHARS = 95
/**
 * A shortened headline gets at least this many characters of room, however long the title in front
 * of it; the cut at a word can keep fewer.
 */
const MIN_HEADLINE_CHARS = 30
/** How many stories after the lead the preview text names. */
const PREVIEW_STORIES = 2

/** The title `getWeekTitle()` gives a weekly issue, "Week 43, 2026"; its first group is the label. */
const WEEK_TITLE = /^(Week \d{1,2}), \d{4}$/

/** Line breaks, tabs and other control characters become single spaces: a subject is one line. */
const oneLine = (text: string) => text.replace(/[\s\p{Cc}]+/gu, ' ').trim()

/** "Week 43" for a weekly title, else the title itself. */
function issueLabel(title: string): string {
  const line = oneLine(title)
  return WEEK_TITLE.exec(line)?.[1] ?? line
}

/** `text` in at most `max` characters: cut at a word where it can be, ending in an ellipsis. */
function shorten(text: string, max: number): string {
  // By code point, so an emoji is never split in half
  const chars = Array.from(text)
  if (chars.length <= max) return text
  const cut = chars.slice(0, max - 1).join('')
  const endsAtWord = /\s/.test(chars[max - 1] ?? '')
  const atWord = endsAtWord ? cut : cut.replace(/\s+\S*$/, '')
  // A word longer than half the room is cut where the room ends
  const kept = atWord.length >= cut.length / 2 ? atWord : cut
  return `${kept.replace(/[\s,;:–—-]+$/u, '')}…`
}

/**
 * Most relevant first; the sort is stable, so ties keep the issue's order. Unrated stories go last.
 * The first is the issue's lead story.
 */
export function byRelevance<T extends Pick<InboxStory, 'relevance'>>(stories: T[]): T[] {
  const rank = (story: T) => story.relevance ?? -1
  return [...stories].sort((a, b) => rank(b) - rank(a))
}

/**
 * `<label>: <lead headline>`, the headline shortened to fit: the subject, and the issue's link-preview
 * title. `editionLabel` goes in front ("Actually Uplifting · ", `newsletterEdition.ts`); the full
 * edition has none.
 */
export function leadLine(title: string, leadHeadline: string, editionLabel = ''): string {
  const prefix = `${editionLabel}${issueLabel(title)}: `
  const room = Math.max(MIN_HEADLINE_CHARS, SUBJECT_MAX_CHARS - Array.from(prefix).length)
  return `${prefix}${shorten(oneLine(leadHeadline), room)}`
}

/**
 * The headlines of the issue's `count` most relevant stories by `byRelevance`, each whole and on one
 * line: the subject's lead first, then the stories the preview text names.
 */
export function topHeadlines(stories: InboxStory[], count: number): string[] {
  return byRelevance(stories)
    .slice(0, count)
    .map(story => oneLine(story.headline))
}

/** The subject line and preview text for an issue with this title and these stories (in the email's order). */
export function inboxPreview(title: string, stories: InboxStory[], editionLabel = ''): InboxPreview {
  const [lead, ...next] = topHeadlines(stories, 1 + PREVIEW_STORIES)
  if (lead === undefined) return { subject: `${editionLabel}${title}`, preheader: '' }

  const subject = leadLine(title, lead, editionLabel)
  const preheader = next.length > 0 ? `${NEWSLETTER_PREVIEW_AI_MARKER} ${next.join(' · ')}` : `${NEWSLETTER_TOP_LABEL.lead} ${NEWSLETTER_TOP_LABEL.text}`
  return { subject, preheader }
}

/**
 * The stories each issue's email shows, in its order, each with its story's stored relevance: one
 * list per content, in the order given, from one query for all of them.
 */
export async function inboxStoriesOf(contents: string[], client: Prisma.TransactionClient = prisma): Promise<InboxStory[][]> {
  const headings = contents.map(content => storyHeadings(content))
  const ids = [...new Set(headings.flat().flatMap(heading => (heading.storyId ? [heading.storyId] : [])))]
  const rows = ids.length > 0 ? await client.story.findMany({ where: { id: { in: ids } }, select: { id: true, relevance: true } }) : []
  const relevance = new Map(rows.map(row => [row.id, row.relevance]))
  return headings.map(issue => issue.map(({ headline, storyId }) => ({ headline, relevance: storyId ? (relevance.get(storyId) ?? null) : null })))
}

/** The stories the issue's email shows, in its order, each with its story's stored relevance. */
export async function inboxStories(content: string, client: Prisma.TransactionClient = prisma): Promise<InboxStory[]> {
  const [stories = []] = await inboxStoriesOf([content], client)
  return stories
}

/** The subject line and preview text of an issue as it is stored now. */
export async function loadInboxPreview(
  newsletter: { title: string; content: string; edition: NewsletterEdition },
  client: Prisma.TransactionClient = prisma,
): Promise<InboxPreview> {
  return inboxPreview(newsletter.title, await inboxStories(newsletter.content, client), editionCopy(newsletter.edition).label)
}
