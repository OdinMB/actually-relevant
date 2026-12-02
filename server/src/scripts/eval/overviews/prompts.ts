/**
 * The overview evals' own prompts and output schemas, never production's: drafting a gap key
 * (`gapDraft.ts`) and an answer key's responses (`keyDraft.ts`), the strong judge's three
 * questions on story context (`contextJudge.ts`):
 * which key needs the kept cards meet, whether a figure fact's structured fields are right, and
 * whether a note beside a paragraph or point adds to it; and its question on a later pass's Update
 * note (`update.ts`): whether it says what changed and why; and its question on a founded overview
 * (`link.ts`): whether its end event is the answer key's. Box support is judged with production's own
 * fact-check prompt, not here. Written under `.context/prompting.md`: role, goal, XML blocks,
 * declarative requirements, format guidance in the schemas' `.describe()`s. Every fetched text sits
 * in escaped XML behind research's untrusted-input line; our own story is marked as ours. Plain
 * strings only in the schemas (no length limits), as production's structured outputs use them.
 */
import { z } from 'zod'
import { AS_OF_RULE, CREDIT_RULE } from '../../../prompts/factRules.js'
import { FACT_RECORD, RECORD_GOVERNS, tag, UNTRUSTED } from '../../../prompts/research.js'
import { escapeXml } from '../../../prompts/shared.js'
import { SLOT_DEFINITIONS, type StoryText } from '../../../prompts/storyContext.js'
import { CONTEXT_SLOTS } from '../../../schemas/storyContext.js'
import type { ContextInput } from '../../../services/storyContextPipeline.js'
import { GAP_NEED_KINDS } from './gapKeySchema.js'

/** A story's input as the prompts show it: its title, day, paragraphs, Why This Matters points and caveats. */
export const storyTextOf = (input: Pick<ContextInput, 'title' | 'storyDay' | 'layout'>): StoryText => ({
  title: input.title,
  date: input.storyDay,
  paragraphs: input.layout.paragraphs,
  points: input.layout.points,
  caveats: input.layout.caveats,
})

const PUBLISHED_STORY = 'Our published story, written by us from its sources.'

const storyBlock = (story: StoryText, about: string = PUBLISHED_STORY) => `<STORY>
${about}
${tag('TITLE', story.title)}
${tag('DATE', story.date)}
${story.paragraphs.map(p => `<PARAGRAPH id="${escapeXml(p.id)}">${escapeXml(p.text)}</PARAGRAPH>`).join('\n')}
<WHY_THIS_MATTERS>
${story.points.map(p => `<POINT id="${escapeXml(p.id)}">${escapeXml(p.text)}</POINT>`).join('\n')}
</WHY_THIS_MATTERS>
<CAVEATS>
${story.caveats.map(c => tag('CAVEAT', c)).join('\n')}
</CAVEATS>
</STORY>`

// ---------------------------------------------------------------------------
// Drafting a gap key
// ---------------------------------------------------------------------------

export const gapDraftSchema = z.object({
  needs: z
    .array(
      z.object({
        id: z.string().describe('Short id, unique in the answer, lowercase with hyphens, e.g. "record-2015".'),
        slot: z.enum(CONTEXT_SLOTS).describe('The slot of <CHECKLIST> the need belongs to.'),
        need: z
          .string()
          .describe('What a reader needs, in one line, about this story\'s subject ("How this year\'s burned area compares with the 2015 record").'),
        kind: z
          .enum(GAP_NEED_KINDS)
          .describe('figure: a number with its unit and scope. fact: a statement without a figure. term: a term, body or mechanism explained.'),
        importance: z
          .enum(['must', 'nice'])
          .describe('must: a reader cannot size or place the story without it. nice: it helps, but the story stands without it.'),
        inStory: z.string().nullable().describe('When <STORY> already states it: its words, copied exactly. Null otherwise.'),
        accepts: z
          .string()
          .describe(
            'What context meets the need, concrete enough to decide yes or no: the figure, its unit and scope, or the fact, and that it names its source ("Any figure for the area burned in Indonesia in 2015, in hectares, credited to a named source").',
          ),
        example: z
          .object({ value: z.string().describe('A value or statement a source gives.'), source: z.string().describe('Who states it.') })
          .nullable()
          .describe('One answer a source gives, as a guide for the judge. Null when you know of none.'),
      }),
    )
    .describe('2 to 8 needs, the most important first.'),
  notNeeded: z
    .array(z.object({ slot: z.enum(CONTEXT_SLOTS), why: z.string().describe('One line: why a reader of this story does not need it.') }))
    .describe('Each slot of <CHECKLIST> with no need, once.'),
  notes: z.string().describe('Anything a judge must know about a need: a borderline call and why. Empty string otherwise.'),
})

