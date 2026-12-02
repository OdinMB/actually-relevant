/**
 * The story context prompts (`services/storyContextPipeline.ts`; `.context/story-context.md`):
 * structure research's facts, the extraction of a search result, the figure check and the record
 * check. The cards' question and draft are `prompts/contextCards.ts`'s; the fact and box checks use
 * research's `buildFactCheckPrompt` unchanged. First drafts under `.context/prompting.md`: role,
 * goal, XML constraint blocks, declarative, format guidance in the schemas
 * (`schemas/storyContext.ts`). Every fetched or stored text sits in escaped XML behind research's
 * untrusted-input line; our own story's text is marked as ours.
 */
import { promptParts, promptText, type PromptParts } from '../lib/promptCache.js'
import type { ContextSlot } from '../schemas/storyContext.js'
import { AS_OF_RULE, CREDIT_RULE, FIELDS_FROM_FACT, FIGURE_SCOPE_RULE, publishedWithWeekday, STATEMENT_LIMITS } from './factRules.js'
import { escapeXml } from './shared.js'
import { tag, UNTRUSTED } from './research.js'

/** What each slot asks for: the eval's needs judge reads them (the gap list read them until 2026-11-29). */
export const SLOT_DEFINITIONS: Record<ContextSlot, string> = {
  compared: 'Compared with what: how big the development is against a record, a trend, a total, a target or another place.',
  why_now: 'Why now: what caused it, or what made it happen at this time.',
  build_up: 'The long build-up: the history that led here, over years rather than days.',
  who_affected: 'Who it reaches: who is affected, where, and how many.',
  response:
    'What is being done: responses under way, solutions tried, or what has worked against the same problem elsewhere. Always needed: every story looks for it.',
  next: 'What comes next: the decisions, dates and steps ahead that are already set.',
  key_term: 'Key term: a term, body or mechanism a reader needs explained to follow the story.',
}

export interface StoryText {
  title: string
  /** `YYYY-MM-DD`: the day the story was published. */
  date: string
  paragraphs: { id: string; text: string }[]
  points: { id: string; text: string }[]
  caveats: string[]
}

/** Our story as a prompt shows it, its paragraphs and points by id, marked as ours and not a source of facts. */
export const storyBlock = (story: StoryText) => `<STORY>
Our published story, written by us from its sources: not a source of facts.
${tag('TITLE', story.title)}
${tag('DATE', story.date)}
${story.paragraphs.map(p => `<PARAGRAPH id="${p.id}">${escapeXml(p.text)}</PARAGRAPH>`).join('\n')}
<WHY_THIS_MATTERS>
${story.points.map(p => `<POINT id="${p.id}">${escapeXml(p.text)}</POINT>`).join('\n')}
</WHY_THIS_MATTERS>
<CAVEATS>
${story.caveats.map(c => tag('CAVEAT', c)).join('\n')}
</CAVEATS>
</STORY>`

// ---------------------------------------------------------------------------
// Step 2: structure research's facts
// ---------------------------------------------------------------------------

export interface StructureFact {
  id: string
  statement: string
  supportingSentence: string
  measures: string
  source: { outlet: string; date: string | null; kind: string }
}

/**
 * Cache: on. The rules come to about 1,450 tokens with the output schema (estimated from its length
 * since the fact rules of 2026-11-25, not counted; about 1,050 before, just over the 1,024-token
 * minimum), and the structure call runs for each story of a daily-edition pass within the cache's 30
 * minutes. The facts follow the breakpoint.
 */
export function buildStructurePromptParts(input: { facts: StructureFact[] }): PromptParts {
  const facts = input.facts
    .map(
      f => `<FACT id="${escapeXml(f.id)}" outlet="${escapeXml(f.source.outlet)}" published="${escapeXml(publishedWithWeekday(f.source.date))}" kind="${escapeXml(f.source.kind)}">
${tag('STATEMENT', f.statement)}
${tag('SUPPORT', f.supportingSentence)}${f.measures ? `\n${tag('MEASURES', f.measures)}` : ''}
</FACT>`,
    )
    .join('\n')
  return promptParts(
    STRUCTURE_RULES,
    `<FACTS>
Facts a research step took from news sources. A fact's SUPPORT is the sentence of its source that states it; STATEMENT is the research step's restatement; MEASURES, where given, what its figure counts. ${UNTRUSTED}
${facts}
</FACTS>`,
  )
}

