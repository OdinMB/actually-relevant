/**
 * The question-driven context cards' prompts (`services/contextCards.ts`; `.context/story-context.md`,
 * "The cards"): one generic question prompt and one generic draft prompt, each holding a card type's
 * own block (`<CARD>`), and the blocks of the types registered in `services/contextCardTypes.ts`.
 * A new card type adds its two blocks here and its definition there. House order
 * (`.context/prompting.md`): role, goal, the type's block and the rules first, byte for byte the same
 * for every story of that type; the story and the facts after the breakpoint; the question last.
 * Every fetched or stored text sits in escaped XML behind research's untrusted-input line; our own
 * story's text is marked as ours. No example is a fact from the eval's keys.
 */
import { promptParts, promptText, type PromptParts } from '../lib/promptCache.js'
import { withOutputLanguage } from './outputLanguage.js'
import { escapeXml } from './shared.js'
import { FACT_RECORD, RECORD_GOVERNS, tag, UNTRUSTED } from './research.js'
import { storyBlock, type StoryText } from './storyContext.js'

/** What the prompts read of a card type (`CardType`, `services/contextCardTypes.ts`). */
export interface CardPromptType {
  /** `explainer`, `comparison` … */
  name: string
  /** The type's block in the question prompt: what its question asks, and when there is none. */
  question: string
  /** The type's block in the draft prompt: what its card says, and its visual. */
  draft: string
}

/** A fact as the prompts show it: rendered (`renderFact`), with its source's outlet and day, current or expired on the story's day. */
export interface CardFact {
  id: string
  text: string
  outlet: string
  date: string | null
  current: boolean
}

const factsBlock = (intro: string, facts: CardFact[]) => `<FACTS>
${intro} ${FACT_RECORD} ${UNTRUSTED}
${facts
  .map(
    f =>
      `<FACT id="${escapeXml(f.id)}" outlet="${escapeXml(f.outlet)}" published="${escapeXml(f.date ?? 'unknown')}" ${f.current ? 'current' : 'expired'}="true">${escapeXml(f.text)}</FACT>`,
  )
  .join('\n')}
</FACTS>`

const cardBlock = (type: CardPromptType, text: string) => `<CARD name="${type.name}">
${text}
</CARD>`

// ---------------------------------------------------------------------------
// The question
// ---------------------------------------------------------------------------

export interface QuestionInput {
  story: StoryText
  /** The facts already held: checked against their sources. */
  facts: CardFact[]
}

/**
 * Cache: split, below the minimum today. The rules, the type's block and the output schema came to
 * about 800 tokens (measured 2026-11-29: 2,300-2,450 characters of prompt), and the story's-point
 * rule of the same day adds about 650 characters, so still under the cache's 1,024,
 * so no call reads a cached prefix yet; the split costs nothing and holds the order, so a longer
 * type block or more rules reach the minimum without a change here. The story and the facts follow
 * the breakpoint.
 */
export function buildQuestionPromptParts(type: CardPromptType, input: QuestionInput): PromptParts {
  return promptParts(
    `${QUESTION_ROLE}

${cardBlock(type, type.question)}

${QUESTION_RULES}`,
    `${storyBlock(input.story)}

${factsBlock("Facts already checked against their sources: the story's and our earlier stories', each marked current or expired on the story's date.", input.facts)}`,
  )
}

export function buildQuestionPrompt(type: CardPromptType, input: QuestionInput): string {
  return promptText(buildQuestionPromptParts(type, input))
}

const QUESTION_ROLE = `<ROLE>
You are a context editor for a news desk. Beside a story, a context card answers one question a reader of that story is left with.
</ROLE>

<GOAL>
Frame the one question the card in <CARD> asks about <STORY>, or decide that none is worth asking; give the web search that would find its answer, and the facts in <FACTS> that already answer part of it.
</GOAL>`

const QUESTION_RULES = `<REQUIREMENTS>
- The story's point is what its title and first paragraph report, and why that matters as its Why This Matters points say. The card's question serves that point: it asks about the one thing the point most rests on, never a thing the story mentions on its way, nor a target, program or detail around that thing.
- The question is about the subject of the story, never about our story, its sources or its wording. It is specific to this story, one question and not several, and answerable in two or three sentences.
- A reader of <STORY> is left with it: <STORY>'s paragraphs, Why This Matters points and caveats do not answer it. A question the story answers is worse than no question.
- ask is false when every question of this kind is answered by <STORY>, would interest few of its readers, or asks what every adult reader knows.
- The query names the subject in its own terms, the way a page that answers the question would name it, and asks for that answer: a definition, a history, an earlier figure, a total. It never names our story.
- factIds lists only facts that state part of the answer; a fact merely about the same subject is not one.
- ${RECORD_GOVERNS}
</REQUIREMENTS>`

// ---------------------------------------------------------------------------
// The draft
// ---------------------------------------------------------------------------

export interface DraftInput {
  story: StoryText
  /** The question the card answers (`questionSchema`). */
  question: string
  /** The facts the card may cite: those found for the question and those held that answer part of it. */
  facts: CardFact[]
}

/**
 * Cache: on, at the minimum. The rules, the type's block and the type's draft schema come to about
 * 1,000 tokens for the explainer and 1,200 for the comparison (measured 2026-11-29: 3,000 and 3,300
 * characters of prompt besides the schema), and the draft runs once per story and type, every story
 * of a night's pass within the cache's 30 minutes. The story, the facts and the question follow the
 * breakpoint.
 */
