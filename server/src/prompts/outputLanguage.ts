/**
 * The one output-language instruction (`.context/site-profile.md`, "Language"). Every prompt whose
 * output readers see passes its text, or its cached stable part, through `withOutputLanguage`: with
 * an English profile the prompt is returned as it is, byte for byte; with any other language it opens
 * with an `<OUTPUT_LANGUAGE>` block that asks for every reader-facing text in that language and
 * overrides the prompt's own English rules (English spelling, translating a quote into English,
 * English examples, sentence case). Prompts whose answers are ids, ratings, tags or verdicts take
 * nothing. The block is fixed for a deployment, so it sits first, in the cached prefix
 * (`.context/prompting.md`, "House order").
 */
import { isEnglish, languageName, SITE_LANGUAGE } from '../lib/siteLanguage.js'

/** The block for `language`, or '' for an English one. */
export function outputLanguageBlock(language: string): string {
  if (isEnglish(language)) return ''
  const name = languageName(language)
  return `<OUTPUT_LANGUAGE>
This site's readers read ${name}. Write every text readers see, every field and sentence meant for publication or to be spoken, in ${name} (${language}), whatever the language of the material you are given. This overrides every rule in this prompt and in the response format that asks for English, for American or British spelling, or for a translation into English: apply it to ${name} instead. The examples in this prompt are in English to show what a good answer does, not the language it is written in.
- Capitalize titles, labels and headlines as ${name} does, never in English title case.
- Keep the names of people, organizations and places as news written in ${name} gives them.
- Ids, codes and the fixed values the response format lists stay exactly as given.
</OUTPUT_LANGUAGE>`
}

/** `prompt` with the site's output-language block before it; `prompt` itself for an English site. */
export function withOutputLanguage(prompt: string, language: string = SITE_LANGUAGE): string {
  const block = outputLanguageBlock(language)
  return block ? `${block}\n\n${prompt}` : prompt
}

/** The language a reader-facing quote may be translated into: what the fact check accepts as faithful. */
export const READER_LANGUAGE_NAME = isEnglish(SITE_LANGUAGE) ? 'English' : languageName(SITE_LANGUAGE)
