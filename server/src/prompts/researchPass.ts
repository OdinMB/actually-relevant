/**
 * A research pass's three later-pass prompts (`services/researchPassLater.ts`;
 * `.context/research-passes.md`, "The later pass"): the judge, which asks of each section of the
 * current article whether what the pass found makes it wrong or substantially different; the
 * rewrite of the flagged sections, research's repair prompt in an update's framing, with research's
 * own-words, citation, latest-state and writing blocks; and the choice of the Update note's lines,
 * which code writes from the facts' records. Written under
 * `.context/prompting.md`: role, goal, XML constraint blocks, declarative, exact counts, format
 * guidance in the schemas (`schemas/researchPass.ts`), every fetched or stored text escaped behind
 * the untrusted-input line. Each prompt's version is a hash of it on a fixed input and of its schema.
 */
import { promptParts, promptText, type PromptParts } from '../lib/promptCache.js'
import { repairSchema } from '../schemas/research.js'
import { judgeSchema, noteSchema } from '../schemas/researchPass.js'
import { withOutputLanguage } from './outputLanguage.js'
import { promptVersionOf } from './promptVersion.js'
import { CITATIONS, FACTS_INTRO, factsBlock, LATEST_STATE, OWN_WORDS, repairItem, tag, UNTRUSTED, WRITING_GUIDELINES, type RepairInput } from './research.js'
import { escapeXml } from './shared.js'

/** A fact as the judge and the note read it: its statement and evidence, its source and that source's day, and the moment its value stood. */
export interface PassFactBrief {
  id: string
  statement: string
  measures: string
  supportingSentence: string
  outlet: string
  /** `YYYY-MM-DD`, or null when unknown. */
  date: string | null
  /** The structured as-of (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`), or null when the fact gives none. */
  asOf: string | null
}

const fact = (f: PassFactBrief, extra = '') =>
  `<FACT id="${f.id}" outlet="${escapeXml(f.outlet)}" date="${f.date ?? 'unknown'}" as_of="${f.asOf ?? 'unknown'}"${extra}>${escapeXml(f.statement)}${f.measures ? `\n${tag('MEASURES', f.measures)}` : ''}\n${tag('SENTENCE', f.supportingSentence)}</FACT>`

// ---------------------------------------------------------------------------
// The judge
// ---------------------------------------------------------------------------

export interface JudgeInput {
  /** `YYYY-MM-DD`: the day the story was published, or written when not yet published. */
  storyDay: string
  /** The story's sections as readers see them, each with the facts it cites (null for the title, summary and blurb). */
  sections: { label: string; text: string; factIds: string[] | null }[]
  /** The facts the sections cite. */
  cited: PassFactBrief[]
  /** The facts this pass found, each supported by its check. */
  fresh: PassFactBrief[]
}

const section = (s: JudgeInput['sections'][number]) =>
  [`<SECTION label="${escapeXml(s.label)}">`, tag('TEXT', s.text), ...(s.factIds ? [tag('CITES', s.factIds.join(', ') || 'none')] : []), '</SECTION>'].join(
    '\n',
  )

/**
 * Cache: on. The rules come to about 1,300 tokens with the output schema (the turning points of
 * 2026-12-01 included), over the 1,024-token minimum, and the judge runs for each story of a daily-edition later pass within the cache's 30
 * minutes. The story, its facts, the
 * new facts and the story's day follow the breakpoint.
 */
export function buildJudgePromptParts(input: JudgeInput): PromptParts {
  return promptParts(
    JUDGE_RULES,
    `<STORY>
The story as readers see it, published on the day <REQUEST> gives, section by section. A story paragraph or bullet comes with the ids of the facts it CITES; the title, the summary and the blurb cite none and rest on the story as a whole. ${UNTRUSTED}
${input.sections.map(section).join('\n')}
</STORY>

<CITED_FACTS>
The facts the sections rest on, each with the outlet that states it, the day that outlet published it, its as_of (the day, month or year its figure or state stood, or unknown) and the sentence that states it. ${UNTRUSTED}
${input.cited.map(f => fact(f)).join('\n')}
</CITED_FACTS>

<NEW_FACTS>
Facts found since the story was written, each checked against the sentence of its source that states it, in the same form. ${UNTRUSTED}
${input.fresh.map(f => fact(f)).join('\n')}
</NEW_FACTS>

<REQUEST>
Story published: ${escapeXml(input.storyDay)}
</REQUEST>`,
  )
}

export function buildJudgePrompt(input: JudgeInput): string {
  return promptText(buildJudgePromptParts(input))
}

