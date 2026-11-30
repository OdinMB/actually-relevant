/**
 * A research pass's three later-pass prompts (`services/researchPassLater.ts`;
 * `.context/research-passes.md`, "The later pass"): the judge, which asks of each section of the
 * current article whether what the pass found makes it wrong or substantially different; the
 * rewrite of the flagged sections, research's repair prompt in an update's framing, with research's
 * own-words, citation, latest-state and writing blocks; and the Update note. Written under
 * `.context/prompting.md`: role, goal, XML constraint blocks, declarative, exact counts, format
 * guidance in the schemas (`schemas/researchPass.ts`), every fetched or stored text escaped behind
 * the untrusted-input line. Each prompt's version is a hash of it on a fixed input and of its schema.
 */
import { promptParts, promptText, type PromptParts } from '../lib/promptCache.js'
import { repairSchema } from '../schemas/research.js'
import { judgeSchema, noteSchema } from '../schemas/researchPass.js'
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
 * Cache: on. The rules come to about 1,050 tokens with the output schema, just over the 1,024-token
 * minimum, and the judge runs for each story of a daily-edition later pass within the cache's 30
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
For each section in <STORY>, judge whether the facts in <NEW_FACTS> make it wrong or substantially different, naming the new facts that do; and name each fact in <CITED_FACTS> that a new fact shows was wrong about its own moment.
</GOAL>

<RULES>
<SUBSTANTIALLY_DIFFERENT>
A section is substantially different when a reader who read it would now hold a materially false or outdated belief about the development: a figure revised beyond rounding, a decision taken or reversed, a plan dropped or narrowed, an outcome now known, the main claim now disputed by a later credible report. This holds for a figure the section dates too ('180 deaths by November 10'), since the story gives the development's latest state.
A turning point since the story makes the section that says where the development stands outdated, most often the opening paragraph: the development escalated or eased (fighting reached a new city, a ceasefire took hold or broke), spread to a new country or region, or a government or body decided or announced what it will do (a ban adopted, a deployment ordered). Flag that section, naming the new facts that report the turning point.
A section that new facts only add to is unchanged: more detail, context, a reaction, a warning or an appeal, or a further step of the same kind that leaves the development where the section says it stands (another meeting, another shipment). That detail belongs elsewhere, never in a rewrite.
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
    UPDATE_RULES,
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

/**
 * A fact as the note reads it: the brief, the moment it gives a value for, and how code relates it to
 * the other facts (`noteFacts`, `researchPassUpdate.ts`), so a correction for the same moment reads
 * apart from a later value.
 */
export interface NoteFact extends PassFactBrief {
  /** Shown wrong about its own moment by newer reporting. */
  contradicted: boolean
  /** The contradicted facts it gives another value for, for the same moment or event. */
  corrects: string[]
  /** The facts it gives a later value of the same measure for. */
  newerThan: string[]
}

export interface NoteInput {
  /** Each changed section's text before and after (null when it was removed). */
  changes: { label: string; before: string; after: string | null }[]
  /** The facts the note may cite: those the changes rest on, now and before, and those shown wrong. */
  facts: NoteFact[]
  /** On the repair round: what the checks found in the note before. */
  problems?: { text: string; problems: string[] }
}

const change = (c: NoteInput['changes'][number]) =>
  [`<CHANGE section="${escapeXml(c.label)}">`, tag('BEFORE', c.before), c.after === null ? '<REMOVED/>' : tag('AFTER', c.after), '</CHANGE>'].join('\n')

/** The note's own attributes on a fact, after its as-of: what code knows of it. */
const noteFactAttributes = (f: NoteFact) =>
  [
    f.contradicted ? ' status="CONTRADICTED"' : '',
    f.corrects.length > 0 ? ` corrects="${f.corrects.join(', ')}"` : '',
    f.newerThan.length > 0 ? ` newer_than="${f.newerThan.join(', ')}"` : '',
  ].join('')

const problemsBlock = (p: NoteInput['problems']) =>
  p
    ? `

<PREVIOUS>
Your previous Update failed its checks: write it again so that none of its problems remains. ${UNTRUSTED}
${tag('TEXT', p.text)}
${p.problems.map(problem => tag('PROBLEM', problem)).join('\n')}
</PREVIOUS>`
    : ''

