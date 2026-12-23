import { describe, it, expect } from 'vitest'
import { asSentence, noteFormProblem, noteLength, notePreview } from './oneOffNotes'

const LIMITS = { maxBodyChars: 1000, maxSignedByChars: 60 }
const form = (over: Partial<{ body: string; signedBy: string; targets: ('newsletter_full' | 'podcast_full')[] }> = {}) => ({
  body: 'Thanks for reading.',
  signedBy: 'The editors',
  targets: ['newsletter_full' as const],
  ...over,
})

describe('noteLength', () => {
  it('counts as the server does: a line break as one character, no whitespace at the ends', () => {
    expect(noteLength('  One.\r\n\r\nTwo.  ')).toBe('One.\n\nTwo.'.length)
    expect(noteLength('   ')).toBe(0)
  })
})

describe('noteFormProblem', () => {
  it('passes a note with text, a sign-off and a place', () => {
    expect(noteFormProblem(form(), LIMITS)).toBeNull()
  })

  it('names the first thing missing or too long', () => {
    expect(noteFormProblem(form({ body: '  \n ' }), LIMITS)).toBe('Write the note first.')
    expect(noteFormProblem(form({ body: 'x'.repeat(1001) }), LIMITS)).toBe('Keep the note to 1,000 characters.')
    expect(noteFormProblem(form({ body: ` ${'x'.repeat(1000)}\n` }), LIMITS)).toBeNull()
    expect(noteFormProblem(form({ signedBy: ' ' }), LIMITS)).toBe('Sign the note.')
    expect(noteFormProblem(form({ signedBy: 'x'.repeat(61) }), LIMITS)).toBe('Keep the sign-off to 60 characters.')
    expect(noteFormProblem(form({ targets: [] }), LIMITS)).toBe('Choose at least one place.')
  })
})

describe('notePreview', () => {
  it('keeps a short note whole, its whitespace collapsed', () => {
    expect(notePreview('One.\n\nTwo  three.')).toBe('One. Two three.')
  })

  it('cuts a long note at a word and marks the cut', () => {
    expect(notePreview('alpha beta gamma delta', 12)).toBe('alpha beta…')
    expect(notePreview('abcdefghijklmnop', 6)).toBe('abcdef…')
  })
})

describe('asSentence', () => {
  it('capitalizes a reason and ends it with a period, once', () => {
    expect(asSentence('a published episode keeps its note as it is')).toBe('A published episode keeps its note as it is.')
    expect(asSentence('This issue has been published.')).toBe('This issue has been published.')
    expect(asSentence('  ')).toBe('')
  })
})
