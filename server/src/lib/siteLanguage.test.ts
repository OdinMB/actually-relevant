import { describe, expect, it } from 'vitest'
import { isEnglish, languageName, localeFor, primaryLanguage } from './siteLanguage.js'

describe('the site language', () => {
  it('counts every English tag as English, and nothing else', () => {
    for (const tag of ['en', 'en-US', 'en-GB']) expect(isEnglish(tag)).toBe(true)
    for (const tag of ['es', 'es-CL', 'de', 'eu']) expect(isEnglish(tag)).toBe(false)
  })

  it('formats in en-US for "en", as the site did before it had a language, and in the tag itself otherwise', () => {
    expect(localeFor('en')).toBe('en-US')
    expect(localeFor('en-GB')).toBe('en-GB')
    expect(localeFor('es-CL')).toBe('es-CL')
  })

  it('takes the primary language subtag, the ISO 639 code Mastodon asks for', () => {
    expect(primaryLanguage('en')).toBe('en')
    expect(primaryLanguage('es-CL')).toBe('es')
    expect(primaryLanguage('zh-Hant-TW')).toBe('zh')
  })

  it("names a language in English, the prompts' own language", () => {
    expect(languageName('es')).toBe('Spanish')
    expect(languageName('pt-BR')).toBe('Brazilian Portuguese')
    expect(languageName('en')).toBe('English')
  })
})