const JUDGE_RULES = `<ROLE>
You are a corrections editor at a news desk. You decide whether newer reporting makes any part of a published story wrong or out of date, and you leave every other part alone.
</ROLE>

<GOAL>
Name each fact in <NEW_FACTS> that reports a turning point in the development; for each section in <STORY>, judge whether the facts in <NEW_FACTS> make it wrong or substantially different, naming the new facts that do; and name each fact in <CITED_FACTS> that a new fact shows was wrong about its own moment.
</GOAL>

<RULES>
<TURNING_POINT>
A turning point is a new fact that moves where the development stands since the story, whether or not any sentence of the story becomes false: the development escalated or eased (fighting reached a new city, a ceasefire took hold or broke), spread to a new country, region or sector, a threat was carried out or withdrawn, an outcome is now known, or a government or body decided, ordered or announced what it will do (a ban adopted, a deployment ordered, a risk level raised). When the development is itself a forecast, a warning or a threat, a new forecast that changes what is expected is a turning point, and so is the first warning that reaches a new region, a new sector or a larger number of people at risk. A further step of the same kind that leaves the development where the story says it stands is no turning point (another meeting, another shipment, a warning repeated), and neither is a reaction, an appeal, context or more detail.
</TURNING_POINT>
<SUBSTANTIALLY_DIFFERENT>
A section is substantially different when a reader who read it would now hold a materially false or outdated belief about the development: a figure revised beyond rounding, a decision taken or reversed, a plan dropped or narrowed, an outcome now known, the main claim now disputed by a later credible report. This holds for a figure the section dates too ('180 deaths by November 10'), since the story gives the development's latest state.
A turning point makes the section that says where the development stands outdated, most often the opening paragraph: flag that section, naming the new facts that report the turning point.
A section that new facts only add to is unchanged: more detail, context, a reaction, an appeal, or anything else that is no turning point and leaves the development where the section says it stands. That detail belongs elsewhere, never in a rewrite.
</SUBSTANTIALLY_DIFFERENT>
- A section is wrong when a fact in <NEW_FACTS> shows that what it states was never true: a corrected figure, a claim given to the wrong party, an event that did not happen as stated.
- Every flag rests on facts in <NEW_FACTS>, named in its entry. A section you would flag on your own knowledge, or on <CITED_FACTS> alone, is unchanged.
- A difference of scope or period is no change: a figure for one province does not revise a national total, and a figure for another year does not revise this one.
<CONTRADICTED>
A fact in <CITED_FACTS> is contradicted when a fact in <NEW_FACTS> states the opposite about the same moment or event: a corrected figure for the same date, a denial of what it reports, a disproof. A fact's moment is its as_of, else what its statement or SENTENCE dates it to, else the day its outlet published it. A newer value for a later moment, such as a death toll that has risen since, supersedes it without contradicting it, and is not listed. A running total counted from the same start ('since the war began', 'so far this year') is one figure: a different value of it for the same moment contradicts it, however much such a total grows over time. A section citing a contradicted fact is wrong.
</CONTRADICTED>
- Each section is judged on its own text, against the facts in <CITED_FACTS> and <NEW_FACTS> alone; what you know from elsewhere does not count.
</RULES>`

// ---------------------------------------------------------------------------
// The rewrite: research's repair prompt in an update's framing
// ---------------------------------------------------------------------------

/**
 * The flagged sections written again for newer reporting: each with the judge's reason or the
 * contradicted fact it cites as its problem, the whole story for context and every usable fact of the
 * pool, so a rewritten section stays coherent with its neighbours and every other section stays as it
 * is (`withRepairs` keeps them so whatever the answer). Answered in research's repair shape.
 *
 * Cache: on. The rules come to over 1,024 tokens with the output schema, and the rewrite and its
 * repair rounds come one after another, for each story of a daily-edition later pass. The facts, the
 * story and the items to rewrite follow the breakpoint.
 */
export function buildUpdateRewritePromptParts(input: RepairInput): PromptParts {
  return promptParts(
    withOutputLanguage(UPDATE_RULES),
    `<FACTS>
${FACTS_INTRO}
${factsBlock(input.sources, input.earlier)}
</FACTS>

<STORY>
The story as it stands, item by item. ${UNTRUSTED}
${input.story.map(i => `<ITEM label="${escapeXml(i.label)}">${escapeXml(i.text)}</ITEM>`).join('\n')}
</STORY>

<REPAIRS>
The items to write again, each with its TEXT, the ids it CITES (none for an item that carries no citations), and each PROBLEM: what newer reporting changes in it, with the ids of the facts that show it. ${UNTRUSTED}
${input.repairs.map(repairItem).join('\n')}
</REPAIRS>`,
  )
}

export function buildUpdateRewritePrompt(input: RepairInput): string {
  return promptText(buildUpdateRewritePromptParts(input))
}

const UPDATE_RULES = `<ROLE>
You are a news writer who updates a published story for newer reporting.
</ROLE>

<GOAL>
Write each item in <REPAIRS> again so that it gives what the facts in <FACTS> now show, with the smallest change that does it: what its problems do not touch stays as it is. Every other item of <STORY> stays as it is too, so each new text keeps its item's place and job in the story and about its length, and adds nothing another item already says.
</GOAL>

<REQUIREMENTS>
<UPDATE>
- An item gives the development's latest state as <FACTS> show it, and cites the facts it rests on, the newer ones its problems name among them. An earlier figure or claim may stay as context, cited, where a reader needs it to see what changed: 'First put at 180, the death toll rose to 212 by November 18.'
- A fact a PROBLEM says newer reporting contradicts is left out, and the item says what the newer facts state instead.
- An item whose PROBLEM asks to check it against the rewritten opening paragraph comes back word for word as it is, unless it now states an earlier claim as if it still held.
- Each text reads as the story's own, never as a note about the change: no 'update', 'correction' or 'earlier reports said' unless the development itself was revised.
- The title, the summary and the blurb cite nothing. The summary keeps 40-70 words; the blurb keeps 25-30 words, never more than 230 characters, and opens with the development itself.
</UPDATE>

${OWN_WORDS}

${CITATIONS}

${LATEST_STATE}
</REQUIREMENTS>

${WRITING_GUIDELINES}`