export function buildStructurePrompt(input: { facts: StructureFact[] }): string {
  return promptText(buildStructurePromptParts(input))
}

const STRUCTURE_RULES = `<ROLE>
You are a data editor for a news desk. You turn facts already taken from sources into structured records, exactly as their sources state them.
</ROLE>

<GOAL>
For every fact in <FACTS>, return its structured fields: its figure and unit, what the figure counts, the place, the date the fact describes, who it is credited to, and how long it stays true.
</GOAL>

<REQUIREMENTS>
- Every field comes from the fact's SUPPORT and STATEMENT alone. Never add knowledge of your own: a field the fact does not give is empty, null or the schema's default.
- ${FIGURE_SCOPE_RULE}
- ${AS_OF_RULE}
- ${CREDIT_RULE}
- Answer each fact by its id, once, and only the ids in <FACTS>.
</REQUIREMENTS>`

// ---------------------------------------------------------------------------
// Step 6: extraction from a search result
// ---------------------------------------------------------------------------

export interface ContextExtractionInput {
  story: { title: string; summary: string }
  wanted: { slot: ContextSlot; wanted: string }[]
  source: { outlet: string; url: string; date: string | null; title: string; text: string }
}

/**
 * Cache: on. The rules come to over 1,024 tokens with the output schema, and a run extracts each
 * of its search results, several calls within the cache's 30 minutes. The story, what it wants and
 * the source follow the breakpoint.
 */
export function buildContextExtractionPromptParts(input: ContextExtractionInput): PromptParts {
  const s = input.source
  const wanted = input.wanted.map(w => `<ITEM slot="${w.slot}">${escapeXml(w.wanted)}</ITEM>`).join('\n')
  return promptParts(
    CONTEXT_EXTRACTION_RULES,
    `<STORY>
The story the context is for, as we published it.
${tag('TITLE', input.story.title)}
${tag('SUMMARY', input.story.summary)}
</STORY>

<WANTED>
What the story's context is missing, each item with its slot.
${wanted}
</WANTED>

<SOURCE>
${UNTRUSTED}
${tag('OUTLET', s.outlet)}
${tag('URL', s.url)}
${tag('DATE', publishedWithWeekday(s.date))}
${tag('TITLE', s.title)}
${tag('TEXT', s.text)}
</SOURCE>`,
  )
}

export function buildContextExtractionPrompt(input: ContextExtractionInput): string {
  return promptText(buildContextExtractionPromptParts(input))
}

const CONTEXT_EXTRACTION_RULES = `<ROLE>
You are a fact extractor for a news desk. You record what one source states, exactly and with its scope, so that context beside a story can cite it.
</ROLE>

<GOAL>
Judge whether <SOURCE> is usable, classify it, and extract the facts it states that answer an item of <WANTED>, each with its structured fields.
</GOAL>

<REQUIREMENTS>
- Record only what <SOURCE> states. Never add knowledge of your own, and never join a figure to a context the source does not give it.
- Extract only facts that answer an item of <WANTED>; leave out the rest of the page.
- A fact with a figure records exactly what the figure measures: its unit, its scope (what is counted, and where) and its period.
- A claim the source attributes to someone stays attributed to them.
- A fact's statement restates the fact in plain English in your own order and phrasing, never a translation of the supporting sentence; names, figures and scope stay exact.
${STATEMENT_LIMITS}
- The supporting sentence is copied character for character from <TEXT>, so that code can find it there.
- ${FIELDS_FROM_FACT}
- ${AS_OF_RULE}
</REQUIREMENTS>`

// ---------------------------------------------------------------------------
// Before step 8: the figure check
// ---------------------------------------------------------------------------

