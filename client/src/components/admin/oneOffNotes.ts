import type { OneOffNoteTarget } from '@shared/types'
import { BRAND } from '../../config'

/** The four places a one-off note can go, in the order the form and the list show them. */
export const NOTE_TARGETS: { value: OneOffNoteTarget; label: string }[] = [
  { value: 'newsletter_full', label: 'Newsletter (full edition)' },
  { value: 'newsletter_uplifting', label: `${BRAND.upliftingEdition} newsletter` },
  { value: 'podcast_full', label: 'Podcast (main show)' },
  { value: 'podcast_uplifting', label: `${BRAND.upliftingEdition} podcast` },
]

export const NOTE_TARGET_LABEL = Object.fromEntries(NOTE_TARGETS.map(t => [t.value, t.label])) as Record<OneOffNoteTarget, string>

/** The characters of a note as the server counts them: line breaks as one, no whitespace at the ends. */
export function noteLength(body: string): number {
  return body.replace(/\r\n?/g, '\n').trim().length
}

/** Why the form cannot be saved yet, or null (the server checks again and has the last word). */
export function noteFormProblem(
  form: { body: string; signedBy: string; targets: readonly OneOffNoteTarget[] },
  limits: { maxBodyChars: number; maxSignedByChars: number },
): string | null {
  const length = noteLength(form.body)
  if (length === 0) return 'Write the note first.'
  if (length > limits.maxBodyChars) return `Keep the note to ${limits.maxBodyChars.toLocaleString('en-US')} characters.`
  const signedBy = form.signedBy.trim()
  if (!signedBy) return 'Sign the note.'
  if (signedBy.length > limits.maxSignedByChars) return `Keep the sign-off to ${limits.maxSignedByChars} characters.`
  if (form.targets.length === 0) return 'Choose at least one place.'
  return null
}

/** A note's first words for a menu or a list: whitespace collapsed, cut at a word near `max` characters. */
export function notePreview(body: string, max = 80): string {
  const text = body.replace(/\s+/g, ' ').trim()
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > max / 2 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`
}

/** A server's reason as a sentence of its own: capitalized, ending in a period. */
export function asSentence(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) return ''
  const capitalized = trimmed.charAt(0).toUpperCase() + trimmed.slice(1)
  return /[.!?]$/.test(capitalized) ? capitalized : `${capitalized}.`
}