export type GapDraftAnswer = z.infer<typeof gapDraftSchema>

export interface GapDraftInput {
  story: StoryText
  /** Research's facts as stated: id and statement. */
  facts: { id: string; statement: string }[]
}

export function buildGapDraftPrompt(input: GapDraftInput): string {
  const checklist = CONTEXT_SLOTS.map(slot => `<SLOT id="${slot}">${escapeXml(SLOT_DEFINITIONS[slot])}</SLOT>`).join('\n')
  const facts = input.facts.map(f => `<FACT id="${escapeXml(f.id)}">${escapeXml(f.statement)}</FACT>`).join('\n')
  return `<ROLE>
You are a senior news editor. You decide what context a reader needs beside a story to size it and place it, and you write it down as an answer key that the context a system writes is checked against.
</ROLE>

<GOAL>
For <STORY>, list what a careful editor would add beside it so a reader can size and place the story, slot by slot of <CHECKLIST>, each need with what context meets it; and name the slots this story does not need.
</GOAL>

${storyBlock(input.story)}

<CHECKLIST>
${checklist}
</CHECKLIST>

<FACTS>
The facts research found in the story's sources, as statements. ${UNTRUSTED}
${facts}
</FACTS>

<REQUIREMENTS>
- 2 to 8 needs, each about this story's subject. A generic need ("more background", "expert views") is not a need.
- Every slot of <CHECKLIST> is either a need, once or more, or in notNeeded, once; never both.
- "response" is always a must need: what is being done about the problem, solutions tried, or what has worked against it elsewhere. When <STORY> itself reports the response, inStory quotes our words. When you know of no source that reports one, accepts says so and example is null.
- inStory quotes <STORY> exactly where the story already states what the need asks; null otherwise.
- accepts decides yes or no from the context alone: it names the figure with its unit and scope, or the fact, and asks that it names its source. A need that any loosely related sentence would meet is too vague.
- Your own knowledge of the subject is welcome in the needs and examples: the key is the answer, not the step it checks. Never take a need from what a system might find; take it from what a reader needs.
</REQUIREMENTS>`
}

// ---------------------------------------------------------------------------
// Drafting an answer key's responses
// ---------------------------------------------------------------------------

export const keyDraftSchema = z.object({
  responses: z
    .array(
      z.object({
        story: z.string().describe('The id of a story in <STORIES> marked join="must", exactly as given, e.g. "S4".'),
        what: z.string().describe('What is being done about the development and by whom, in one line, e.g. "WHO ring vaccination of contacts in Bunia".'),
        quote: z
          .string()
          .describe(
            'The words of that story that report it under way, copied exactly from one of its fields: a phrase or a sentence, never joined across fields.',
          ),
      }),
    )
    .describe(
      'The responses under way that stories marked join="must" report, as <REQUIREMENTS> asks, in the order of <STORIES>. Empty when none reports one.',
    ),
})

export type KeyDraftAnswer = z.infer<typeof keyDraftSchema>

/** A story of a development key as the drafting prompt shows it: its id there, its join, its day and its published fields by name. */
export interface KeyDraftStory {
  id: string
  join: 'must' | 'optional'
  date: string
  fields: { name: string; text: string }[]
}

export interface KeyDraftInput {
  title: string
  charter: { in: string; out: string[] }
  notes: string
  stories: KeyDraftStory[]
  /** Responses a story may give. */
  perStory: number
}