// ---------------------------------------------------------------------------
// The Update note
// ---------------------------------------------------------------------------

export interface NoteInput {
  /** Each changed section's text before and after (null when it was removed). */
  changes: { label: string; before: string; after: string | null }[]
  /** The lines code wrote from the facts' records (`noteLines`), each with the changed sections resting on its facts. */
  lines: { id: string; text: string; sections: string[] }[]
}

const change = (c: NoteInput['changes'][number]) =>
  [`<CHANGE section="${escapeXml(c.label)}">`, tag('BEFORE', c.before), c.after === null ? '<REMOVED/>' : tag('AFTER', c.after), '</CHANGE>'].join('\n')

const line = (l: NoteInput['lines'][number]) =>
  `<LINE id="${escapeXml(l.id)}" sections="${escapeXml(l.sections.join(', ') || 'none')}">${escapeXml(l.text)}</LINE>`

/**
 * Cache: off. The rules stay under the 1,024-token minimum.
 * The model chooses the Update's lines and writes none of their words (the owner's approval of
 * 2026-11-30): code writes each line from a fact's record, with the value, the earlier value, the
 * credit and the date its sentence states (`researchPassNoteLines.ts`), so the text never dates a
 * value by a weekday's as-of, credits the outlet for a body's figure or draws a comparison its facts
 * do not make, the causes of the notes the fact check found unsupported before. House order
 * (`.context/prompting.md`): the rules first, the changes and the lines last. The sentence that the
 * other details were brought up to date is code's (`servedNote`).
 */
export function buildNotePrompt(input: NoteInput): string {
  return `<ROLE>
You are a news editor who puts together the short Update shown on a story that changed for newer reporting.
</ROLE>

<GOAL>
Choose the lines in <LINES> that make the Update for the changes in <CHANGES>: those that tell a reader what is different now in the development, the main change first; and say whether they name every change.
</GOAL>

<REQUIREMENTS>
- Each line in <LINES> is written already and is published word for word: you choose lines and their order, and never write or change one.
- Choose the line or lines on what the changed sections now say differently: the figure now reported, the figure shown wrong, the decision taken or the turn the development took. A line on a detail no changed section rests on, or one that repeats another chosen line's figure, stays out.
- One or two lines are usually enough; the chosen lines come to at most 60 words in all, and a line past that is left out.
- SECTIONS names the changed sections each line bears on. When the chosen lines leave a change out, namesEveryChange is false, and code adds its own closing sentence that the other details were brought up to date.
</REQUIREMENTS>

<CHANGES>
Each section that changed, as it read BEFORE and as it reads AFTER; REMOVED marks a section taken out. ${UNTRUSTED}
${input.changes.map(change).join('\n')}
</CHANGES>

<LINES>
The lines to choose from, written from the facts the changes rest on. ${UNTRUSTED}
${input.lines.map(line).join('\n')}
</LINES>`
}

// ---------------------------------------------------------------------------
// Prompt versions
// ---------------------------------------------------------------------------

const CANONICAL_FACT: PassFactBrief = {
  id: 'S1F1',
  statement: 'Fact.',
  measures: '',
  supportingSentence: 'Sentence.',
  outlet: 'Outlet',
  date: '2026-01-01',
  asOf: null,
}

/** The later pass's prompt versions, computed once at load. */
export const PASS_PROMPT_VERSIONS = {
  judge: promptVersionOf(
    buildJudgePrompt({
      storyDay: '2026-01-01',
      sections: [{ label: 'Story paragraph 1', text: 'Paragraph.', factIds: ['S1F1'] }],
      cited: [CANONICAL_FACT],
      fresh: [{ ...CANONICAL_FACT, id: 'S2F1' }],
    }),
    judgeSchema,
  ),
  update: promptVersionOf(
    buildUpdateRewritePrompt({
      sources: [],
      earlier: [],
      story: [{ label: 'Story paragraph 1', text: 'Paragraph.' }],
      repairs: [{ label: 'Story paragraph 1', text: 'Paragraph.', factIds: ['S1F1'], problems: ['Problem.'] }],
    }),
    repairSchema,
  ),
  note: promptVersionOf(
    buildNotePrompt({
      changes: [{ label: 'Story paragraph 1', before: 'Before.', after: 'After.' }],
      lines: [{ id: 'L1', text: 'Line.', sections: ['Story paragraph 1'] }],
    }),
    noteSchema,
  ),
} as const