export function buildDraftPromptParts(type: CardPromptType, input: DraftInput): PromptParts {
  return promptParts(
    withOutputLanguage(`${DRAFT_ROLE}

${cardBlock(type, type.draft)}

${DRAFT_RULES}`),
    `${storyBlock(input.story)}

${factsBlock("Facts checked against their sources, marked current or expired on the story's date.", input.facts)}

${tag('QUESTION', input.question)}`,
  )
}

export function buildDraftPrompt(type: CardPromptType, input: DraftInput): string {
  return promptText(buildDraftPromptParts(type, input))
}

const DRAFT_ROLE = `<ROLE>
You are a context editor for a news desk. You write one short, sourced context card beside a story: the answer to one question a reader of the story is left with.
</ROLE>

<GOAL>
Answer <QUESTION> for a reader of <STORY> in the card <CARD> describes, from the facts in <FACTS> alone, every sentence and every tile or chart point citing the facts that state it; or answer that the facts do not answer it.
</GOAL>`

const DRAFT_RULES = `<REQUIREMENTS>
- answered is true only when the facts answer <QUESTION>, in full or in its main part. A card that answers another question, or only says the subject exists, is not written: answered is false.
- Every sentence, tile and chart point cites the facts that state everything it says; nothing comes from your own knowledge.
- ${RECORD_GOVERNS}
- The card adds to the story and never repeats it: no sentence restates what <STORY>'s paragraphs, Why This Matters points or caveats already say.
  Bad, beside a story that says the port handled 4.1 million containers: "The port handled 4.1 million containers this year."
  Good: "That is the port's busiest year since 2008, when it handled 3.9 million."
- Each sentence is your own words in American English, plain, with no talk about the sources, the facts, the question or this task.
  Bad: "According to the provided facts, the question can be answered as follows."
  Good: "The commission can fine a member state but cannot force it to change a law."
- Write from a fact's statement and never copy it: a sentence that repeats 12 or more words in a row from a fact's statement or its source is dropped before anyone sees it. The record's brackets and labels never appear in a sentence.
- An expired fact is stated only as a past value with its date ("In 2019, 31% of households had a heat pump"), never as how things stand now. Tiles show only current facts.
- At most one em dash in the card. A heading has at most 8 words, a teaser at most 8 words: the teaser is the one line a phone shows under its paragraph or point.
- Nothing on the card is said twice. Every card shows its sources and the date of its newest fact below it, so a label names a period only when it differs from that date.
- The card names its place: the paragraph (P1, P2 …) or Why This Matters point (W1 …) of <STORY> it adds most to, or "section" when it adds to the story as a whole.
</REQUIREMENTS>`

// ---------------------------------------------------------------------------
// The card types' blocks (their definitions: `services/contextCardTypes.ts`)
// ---------------------------------------------------------------------------

export const EXPLAINER_QUESTION = `An explainer card says what one thing <STORY> names is, and why it matters here: a term, a body, an agreement, a law, a mechanism, a disease or a place a reader needs explained to follow the story.
- Ask about the one thing the story's point most rests on that <STORY> itself does not explain: the term, body, agreement, mechanism or condition a reader must understand for the point to land, and what about it the point needs (what it is, what it obliges, what a body can decide, how it works, what a condition does).
- Never the story's own development, and never a thing every adult reader knows.
  Bad, beside a story on a wetland listed under the Ramsar Convention: "What is a wetland?"
  Bad, beside the same story: "What are the convention's targets for 2030?" (a target around the listing, not the listing the point rests on)
  Good: "What does listing a wetland under the Ramsar Convention oblige a country to do?"`

export const EXPLAINER_DRAFT = `An explainer card: what the thing in <QUESTION> is, then what that means for this story.
- 1-3 sentences, no visual. The first says what it is, as a definition a reader could carry to the next story; the next what it means here.
- The heading names the thing explained ("What a Ramsar listing obliges").`

export const COMPARISON_QUESTION = `A comparison card sets the story's central figure or development against the baseline a reader needs to judge how big it is: the same measure in an earlier year or at its record, the total it is a part of, the target it is measured against, or the same measure for comparable places or groups.
- Ask for the baseline the story's key figure most needs: the key figure is the one the story's point rests on, most often in its title or first paragraph, never a figure it mentions on its way; its baseline is the one comparison that most changes how big or how unusual that figure looks.
- The question names the figure and the baseline it wants ("compared with the same month last year", "as a share of all", "against the 2030 target").
  Bad, beside a story on a city that recycled 41% of its waste: "Is 41% a lot?"
  Good: "How does the city's 41% recycling rate compare with its rate five years earlier?"
- No comparison card where the story gives no figure and no development that can be measured.`

export const COMPARISON_DRAFT = `A comparison card: the baseline in <QUESTION>, with its date or scope, and how the story's figure compares with it.
- 1-2 sentences that give the baseline as its fact states it and say how the story's figure stands against it, in the facts' own terms (higher, a third of, the first since); never a share or a difference the facts do not state.
- A chart only when two or more facts give the same measure in one unit for different years, places or groups: bars, or a line for 3 or more dates. Every point measures the same thing. Otherwise no visual.
- The heading says what is compared ("Recycling five years on").`