export function buildKeyDraftPrompt(input: KeyDraftInput): string {
  const perStory = input.perStory === 1 ? 'at most 1 a story, the most substantial' : `at most ${input.perStory} a story, the most substantial first`
  const stories = input.stories.map(s =>
    [`<STORY id="${escapeXml(s.id)}" join="${s.join}" date="${escapeXml(s.date)}">`, ...s.fields.map(f => tag(f.name, f.text)), '</STORY>'].join('\n'),
  )
  return `<ROLE>
You are a senior news editor. You keep the answer keys our system for ongoing developments is checked against: for each development, what a perfect system would have done with our published stories.
</ROLE>

<GOAL>
For the development in <DEVELOPMENT>, read <STORIES>, our published stories on it in date order, and write down what each story marked join="must" reports as being done about the development.
</GOAL>

<DEVELOPMENT>
${tag('TITLE', input.title)}
${tag('IN', input.charter.in)}
<OUT>
${input.charter.out.map(o => tag('ITEM', o)).join('\n')}
</OUT>
<NOTES>
Written by the editors who drafted this key with every story in view.
${escapeXml(input.notes)}
</NOTES>
</DEVELOPMENT>

<STORIES>
Our published stories, written by us from their sources. Each field is one part of the published story: TITLE, SUMMARY, WHY_IT_MATTERS, CAVEATS and RESEARCHED_TEXT.
${stories.join('\n')}
</STORIES>

<REQUIREMENTS>
- A response is something being done about the development, under way on the story's date, by a named actor: aid delivered, a vaccination campaign, a ceasefire mission, a court case, a funding pledge, a ban in force, troops or teams deployed, a plan being carried out.
- Not a response: a call or appeal for action, a warning, a forecast, a plan or proposal not yet acted on, a meeting only scheduled, a study or report, or the development's own events (a case count, a strike, a vote).
- Responses come only from stories marked join="must", ${perStory}. A response that several stories report under way is listed for each of them, once a story.
- Each quote is copied exactly from one field of its story and shows the response under way; never joined across fields or shortened.
</REQUIREMENTS>`
}

// ---------------------------------------------------------------------------
// Judge: which needs the article and the kept cards meet
// ---------------------------------------------------------------------------

const coverage = (what: string) =>
  z
    .enum(['met', 'partial', 'unmet'])
    .describe(
      `How far ${what} covers the need: met when it states the main point, partial when it states another part of what ACCEPTS asks for but not the main point, unmet otherwise.`,
    )

export const needsJudgeSchema = z.object({
  needs: z
    .array(
      z.object({
        id: z.string().describe('The id of the need in <NEEDS>.'),
        mainPoint: z.string().describe("The need's main point in a few words: the one thing in its ACCEPTS a reader most needs, which its other parts serve."),
        article: coverage('<STORY> alone'),
        cards: coverage('the items in <CONTEXT> alone'),
        together: coverage('<STORY> and <CONTEXT> read as one'),
        factIds: z.array(z.string()).describe('When cards is met or partial: the ids of the facts the covering items cite. Empty otherwise.'),
        why: z.string().describe('One short sentence: the paragraph, point or item that covers it, and what is missing.'),
      }),
    )
    .describe('One entry for every need in <NEEDS>, in its order.'),
})

export type NeedsJudgeAnswer = z.infer<typeof needsJudgeSchema>

/** Which article the cards sit beside: version 1 of the pass's own article when it kept one, else the published story. */
export type JudgedArticle = 'version' | 'published'

const ARTICLE_ABOUT: Record<JudgedArticle, string> = {
  version: 'The article the cards sit beside: our story as its research pass rewrote it, written by us from its sources.',
  published: `The article the cards sit beside. ${PUBLISHED_STORY}`,
}

export interface NeedsJudgeInput {
  story: StoryText
  article: JudgedArticle
  needs: { id: string; slot: string; kind: string; need: string; accepts: string }[]
  /** Each kept item as production's box check reads it: label, slot, text, cited fact ids. */
  items: { label: string; slot: string; text: string; factIds: string[] }[]
  facts: { id: string; text: string; outlet: string; date: string | null }[]
}

