/**
 * Structured output of a research pass's background step (`prompts/background.ts`,
 * `.context/research-passes.md`, "Background"). The measured shape of 2026-12-03
 * (`scripts/eval/explainer.ts`); format guidance lives in the `.describe()`s.
 */
import { z } from 'zod'

export const BACKGROUND_KINDS = ['term', 'baseline', 'precedent'] as const
export type BackgroundKind = (typeof BACKGROUND_KINDS)[number]

export const backgroundSchema = z.object({
  items: z
    .array(
      z.object({
        subject: z.string().describe('What the item explains, in a few words: "Bundibugyo virus", "Indonesia\'s 2015 fire season".'),
        kind: z.enum(BACKGROUND_KINDS),
        sentences: z
          .array(
            z.object({
              text: z.string().describe('One plain sentence in American English.'),
              factIds: z.array(z.string()).describe('The ids of the facts in <FACTS> that state everything in the sentence, e.g. "S1F2".'),
            }),
          )
          .describe('1 or 2 sentences.'),
      }),
    )
    .describe('At most 3 items; none when the facts support none.'),
})
export type BackgroundDraft = z.infer<typeof backgroundSchema>
