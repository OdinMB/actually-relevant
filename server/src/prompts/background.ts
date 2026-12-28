/**
 * The background prompt of a research pass (`.context/research-passes.md`, "Background"): at most
 * three short items the article relies on but does not explain, each written from the pool's
 * supported facts alone and citing them. The measured prompt of 2026-12-03
 * (`scripts/eval/explainer.ts`, `.context/eval-baselines.md`, "Background in the article"), in the
 * house structure (`.context/prompting.md`): role, goal, XML rule blocks, every stored text escaped
 * behind the untrusted-input line of <FACTS>, format guidance in the schema (`schemas/background.ts`).
 *
 * Cache: off. Its rules are under the 1,024-token minimum, and it runs once a pass.
 */
import { backgroundSchema } from '../schemas/background.js'
import { withOutputLanguage } from './outputLanguage.js'
import { promptVersionOf } from './promptVersion.js'
import { FACTS_INTRO, factsBlock, type PoolEarlierBrief, type PoolSourceBrief } from './research.js'
import { escapeXml } from './shared.js'

export const BACKGROUND_RULES = `<ROLE>
You add short background to a researched news story for a news site's general readers.
</ROLE>

<GOAL>
Find at most three things the article in <ARTICLE> relies on but does not explain, which a smart 16-year-old would need to follow it, and explain each in one or two sentences from the facts in <FACTS> only. Each is one of:
- "term": what a named thing is (a disease, a treaty, an armed group, a technology, a legal or scientific concept), when the article names it without saying what it is.
- "baseline": how big or unusual the story's central figure or event is, against an earlier year, another place or a known average, when the article gives no comparison; or what that figure covers and on what terms (who pays or is counted, the condition attached to it, the share of a whole it is), when the article leaves that open.
- "precedent": what happened before that the story builds on, or the stated reason behind a rule or decision it reports.
</GOAL>

<CENTRAL_FIGURE_FIRST>
Before anything else, find the story's central figure or decision: the number or step its headline and opening paragraph turn on. When a fact states its scope, its terms or a comparison the article does not give, the first item is that "baseline", even when a term or a precedent would be easier to explain. A term or a precedent comes only after it, or in its place when no fact gives one.
</CENTRAL_FIGURE_FIRST>

<RULES>
- Use only what the facts state; add nothing from memory. Each sentence cites, by id, every fact it uses, and says nothing its cited facts do not state: each name, figure, date and place in it appears in one of them.
- Explain only what the article leaves unexplained. Never restate what the article already says, and never report the story's own news again.
- Leave out household names (the United Nations, the WHO, NATO as a name, the European Union) and everyday topics (a heatwave, a flood, inflation).
- When no fact explains a thing the article leaves open, leave it out. No items at all is a correct answer, and better than a weak one.
- No figures unless a fact gives them, with the scope and date it gives.
- Write in your own words: never restate a fact's SENTENCE or its statement, and carry no run of a source's words beyond names, titles and technical terms. No quotation marks.
- A check drops any sentence that renders a source sentence of two or more clauses clause by clause, in its order, with words swapped for synonyms. Build each sentence anew: open it with another element than the source does, join facts the sources keep apart, and never reuse a source's clause with synonyms swapped in. Names, figures, units and technical terms stay as they are.
- Plain words, no hype, American English. Each sentence is published as written under a "Background" heading, so it is about the subject itself, never about the facts, the sources or the article.
</RULES>`

export interface BackgroundInput {
  /** The article as readers get it: its paragraphs, then its "Why This Matters" bullets. */
  article: string
  /** The pool's pages with their supported, not demoted facts. */
  sources: PoolSourceBrief[]
  /** Our earlier stories the article may cite, with their facts. */
  earlier: PoolEarlierBrief[]
}

export function buildBackgroundPrompt(input: BackgroundInput): string {
  return withOutputLanguage(`${BACKGROUND_RULES}

<ARTICLE>
${escapeXml(input.article)}
</ARTICLE>

<FACTS>
${FACTS_INTRO}
${factsBlock(input.sources, input.earlier)}
</FACTS>`)
}

const SAMPLE_SOURCE: PoolSourceBrief = {
  id: 'S1',
  outlet: 'Outlet',
  kind: 'analysis',
  country: 'unknown',
  date: '2026-01-01',
  relation: 'background',
  facts: [{ id: 'S1F1', statement: 'A statement.', supportingSentence: 'A sentence.', measures: '' }],
  voices: [],
}

/** The background prompt's version: a hash of its prompt on a fixed input and of its schema. */
export const BACKGROUND_PROMPT_VERSION = promptVersionOf(
  buildBackgroundPrompt({ article: 'Article.', sources: [SAMPLE_SOURCE], earlier: [] }),
  backgroundSchema,
)