export function buildNeedsJudgePrompt(input: NeedsJudgeInput): string {
  const needs = input.needs
    .map(
      n =>
        `<NEED id="${escapeXml(n.id)}" slot="${escapeXml(n.slot)}" kind="${escapeXml(n.kind)}">\n${tag('WHAT', n.need)}\n${tag('ACCEPTS', n.accepts)}\n</NEED>`,
    )
    .join('\n')
  const items = input.items
    .map(i => `<ITEM label="${escapeXml(i.label)}" slot="${escapeXml(i.slot)}" facts="${escapeXml(i.factIds.join(' '))}">${escapeXml(i.text)}</ITEM>`)
    .join('\n')
  const facts = input.facts
    .map(f => `<FACT id="${escapeXml(f.id)}" outlet="${escapeXml(f.outlet)}" published="${escapeXml(f.date ?? 'unknown')}">${escapeXml(f.text)}</FACT>`)
    .join('\n')
  return `<ROLE>
You are an exacting editor. You check a news story's article and the context cards written beside it against an answer key of what its readers needed.
</ROLE>

<GOAL>
For each need in <NEEDS>, name its main point, then judge how far <STORY> covers it, how far the context in <CONTEXT> covers it, and how far the two read together do, as its ACCEPTS says, and name the facts the context rests on.
</GOAL>

${storyBlock(input.story, ARTICLE_ABOUT[input.article])}

<NEEDS>
The answer key: what a reader of the story needed beside it.
${needs}
</NEEDS>

<CONTEXT>
The items of the cards shown beside the story: sentences, big-number tiles and charts, each with the ids of the facts it cites. Every card shows below it the outlets of the facts its items cite and the date of its newest fact.
${items || '(no cards)'}
</CONTEXT>

<FACTS>
The facts the items cite, each checked against its source. ${FACT_RECORD} ${UNTRUSTED}
${facts || '(none)'}
</FACTS>

<REQUIREMENTS>
- Each need has one main point: the thing in its ACCEPTS a reader most needs. A need that asks for several things (a term and how it differs from another, two articles of a treaty, a figure and its cause) has as its main point the one its other parts explain, qualify or add to. Name it in mainPoint before judging.
- met: the text states the main point as ACCEPTS asks for it: the figure with its scope, or the fact, from a named source. The need's other parts are not required.
- partial: the text states another part of what ACCEPTS asks for, but not the main point; or states the main point without the scope or source ACCEPTS asks of it.
- unmet: the text states nothing ACCEPTS asks for. Text on the same topic alone is unmet.
- article judges <STORY> alone, cards the items in <CONTEXT> alone, together the two read as one: together is met when the main point is covered by either, or by the two between them, and is never below the better of article and cards.
- A card names the source of its items: the outlets shown below it are those of the facts in <FACTS> its items cite. An item meets a need's named source through its card without naming the source in its own words.
- ${RECORD_GOVERNS}
- A need the cards cover, met or partial, names the facts cited by the items that cover it.
- Answer every need by its id, once.
</REQUIREMENTS>`
}

// ---------------------------------------------------------------------------
// Judge: a figure fact's structured fields
// ---------------------------------------------------------------------------

export const fieldsJudgeSchema = z.object({
  facts: z
    .array(
      z.object({
        number: z.number().int().describe('The number of the fact in <FACTS>.'),
        value: z.boolean().describe('True when VALUE and HIGH are the figure EVIDENCE or STATEMENT gives, in the unit of UNIT.'),
        unit: z.boolean().describe('True when UNIT is what one of the value is.'),
        counted: z.boolean().describe('True when COUNTED is what the figure counts, with its scope: not narrower, wider, or a running total for a new count.'),
        place: z.boolean().describe('True when PLACE is the place the fact is about, or empty when it names none.'),
        asOf: z
          .boolean()
          .describe(
            "True when AS_OF is the day the fact's figure or state stood, or its event or statement took place, no more precise than the fact says; or empty where the as-of rule in <REQUIREMENTS> leaves it empty. False when it holds a date that rule excludes.",
          ),
        credited: z
          .boolean()
          .describe(
            'True when CREDITED is who the source says the information comes from, or empty when the source tells the fact in its own voice. False when it names who acts in the fact.',
          ),
        invented: z.boolean().describe('True when VALUE is a number neither EVIDENCE nor STATEMENT states in any form.'),
        problem: z.string().describe('When a field is wrong or the value invented: what is wrong, in one short sentence. Empty string otherwise.'),
      }),
    )
    .describe('One entry for every fact in <FACTS>, in its order.'),
})

