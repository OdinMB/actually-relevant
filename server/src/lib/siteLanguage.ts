/**
 * The language the site's readers get, from the site profile's `language` (`.context/site-profile.md`,
 * "Language"): what the reader-facing prompts ask the models to write in (`prompts/outputLanguage.ts`),
 * what the feeds and emails declare, and the locale reader-facing dates are formatted in.
 */
import { siteProfile } from './siteProfile.js'

/** The primary language subtag ("es" for "es-CL"): the ISO 639 code a Mastodon post's language takes. */
export const primaryLanguage = (tag: string): string => tag.split('-')[0] ?? tag

/** Any English tag ("en", "en-GB"): the prompts are written in English, so they stay as they are. */
export const isEnglish = (tag: string): boolean => primaryLanguage(tag).toLowerCase() === 'en'

/** The locale to format in: "en-US" for "en", what this site formatted in before the profile had a language. */
export const localeFor = (tag: string): string => (tag === 'en' ? 'en-US' : tag)

const englishNames = new Intl.DisplayNames(['en'], { type: 'language' })

/** The language's English name ("Spanish", "Brazilian Portuguese"), as the English prompts name it. */
export const languageName = (tag: string): string => englishNames.of(tag) ?? tag

/** The profile's language tag ("en" unless it names another). */
export const SITE_LANGUAGE = siteProfile.language

/** The locale reader-facing dates and numbers are formatted in. */
export const SITE_LOCALE = localeFor(SITE_LANGUAGE)