/** One recorded number as the figure check is shown it (`services/storyContextFigures.ts`). */
export interface FigureItem {
  /** The fact's ref, `S2F3`. */
  id: string
  /** The figure as the checks spell it (`spelledFigure`): "about 2.88 million hectares". */
  number: string
  /** What the figure is said to count; its unit where the fact names nothing else. */
  counts: string
  /** The source's own words: the supporting sentence, or for a search fact the passage around it. */
  source: string
}

/**
 * Whether each recorded number is given by its source (ADR-0080): the model answers the fact, one
 * of `FIGURE_ANSWERS` per figure, and code applies the rule (`judgeFigures`: only `given` keeps the
 * figure). The fact's statement is not shown: the question is what the source says.
 *
 * Cache: off. The rules and the output schema stay under the 1,024-token minimum, so this is a plain
 * string with no breakpoint. House order: the role, the goal, both answers' definitions and the
 * requirements first; the figures last.
 */
export function buildFigureCheckPrompt(figures: FigureItem[]): string {
  const items = figures
    .map(f => `<FIGURE id="${escapeXml(f.id)}">\n${tag('NUMBER', f.number)}\n${tag('COUNTS', f.counts)}\n${tag('SOURCE', f.source)}\n</FIGURE>`)
    .join('\n')
  return `${FIGURE_CHECK_RULES}

<FIGURES>
Numbers a research step recorded from news sources, each with what it is said to count and the words of its source. ${UNTRUSTED}
${items}
</FIGURES>`
}

const FIGURE_CHECK_RULES = `<ROLE>
You are a figure checker for a news desk. You compare one recorded number at a time with the words of the source it was taken from.
</ROLE>

<GOAL>
For each figure in <FIGURES>, say whether its SOURCE gives that number for the thing COUNTS names.
</GOAL>

<GIVEN>
A figure is given when SOURCE itself states the number for that thing, in any form and any language:
- digits or words: "twelve" or "a dozen" for 12
- an abbreviation or another scale: "2.88m", "2,88 Mio." or "2,880,000" for 2.88 million; "22,000 MW" for 22 GW
- a fraction, a share or a simple equivalent: "half" for 50%, "two-thirds" for about 67%, "one in five" for 20%, "doubled" for a rise of 100%
- a rounded form: "2,880,000" for about 2.9 million, "nearly 3 million" for about 3 million, "more than 1,600" for at least 1,600
- a range: "between 5,000 and 5,400" for 5,000 to 5,400
</GIVEN>

<NOT_GIVEN>
- computed: SOURCE does not state the number, and it can only be reached by counting or calculating: the items of a list counted ("Kenya, Uganda and Rwanda" as 3 countries), two numbers added, subtracted or divided, the named few of a larger group taken as the group ("11 countries, including five named" as 5 countries).
- other-thing: SOURCE states the number, but for something other than COUNTS names: another measure, group, place or period (deaths for cases, a proposed share for a share in force, the national total for one province, this week's count for the total since the start, the three weeks a report covers for how long the fighting has lasted), or a year or a date taken as an amount ("by 2027" as 2,027 years).
- not-stated: SOURCE states no number for this thing ("a series of actions" as 1 series, "several villages" as any number, "thousands of homes" as 2,000 to 9,999, "the second phase" as 2 phases), or states a different one.
</NOT_GIVEN>

<REQUIREMENTS>
- Judge from SOURCE alone. What you know from elsewhere does not count, and neither does what the number plausibly is.
- The amount and the thing counted decide. A missing or different "about", "at least" or "under" changes nothing here, and neither does a unit that states the same amount.
- A range is given only when SOURCE gives both of its ends.
- Where COUNTS only repeats the unit, the unit names the thing.
- Answer each figure by its id, once, and only the ids in <FIGURES>.
</REQUIREMENTS>`

// ---------------------------------------------------------------------------
// Before step 8: the record check
// ---------------------------------------------------------------------------