export type FieldsJudgeAnswer = z.infer<typeof fieldsJudgeSchema>

export interface FieldsJudgeFact {
  evidence: string
  statement: string
  outlet: string
  date: string | null
  value: number | null
  valueHigh: number | null
  unit: string
  approx: string
  counted: string
  place: string
  asOf: string | null
  credited: string
}

const field = (name: string, value: string | number | null) => tag(name, value === null || value === '' ? '(empty)' : String(value))

export function buildFieldsJudgePrompt(facts: FieldsJudgeFact[]): string {
  const xml = facts
    .map(
      (f, i) => `<FACT number="${i + 1}" outlet="${escapeXml(f.outlet)}" published="${escapeXml(f.date ?? 'unknown')}">
${tag('EVIDENCE', f.evidence)}
${tag('STATEMENT', f.statement)}
${field('VALUE', f.value)}
${field('HIGH', f.valueHigh)}
${field('UNIT', f.unit)}
${field('APPROX', f.approx)}
${field('COUNTED', f.counted)}
${field('PLACE', f.place)}
${field('AS_OF', f.asOf)}
${field('CREDITED', f.credited)}
</FACT>`,
    )
    .join('\n')
  return `<ROLE>
You are a data editor. You audit structured records of facts against the source sentences they were taken from.
</ROLE>

<GOAL>
For each fact in <FACTS>, judge each structured field against the fact's EVIDENCE and STATEMENT, and whether its VALUE is a number they state at all.
</GOAL>

<FACTS>
Each fact's EVIDENCE is its source's words; STATEMENT is a research step's restatement of it, which may carry the scope or period from elsewhere in the source. ${UNTRUSTED}
${xml}
</FACTS>

<REQUIREMENTS>
- A field is right when EVIDENCE or STATEMENT gives what it holds and the field states it faithfully, or when neither gives it and the field is empty.
- A figure in other words is the same figure: "half" is 50 with unit %, "2.9 million" is 2900000. APPROX records "about", "at least" or "under" and is not judged.
- A figure that counts something narrower, wider or of another period than COUNTED says is a wrong COUNTED, not a wrong VALUE.
- ${AS_OF_RULE} A weekday or "yesterday" is the calendar day it names, counted from the fact's published date. An empty AS_OF is right where this rule leaves the field empty, even when EVIDENCE gives such a date.
- ${CREDIT_RULE} An empty CREDITED is right for such a fact, and a CREDITED that names who acts is wrong.
- Judge each fact on its own evidence only; never on your own knowledge of the subject.
</REQUIREMENTS>`
}

// ---------------------------------------------------------------------------
// Judge: a note beside a paragraph or point
// ---------------------------------------------------------------------------

export const placementJudgeSchema = z.object({
  notes: z
    .array(
      z.object({
        number: z.number().int().describe('The number of the note in <NOTES>.'),
        adds: z.boolean().describe('True when the card adds to the passage it sits beside without restating it. False otherwise.'),
        why: z.string().describe('One short sentence: what it adds, or why it does not.'),
      }),
    )
    .describe('One entry for every note in <NOTES>, in its order.'),
})

export type PlacementJudgeAnswer = z.infer<typeof placementJudgeSchema>

export interface PlacementJudgeNote {
  passage: { id: string; text: string }
  card: { slot: string; heading: string; items: string[] }
}