/**
 * Cache: off. The rules stay under the 1,024-token minimum.
 * House order (`.context/prompting.md`): the rules first, the changes, their facts and a repair
 * round's previous Update last. Each fact carries its as-of and code's links (`NoteFact`), so a
 * correction for the same moment is written as one, not as a rise (2026-11-29); the sentence that
 * the other details were brought up to date is code's (`servedNote`), not the model's, so the fact
 * check never reads it.
 */
export function buildNotePrompt(input: NoteInput): string {
  return `<ROLE>
You are a news editor who writes the short Update shown on a story that changed for newer reporting.
</ROLE>

<GOAL>
Write the Update for the changes in <CHANGES>: what is different now and what newer reporting showed, in one or two sentences of at most 60 words, citing the facts in <FACTS> it states; and say whether it names every change.
</GOAL>

<REQUIREMENTS>
- The Update says what changed in the development and who reported it, naming the outlet or body: 'The port reopened to cargo ships on March 4, according to the harbor authority.'
- It is published as written beside the story, so it is about the development, never about the story, its sources or its versions: it does not mention the article, the story, the sources, the facts or an earlier version.
  Bad: 'This story was updated because new sources were found.' Good: 'The regional council counted 420 homes destroyed by the March 3 floods, according to the Valley Courier.'
<CORRECTION_OR_NEWER>
- A fact whose corrects names a CONTRADICTED fact gives another value for the same moment or event: the earlier value was wrong, not out of date. The Update gives the value now reported for that moment first, then the earlier value as what had been reported, each credited as any claim is (below), the earlier one with no moment of its own, and cites both facts: 'for that day', 'for the same period' or a date beside the earlier value says what its fact may not state. It never calls the difference a rise, a fall, an increase, a raised or lowered estimate, or a revision by the body behind the figure, and never says that one report corrected another.
  Bad: 'Flood damage rose to 420 homes from 280, according to the regional council.' Bad: 'The regional council counted 420 homes destroyed by the March 3 floods; 280 had been reported for that day.' Good: 'The regional council counted 420 homes destroyed by the March 3 floods; the Valley Courier had reported 280.'
- The earlier claim keeps its fact's own scope and qualifiers ('more than', 'at least', 'has continued to'); only the reporting verb moves into the past.
- A fact whose newer_than names another gives a later value of the same measure: the Update says how the figure changed and cites both: 'Displaced people numbered 40,000 on November 18, up from 25,000 on November 11, according to the UN refugee agency.' An earlier value whose SENTENCE states no date is given as reported before: 'up from the 25,000 the agency had reported'.
</CORRECTION_OR_NEWER>
- For a section REMOVED for a CONTRADICTED fact, the Update gives what newer reporting states in its place; it never restates the removed claim alone.
- A date in the Update is a day, month or year that a cited fact's SENTENCE states. as_of only tells which value is earlier, so a date it alone gives is never written.
- Each claim is credited to the body its fact's SENTENCE credits it to, else to the outlet that published that fact. A comparison or conclusion that only the changed text draws from several facts is credited to no one.
- It states only what its cited facts state, with their scope and qualifiers, and cites every fact it states.
- No quotation marks and at most one em dash. The date of the update is added beside it, so the text gives none of its own.
- When namesEveryChange is false, code adds its own closing sentence that the other details were brought up to date, so the text never says so itself.
- American spelling ('program', 'analyze').
</REQUIREMENTS>

<CHANGES>
Each section that changed, as it read BEFORE and as it reads AFTER; REMOVED marks a section taken out. ${UNTRUSTED}
${input.changes.map(change).join('\n')}
</CHANGES>

<FACTS>
The facts the changes rest on, each with the outlet that states it, the day that outlet published it, its as_of (the day, month or year its figure or state stood, or unknown) and the sentence that states it. CONTRADICTED marks an earlier fact that newer reporting showed was wrong about its own moment; corrects names the CONTRADICTED facts a fact gives another value for; newer_than names the facts a fact gives a later value of the same measure for. ${UNTRUSTED}
${input.facts.map(f => fact(f, noteFactAttributes(f))).join('\n')}
</FACTS>${problemsBlock(input.problems)}`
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
      facts: [{ ...CANONICAL_FACT, contradicted: false, corrects: [], newerThan: [] }],
    }),
    noteSchema,
  ),
} as const
