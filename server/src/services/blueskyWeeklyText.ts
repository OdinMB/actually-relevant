/**
 * The text of the weekly Bluesky posts of a newsletter issue and a podcast episode (.context/bluesky.md,
 * "Weekly posts"): a fixed template, no model call. Their headlines and titles are AI-written, so the
 * post ends with the AI label the story posts carry (`SOCIAL_POST_AI_SEGMENT`); a post with no AI text
 * has none. Everything fits Bluesky's 300 graphemes.
 */
import type { NewsletterEdition } from '@prisma/client'
import { SOCIAL_POST_AI_SEGMENT } from '../lib/aiLabelCopy.js'
import { editionCopy } from './newsletterEdition.js'

export const BLUESKY_GRAPHEME_LIMIT = 300

const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' })

/** Graphemes, as Bluesky counts a post's length. */
export function countGraphemes(text: string): number {
  return [...segmenter.segment(text)].length
}

function shorten(text: string, graphemes: number): string {
  const parts = [...segmenter.segment(text)].map(s => s.segment)
  return parts.length <= graphemes ? text : `${parts.slice(0, Math.max(1, graphemes - 1)).join('')}…`
}

/**
 * The head line, the item lines (each behind `prefix`) and, when `aiText` holds, the AI label: items
 * are dropped from the end while the post is too long, and a lone item that still does not fit is
 * shortened with an ellipsis.
 */
function composePost(head: string, items: string[], prefix: string, aiText: boolean): string {
  const tail = aiText ? [SOCIAL_POST_AI_SEGMENT] : []
  const join = (lines: string[]) => [head, ...lines.map(line => `${prefix}${line}`), ...tail].join('\n')
  const kept = [...items]
  while (kept.length > 1 && countGraphemes(join(kept)) > BLUESKY_GRAPHEME_LIMIT) kept.pop()
  const [first] = kept
  if (kept.length === 1 && first !== undefined) {
    const over = countGraphemes(join(kept)) - BLUESKY_GRAPHEME_LIMIT
    if (over > 0) kept[0] = shorten(first, countGraphemes(first) - over)
  }
  return join(kept)
}

/** "This week's Actually Relevant newsletter:" and the issue's top headlines; the issue title when it has none. */
export function newsletterPostText(edition: NewsletterEdition, title: string, headlines: string[]): string {
  const head = `This week's ${editionCopy(edition).name} newsletter:`
  return headlines.length > 0 ? composePost(head, headlines, '• ', true) : composePost(head, [title], '• ', false)
}

/** "New episode of <show>:" and the episode's title. */
export function episodePostText(showTitle: string, episodeTitle: string): string {
  return composePost(`New episode of ${showTitle}:`, [episodeTitle], '', true)
}