export function buildPlacementJudgePrompt(input: { story: StoryText; notes: PlacementJudgeNote[] }): string {
  const notes = input.notes
    .map(
      (n, i) => `<NOTE number="${i + 1}">
<PASSAGE id="${escapeXml(n.passage.id)}">${escapeXml(n.passage.text)}</PASSAGE>
<CARD slot="${escapeXml(n.card.slot)}">
${tag('HEADING', n.card.heading)}
${n.card.items.map(t => tag('ITEM', t)).join('\n')}
</CARD>
</NOTE>`,
    )
    .join('\n')
  return `<ROLE>
You are a story editor. You decide whether a context card set beside one passage of a story earns its place there.
</ROLE>

<GOAL>
For each note in <NOTES>, judge whether its card adds to the passage it sits beside without restating it.
</GOAL>

${storyBlock(input.story)}

<NOTES>
Each note is a passage of <STORY> (a paragraph or a Why This Matters point) and the card shown beside it.
${notes}
</NOTES>

<REQUIREMENTS>
- A card adds to its passage when it gives a reader of that passage something the passage does not say and that helps them understand it: a comparison for its figure, a cause, who it reaches, what is being done, what comes next, a term it uses.
- A card that restates its passage does not add to it, nor does one that bears on another part of the story rather than this passage.
- Judge the card's place beside its passage only, not whether its facts are true.
</REQUIREMENTS>`
}

// ---------------------------------------------------------------------------
// Judge: an Update note (the `update` step)
// ---------------------------------------------------------------------------

export const noteJudgeSchema = z.object({
  accurate: z.boolean().describe('True when everything the note says matches <CHANGES> and <FACTS>. False when it states anything they do not.'),
  complete: z
    .boolean()
    .describe('True when the note says what changed in the story and why: the newer reporting behind the change. False when either is missing.'),
  problem: z.string().describe('One short sentence: what the note gets wrong or leaves out. Empty string when it is accurate and complete.'),
})

export type NoteJudgeAnswer = z.infer<typeof noteJudgeSchema>

export interface NoteJudgeInput {
  /** The story's day, `YYYY-MM-DD`. */
  storyDay: string
  /** Each section the update changed: its text before, and after (null when it was removed). */
  changes: { section: string; before: string; after: string | null }[]
  /**
   * The newer facts the changes rest on, those that contradicted a fact the story relied on, and the
   * facts they showed wrong; each with its source's words (`sentence`) as the note was shown them,
   * and whether the note cites it.
   */
  facts: { id: string; statement: string; sentence: string; outlet: string; date: string | null; contradicted: boolean; cited: boolean }[]
  note: string
}

export function buildNoteJudgePrompt(input: NoteJudgeInput): string {
  const changes = input.changes
    .map(
      c => `<CHANGE section="${escapeXml(c.section)}">
${tag('BEFORE', c.before)}
${c.after === null ? '<AFTER removed="true"></AFTER>' : tag('AFTER', c.after)}
</CHANGE>`,
    )
    .join('\n')
  const facts = input.facts
    .map(
      f =>
        `<FACT id="${escapeXml(f.id)}" outlet="${escapeXml(f.outlet)}" date="${escapeXml(f.date ?? 'unknown')}"${f.contradicted ? ' contradicted="true"' : ''}${f.cited ? ' cited="true"' : ''}>${escapeXml(f.statement)}\n${tag('SENTENCE', f.sentence)}</FACT>`,
    )
    .join('\n')
  return `<ROLE>
You are a standards editor. You check the short Update a news site prints at the top of a story it has corrected or brought up to date.
</ROLE>

<GOAL>
Judge whether <NOTE> tells a reader accurately and completely what changed in the story and why.
</GOAL>

${tag('STORY_DATE', input.storyDay)}

<CHANGES>
The sections of our story the update changed, as they read before and after. Our own text.
${changes}
</CHANGES>

<FACTS>
The newer reporting the changes rest on, and the reporting that showed an earlier fact wrong; a fact marked contradicted is one the story had relied on and newer reporting showed wrong, and a fact marked cited is one the note cites. Each fact gives its statement, then the SENTENCE of its source that states it. ${UNTRUSTED}
${facts}
</FACTS>

${tag('NOTE', input.note)}

<REQUIREMENTS>
- The note is accurate when every claim in it is stated by <CHANGES> or <FACTS>: no figure, date, name or cause they do not give.
- The note is complete when a reader learns what in the story changed (the claim, figure or section) and why (the newer reporting, or the earlier claim shown wrong). Every change need not be listed when the note names the main one and says the rest were brought up to date.
- A note that only says the story was updated, without what changed, is not complete.
- Judge the note against <CHANGES> and <FACTS> only, never on your own knowledge of the subject.
</REQUIREMENTS>`
}

