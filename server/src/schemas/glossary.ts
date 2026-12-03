/**
 * Structured outputs of the glossary prompts (`prompts/glossary.ts`, `.context/glossary.md`). Format
 * guidance lives in the `.describe()`s (`.context/prompting.md`, "Schema carries format guidance").
 */
import { z } from 'zod'

export const namingSchema = z.object({
  stories: z
    .array(
      z.object({
        id: z.string().describe('The story id as given.'),
        terms: z.array(z.string()).describe('0 to 4 terms, each in its canonical short headword form.'),
      }),
    )
    .describe('One entry per story given, in any order.'),
})
export type Naming = z.infer<typeof namingSchema>

export const mergeSchema = z.object({
  terms: z
    .array(
      z.object({
        term: z.string().describe('A term from <NEW_TERMS>, exactly as written there.'),
        headword: z
          .string()
          .describe(
            'A headword from <HEADWORDS>, exactly as written there, when one glossary entry for it would cover this term; otherwise the best headword for the term, written the same way for every new term that means the same thing.',
          ),
        household: z
          .boolean()
          .describe(
            'True when the headword is a name or an everyday topic nearly every adult reader already knows (the United Nations, the WHO, NATO as a name, artificial intelligence, a heatwave, inflation), so an entry would add little.',
          ),
      }),
    )
    .describe('One entry per term in <NEW_TERMS>.'),
})
export type Merge = z.infer<typeof mergeSchema>

export const entrySchema = z.object({
  headword: z.string().describe('The term as a glossary headword, in its usual capitalization: "Strait of Hormuz", "antimicrobial resistance".'),
  aliases: z
    .array(z.string())
    .describe(
      'Other ways news text names it, including abbreviations, exactly as they would appear in text. Leave out forms that commonly mean something else, and the headword itself.',
    ),
  sentences: z
    .array(
      z.object({
        text: z.string().describe('One plain sentence of the definition, in American English.'),
        factIds: z.array(z.string()).describe('The ids of the facts in <FACTS> that state everything in the sentence, e.g. "S1F2".'),
      }),
    )
    .describe('2 to 4 sentences that stay true for years: what it is, how it works, why it matters.'),
})
export type EntryDraft = z.infer<typeof entrySchema>

export const HELPS_VERDICTS = ['helps', 'passing', 'wrong_sense'] as const

export const helpsSchema = z.object({
  entries: z
    .array(
      z.object({
        ref: z.string().describe('The entry id as given, e.g. "G1".'),
        verdict: z.enum(HELPS_VERDICTS),
        why: z.string().describe('One short sentence.'),
      }),
    )
    .describe('One entry per glossary entry given.'),
})
export type Helps = z.infer<typeof helpsSchema>
