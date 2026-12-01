/**
 * Structured outputs of a research pass's later-pass prompts (`prompts/researchPass.ts`;
 * `.context/research-passes.md`, "The later pass"): the judge of each section against what the pass
 * found, and the choice of the Update note's lines (code writes them). The rewrite answers in research's repair shape (`repairSchema`). Format
 * guidance lives in the `.describe()`s (`.context/prompting.md`, "Schema carries format guidance"),
 * and each schema is part of its prompt's version (`PASS_PROMPT_VERSIONS`).
 */
import { z } from 'zod'

export const SECTION_VERDICTS = ['unchanged', 'wrong', 'substantially_different'] as const
export type SectionVerdict = (typeof SECTION_VERDICTS)[number]

export const judgeSchema = z.object({
  turningPoints: z
    .array(
      z.object({
        factId: z.string().describe('The id of a fact in <NEW_FACTS> that reports a turning point, as <TURNING_POINT> defines it, e.g. "S7F2".'),
        reason: z.string().describe('In one sentence, what turned: where the development stood in <STORY> and where this fact puts it now.'),
      }),
    )
    .describe('Each fact in <NEW_FACTS> that reports a turning point in the development since the story. Empty when none does.'),
  sections: z
    .array(
      z.object({
        label: z.string().describe('The label of a section in <STORY>, exactly as given there, e.g. "Story paragraph 2".'),
        verdict: z
          .enum(SECTION_VERDICTS)
          .describe(
            'wrong: a fact in <NEW_FACTS> shows that something the section states is false. substantially_different: it is still true as written for its time, but a reader would now hold a materially false or outdated belief about the development, as <SUBSTANTIALLY_DIFFERENT> defines it. unchanged: anything else, including a section that new facts only add detail to.',
          ),
        factIds: z
          .array(z.string())
          .describe('For wrong or substantially_different: the ids of the facts in <NEW_FACTS> that make it so, e.g. ["S7F2"]. Empty for unchanged.'),
        reason: z
          .string()
          .describe(
            'For wrong or substantially_different: in one sentence, what the section states and what the new facts say instead. Empty string for unchanged.',
          ),
      }),
    )
    .describe('One entry per section in <STORY>, in its order.'),
  contradicted: z
    .array(
      z.object({
        factId: z.string().describe('The id of a fact in <CITED_FACTS> that facts in <NEW_FACTS> contradict.'),
        byFactIds: z.array(z.string()).describe('The ids of the facts in <NEW_FACTS> that contradict it.'),
        reason: z.string().describe('In one sentence, what the cited fact states and what the new facts state about the same moment.'),
      }),
    )
    .describe('Each fact in <CITED_FACTS> that facts in <NEW_FACTS> show was wrong about its own moment, as <CONTRADICTED> defines it. Empty when none is.'),
})

export const noteSchema = z.object({
  lines: z
    .array(z.string())
    .describe(
      'The ids of the lines in <LINES> that make the Update, in the order a reader reads them, the main change first, e.g. ["L2", "L1"]. At least one.',
    ),
  namesEveryChange: z
    .boolean()
    .describe(
      'True when the chosen lines name every change in <CHANGES>: each section rewritten, each one REMOVED and each detail added. False when they leave one out; code then adds its own closing sentence.',
    ),
})

export type JudgeAnswer = z.infer<typeof judgeSchema>
export type NoteAnswer = z.infer<typeof noteSchema>
