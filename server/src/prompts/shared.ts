import { config } from '../config.js'
import { escapeXml } from '../lib/xml.js'

export { escapeXml }

export interface Guidelines {
  factors: string
  antifactors: string
  ratings: string
}

export function buildGuidelinesXml(g: Guidelines): string {
  return `<FACTORS>\n${g.factors}\n</FACTORS>\n\n<TOPIC-SPECIFIC LIMITING FACTORS>\n${g.antifactors}\n</TOPIC-SPECIFIC LIMITING FACTORS>\n\n<CRITERIA>\n${g.ratings}\n</CRITERIA>`
}

// ---------------------------------------------------------------------------
// Emotion tag definitions (single source of truth)
// ---------------------------------------------------------------------------

/**
 * Prompt block for emotion tag guidance.
 * Include in any prompt that asks the LLM to assign emotion tags.
 * Uplifting judges the main development and leans glass half full: real progress with a
 * caveat is uplifting, not calm (owner, 2026-11-30; `.context/llm-analysis.md`, "Emotion tags").
 */
export const EMOTION_TAGS_PROMPT_BLOCK = `<EMOTION TAGS>
- uplifting: The main development is progress: something improved, was achieved, or took a credible step toward getting better. Remaining obstacles, unfinished goals or open questions don't change that; the tag judges the main development, not what is still left to do. A story that can be read as progress or as shortfall is uplifting when the progress is real. An election result, a party's or team's win, or a new government is never uplifting, whatever it may lead to.
- frustrating: Negative, disappointing, or angering.
- scary: Frightening (e.g. increased existential risks, wars, threats).
- calm: Neutral, or mixed where the main development is not progress (a report published, a plan debated, routine product or business updates, gains and losses roughly balanced).
</EMOTION TAGS>`

/**
 * The four tags' compact definitions, for Zod schema .describe() calls: every schema that asks for
 * an emotion tag shares them, so its guidance stays consistent with the prompt block.
 */
export const EMOTION_TAG_DEFINITIONS =
  "uplifting: the main development is progress (something improved, was achieved, or took a credible step toward getting better); remaining obstacles, unfinished goals or open questions don't change that, since the tag judges the main development, not what is still left to do. A story that can be read as progress or as shortfall is uplifting when the progress is real. An election result, a party's or team's win, or a new government is never uplifting, whatever it may lead to. " +
  'frustrating: negative, disappointing, or angering. ' +
  'scary: frightening (e.g. increased existential risks, wars, threats). ' +
  'calm: neutral, or mixed where the main development is not progress (a report published, a plan debated, routine product or business updates, gains and losses roughly balanced).'

/** The emotion tag of an article, as pre-assessment and reclassification ask for it. */
export const EMOTION_TAG_SCHEMA_DESCRIPTION = 'Emotion tag based on how the article affects readers. ' + EMOTION_TAG_DEFINITIONS

// ---------------------------------------------------------------------------
// Shared prompt building blocks
// ---------------------------------------------------------------------------

export interface StoryForPrompt {
  id: string
  title: string
  content: string
}

export interface IssueForPrompt {
  slug: string
  name: string
  description: string
}

/**
 * Format an array of issues as XML for prompt inclusion.
 */
export function formatIssuesBlock(issues: IssueForPrompt[]): string {
  let block = '<ISSUES>\n'
  for (const issue of issues) {
    block += `<ISSUE slug="${escapeXml(issue.slug)}" name="${escapeXml(issue.name)}">${escapeXml(issue.description)}</ISSUE>\n`
  }
  block += '</ISSUES>'
  return block
}

/**
 * Format an array of stories as the `<ARTICLES>` prompt block.
 * Renders every story it is given: the caller controls batch size
 * (`config.preassess.batchSize`), so anything dropped here would silently
 * go unclassified.
 */
export function formatArticlesBlock(stories: StoryForPrompt[], contentMaxLength: number = config.preassess.contentMaxLength): string {
  let block = '<ARTICLES>'
  for (const story of stories) {
    block += `\n\n-----\nArticle ID: ${story.id}`
    block += `\nTitle: ${story.title}`
    block += `\n${story.content.substring(0, contentMaxLength)} ...`
  }
  block += '\n</ARTICLES>'
  return block
}
