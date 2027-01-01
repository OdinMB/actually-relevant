import { config } from '../config.js'
import { BRIEF_RULE, EDITORS_CRITERIA, briefLine, selectArticle, type EditorsRequest, type StoryForNewsletterSelect } from './newsletter-select.js'

/**
 * The Actually Uplifting issue's pick, asked only when the longlist has more uplifting stories than the
 * issue carries (`services/upliftingIssue.ts`): exactly `count` of `stories`, which come most relevant
 * first. Every story is tagged uplifting, so the prompt names no tone.
 *
 * Cache: off. One call an issue, so a cache write would never be read.
 * House order (`.context/prompting.md`): the rules first, the stories next, the call's counts last in `<REQUEST>`.
 *
 * Without `editors` the weekly prompt, unchanged; with it an editor's issue (`EditorsRequest`: the
 * count is `count`, no "weekly", the day each story was found, the brief when there is one).
 */
export function buildUpliftingSelectPrompt(stories: StoryForNewsletterSelect[], count: number, editors?: EditorsRequest): string {
  const name = config.site.upliftingEditionName
  const role = editors
    ? `You are a senior editorial curator selecting stories for an issue of ${name}, a newsletter of only positive news about the developments that matter most to humanity.`
    : `You are a senior editorial curator selecting stories for ${name}, a weekly newsletter of only positive news about the developments that matter most to humanity.`
  const goal = editors
    ? `Select exactly as many of the following stories as <REQUEST> asks for, for this issue.

Return only the IDs of the selected stories.${editors.brief ? `\n\n${BRIEF_RULE}` : ''}`
    : `Select exactly as many of the following stories as <REQUEST> asks for, for this week's issue.

Return only the IDs of the selected stories.`
  const order = editors
    ? EDITORS_CRITERIA
    : '- The articles are listed from the highest relevance rating down: between stories that are otherwise comparable, prefer the one listed first.'

  let query = `<ROLE>
${role}
</ROLE>

<GOAL>
${goal}
</GOAL>

<SELECTION_CRITERIA>
- Pick stories that complement each other — avoid two stories covering the same event or angle.
- Prefer stories with concrete, demonstrated progress over announcements or speculation.
- Prefer stories about systemic shifts (policy changes, new norms, international agreements) over isolated incidents.
- Prefer stories with broad scale and lasting consequences.
- Cover as many of the issue categories as the stories allow.
${order}
</SELECTION_CRITERIA>

<ARTICLES>
`

  for (const story of stories) query += selectArticle(story, Boolean(editors), false)

  query += `</ARTICLES>

<REQUEST>
Select: ${count} stories
Stories: ${stories.length}${briefLine(editors?.brief)}
</REQUEST>`

  return query
}
