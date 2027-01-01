import { escapeXml } from './shared.js'

export interface StoryForNewsletterSelect {
  id: string
  title: string | null
  summary: string | null
  issueName: string
  emotionTag: string | null
  /** The day the story was found (YYYY-MM-DD); listed only in an editor's selection. */
  dateFound?: string
}

/**
 * An editor's selection (Select Stories with options, `.context/newsletter-podcast.md`, "Story
 * selection"): a total in place of the count per category, and a brief the model follows. Its
 * presence alone (even empty, for a changed count per category) gives the issue prompt in place of
 * the weekly one: no "weekly", the stories listed most relevant first with the day each was found.
 */
export interface EditorsRequest {
  total?: number
  brief?: string
}

/** The rule an editor's brief adds to a selection prompt's goal. */
export const BRIEF_RULE =
  "<REQUEST> carries an editor's brief for this issue. Follow it; apply the selection criteria below wherever it leaves the choice open, and where the two conflict, the brief wins."

/** The criteria an editor's selection adds: the listing order and the dates. */
export const EDITORS_CRITERIA =
  '- The articles are listed from the highest relevance rating down: between stories that are otherwise comparable, prefer the one listed first.\n' +
  '- <DATE> is the day the story was found; use it where the brief asks about time.'

/** One article of a selection prompt; the date only in an editor's selection. */
export function selectArticle(story: StoryForNewsletterSelect, editors: boolean, emotion: boolean): string {
  return (
    `<ARTICLE>\n` +
    `<ID>${story.id}</ID>\n` +
    `<ISSUE>${escapeXml(story.issueName)}</ISSUE>\n` +
    (emotion ? `<EMOTION>${escapeXml(story.emotionTag || 'calm')}</EMOTION>\n` : '') +
    (editors && story.dateFound ? `<DATE>${story.dateFound}</DATE>\n` : '') +
    `<TITLE>${escapeXml(story.title || '')}</TITLE>\n` +
    `<SUMMARY>${escapeXml(story.summary || '')}</SUMMARY>\n` +
    `</ARTICLE>\n`
  )
}

/** The brief's line in `<REQUEST>`, on one line. */
export function briefLine(brief: string | undefined): string {
  return brief ? `\nEditor's brief: ${escapeXml(brief.replace(/\s+/g, ' ').trim())}` : ''
}

/**
 * Cache: off. One call an issue, so a cache write would never be read.
 * House order (`.context/prompting.md`): the rules first, the stories next, the call's counts and
 * categories last in `<REQUEST>`.
 *
 * Without `editors` the weekly prompt, unchanged; with it the issue prompt (`EditorsRequest`).
 */
export function buildNewsletterSelectPrompt(
  stories: StoryForNewsletterSelect[],
  storiesPerIssue: number,
  issueNames: string[],
  editors?: EditorsRequest,
): string {
  if (editors) return buildEditorsPrompt(stories, storiesPerIssue, issueNames, editors)
  let query = `<ROLE>
You are a senior editorial curator selecting stories for a weekly newsletter about the most relevant developments for humanity.
</ROLE>

<GOAL>
Select exactly the number of stories per category that <REQUEST> gives from each of the issue categories it lists (the total it gives).

Return only the IDs of the selected stories.

If a category has fewer stories available than that number, select all of them.
</GOAL>

<SELECTION_CRITERIA>
- Pick stories that complement each other — avoid two stories covering the same event or angle.
- Prefer stories with concrete, demonstrated real-world impact over announcements or speculation.
- Prefer stories about systemic shifts (policy changes, new norms, international agreements) over isolated incidents.
- Prefer stories with broad scale and lasting consequences.
- Within each category, aim for a mix of tone and subject matter to keep the newsletter engaging.
- Uplifting stories: Aim for at least one third to one half of the total selected stories to be uplifting (tagged "uplifting" in the Emotion field). When choosing between stories of similar relevance, prefer the uplifting one. This does not mean forcing low-relevance uplifting stories over high-relevance alternatives — relevance still matters.
</SELECTION_CRITERIA>

<ARTICLES>
`

  for (const story of stories) query += selectArticle(story, false, true)

  query += `</ARTICLES>

<REQUEST>
Stories per category: ${storiesPerIssue} (${storiesPerIssue * issueNames.length} stories total)
Issue categories (${issueNames.length}):
${issueNames.map((n, i) => `${i + 1}. ${n}`).join('\n')}
</REQUEST>`

  return query
}

/** An editor's selection: a count per category or a total, and the brief when there is one. */
function buildEditorsPrompt(stories: StoryForNewsletterSelect[], storiesPerIssue: number, issueNames: string[], editors: EditorsRequest): string {
  const total = editors.total
  const goal =
    total === undefined
      ? `Select exactly the number of stories per category that <REQUEST> gives from each of the issue categories it lists (the total it gives).

Return only the IDs of the selected stories.

If a category has fewer stories available than that number, select all of them.`
      : `Select exactly as many stories as <REQUEST> asks for, from any of the issue categories it lists.

Return only the IDs of the selected stories.

If fewer stories are available than that number, select all of them.`
  const spread =
    total === undefined
      ? '- Within each category, aim for a mix of tone and subject matter to keep the newsletter engaging.'
      : '- Cover as many of the issue categories as the stories allow, with a mix of tone and subject matter to keep the newsletter engaging.'

  let query = `<ROLE>
You are a senior editorial curator selecting stories for an issue of a newsletter about the most relevant developments for humanity.
</ROLE>

<GOAL>
${goal}${editors.brief ? `\n\n${BRIEF_RULE}` : ''}
</GOAL>

<SELECTION_CRITERIA>
- Pick stories that complement each other — avoid two stories covering the same event or angle.
- Prefer stories with concrete, demonstrated real-world impact over announcements or speculation.
- Prefer stories about systemic shifts (policy changes, new norms, international agreements) over isolated incidents.
- Prefer stories with broad scale and lasting consequences.
${spread}
- Uplifting stories: Aim for at least one third to one half of the total selected stories to be uplifting (tagged "uplifting" in the Emotion field). When choosing between stories of similar relevance, prefer the uplifting one. This does not mean forcing low-relevance uplifting stories over high-relevance alternatives — relevance still matters.
${EDITORS_CRITERIA}
</SELECTION_CRITERIA>

<ARTICLES>
`

  for (const story of stories) query += selectArticle(story, true, true)

  const count =
    total === undefined ? `Stories per category: ${storiesPerIssue} (${storiesPerIssue * issueNames.length} stories total)` : `Select: ${total} stories`
  query += `</ARTICLES>

<REQUEST>
${count}
Issue categories (${issueNames.length}):
${issueNames.map((n, i) => `${i + 1}. ${n}`).join('\n')}${briefLine(editors.brief)}
</REQUEST>`

  return query
}