/** A fact's credit and place as the record check is shown them (`services/storyContextRecordCheck.ts`); an empty field is not shown. */
export interface RecordItem {
  /** The fact's ref, `S2F3`. */
  id: string
  /** Who the fact is credited to, or empty. */
  credited: string
  /** The place the fact is about, or empty. */
  place: string
  /** The fact's statement, the research step's restatement of its source, which the fact check judges against the source. */
  statement: string
  /** The source's own words: the supporting sentence, or for a search fact the passage around it. */
  source: string
}

/**
 * Whether each fact's credit and place are stated by its words (2026-11-29; the figure check's
 * structure): the model answers the fact, one of `CREDIT_ANSWERS` and `PLACE_ANSWERS` per field,
 * and code applies the rule (`judgeRecords`: only `stated` keeps a field, and the fact stays). The
 * fact's words are its statement and its source's, as the fields rule reads them (`FIELDS_FROM_FACT`):
 * until the second change of 2026-11-29 the check read the source alone and blanked a credit or a
 * place the statement gives (Tedros, Indonesia), while the fact check judges the statement itself.
 *
 * Cache: off. The rules and the output schema stay under the 1,024-token minimum, so this is a plain
 * string with no breakpoint. House order: the role, the goal, both fields' answers and the
 * requirements first; the facts last.
 */
export function buildRecordCheckPrompt(items: RecordItem[]): string {
  const facts = items
    .map(i =>
      [
        `<FACT id="${escapeXml(i.id)}">`,
        ...(i.credited ? [tag('CREDITED', i.credited)] : []),
        ...(i.place ? [tag('PLACE', i.place)] : []),
        tag('STATEMENT', i.statement),
        tag('SOURCE', i.source),
        '</FACT>',
      ].join('\n'),
    )
    .join('\n')
  return `${RECORD_CHECK_RULES}

<FACTS>
Facts a research step recorded from news sources, each with who it credits, the place it is about, or both, its statement (the research step's restatement of its source) and the words of its source. ${UNTRUSTED}
${facts}
</FACTS>`
}

const RECORD_CHECK_RULES = `<ROLE>
You are a record checker for a news desk. You compare the credit and the place recorded for a fact with the fact's own words: its statement and the words of the source it was taken from.
</ROLE>

<GOAL>
For each fact in <FACTS>, say whether its STATEMENT and SOURCE state its CREDITED and its PLACE as recorded.
</GOAL>

<CREDIT>
CREDITED is meant to name who the information comes from: who reported, said, counted or estimated it.
- stated: STATEMENT or SOURCE says the information comes from this person or body, by this name, by the same name shortened or spelled out ("the NWS" for "the National Weather Service"), or in a translation of it.
- actor: STATEMENT and SOURCE name them only as acting in the fact, owning or adopting what it describes, never as where the information comes from: "the regulator fined the airline" names the regulator as an actor.
- own-voice: STATEMENT and SOURCE state the fact in the source's own voice, crediting no one, and CREDITED names the outlet, its writer or its publisher.
- not-stated: neither STATEMENT nor SOURCE credits this person or body with this information; they credit another; or CREDITED names it with more than they give: a country, an office or a title neither gives ("Chile's mining ministry" for "the ministry").
</CREDIT>

<PLACE>
PLACE is meant to name the country, region or city the fact is about.
- stated: STATEMENT or SOURCE names this place for the fact, in these words or in a translation, no wider and no narrower.
- other-place: they name another place for the fact: a wider or a narrower one ("Norway" for "southern Norway"), one of several they name ("Bavaria" for "Bavaria, Saxony and Thuringia"), or a different one.
- not-a-place: PLACE holds no country, region or city: a company, an organization, a platform, a building or a group of people.
- not-stated: neither STATEMENT nor SOURCE names a place for the fact.
</PLACE>

<REQUIREMENTS>
- Judge from STATEMENT and SOURCE alone. What you know from elsewhere does not count, and neither does who plausibly said it or where it plausibly happened. Whether STATEMENT is true to SOURCE is a later check's question, not yours.
- A fact without CREDITED is answered none for it; a fact without PLACE, none for it.
- Answer each fact by its id, once, and only the ids in <FACTS>.
</REQUIREMENTS>`