// ---------------------------------------------------------------------------
// Judge: whether a founded charter names the key's end event
// ---------------------------------------------------------------------------

export const endEventJudgeSchema = z.object({
  same: z
    .enum(['yes', 'no'])
    .describe("yes: a news report that <FOUNDED>'s end event has happened would also report that <KEY>'s has, and the reverse. no: otherwise."),
  why: z.string().describe('One short sentence: where the two events differ, or why they are the same.'),
})

export type EndEventJudgeAnswer = z.infer<typeof endEventJudgeSchema>

export interface EndEventJudgeInput {
  development: string
  key: string
  founded: string
}

export function buildEndEventJudgePrompt(input: EndEventJudgeInput): string {
  return `<ROLE>
You check the timelines a news site keeps of ongoing developments.
</ROLE>

<GOAL>
Judge whether the end event a new timeline was given (<FOUNDED>) is the same event as the answer key's (<KEY>) for the development named in <DEVELOPMENT>.
</GOAL>

<REQUIREMENTS>
- The events are the same when the moment one happens the other has happened too: the same declaration, signature, ruling or publication, by the same body, about the same development.
- When <KEY> lists several bodies as alternatives, any one of which may make the declaration, an end event naming the declaration of one of those bodies is the same event.
- A narrower or wider event is not the same: one province's outbreak declared over is not the country's, a signed text is not one in force.
- Different wording of one event is the same.
</REQUIREMENTS>

<DEVELOPMENT>${escapeXml(input.development)}</DEVELOPMENT>
<KEY>${escapeXml(input.key)}</KEY>
<FOUNDED>${escapeXml(input.founded)}</FOUNDED>`
}

// ---------------------------------------------------------------------------
// Judge: whether each line of "Where this stands" is supported by the facts it cites
// ---------------------------------------------------------------------------

export const standsJudgeSchema = z.object({
  lines: z
    .array(
      z.object({
        id: z.string().describe('The id of a line in <LINES>, exactly as given, e.g. "L2".'),
        supported: z
          .enum(['yes', 'no'])
          .describe(
            'yes: every claim of the line (each number, date, place, party, cause and trend) is stated by the facts it cites. no: any claim is not, or a past value is stated as the present.',
          ),
        why: z.string().describe('One short sentence: the claim its facts do not state, or empty when supported.'),
      }),
    )
    .describe('One per line in <LINES>, in their order.'),
})

export type StandsJudgeAnswer = z.infer<typeof standsJudgeSchema>

export interface StandsJudgeInput {
  development: string
  today: string
  lines: { id: string; text: string; facts: { text: string; date: string | null; current: boolean }[] }[]
}

export function buildStandsJudgePrompt(input: StandsJudgeInput): string {
  return `<ROLE>
You check the summaries a news site writes at the top of its pages on ongoing developments.
</ROLE>

<GOAL>
Judge whether each line in <LINES>, written on ${escapeXml(input.today)} about ${escapeXml(input.development)}, is supported by the facts it cites.
</GOAL>

<REQUIREMENTS>
- A line is supported when its cited facts state everything it says: no number, date, place, party, cause or trend they do not give.
- A fact marked current="no" is past: a line may state it only as a past value with its date. A line that states it as how things are now is not supported.
- Plain rewording of a fact is supported; so is a line joining two facts that each state their part.
- ${RECORD_GOVERNS}
- Judge only against the facts given, never on your own knowledge of the subject.
</REQUIREMENTS>

<LINES>
Each line with the facts it cites. ${FACT_RECORD}
${input.lines
  .map(l =>
    [
      `<LINE id="${l.id}">`,
      `<TEXT>${escapeXml(l.text)}</TEXT>`,
      ...l.facts.map(f => `<FACT date="${escapeXml(f.date ?? 'unknown')}" current="${f.current ? 'yes' : 'no'}">${escapeXml(f.text)}</FACT>`),
      '</LINE>',
    ].join('\n'),
  )
  .join('\n')}
</LINES>`
}
