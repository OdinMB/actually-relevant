/**
 * A one-off note's text as readers get it (.context/newsletter-podcast.md, "One-off notes"). The
 * note is plain text a person wrote: never Markdown or HTML. A blank line starts a new paragraph;
 * any other run of whitespace, a single line break included, becomes one space. A bare `https://`
 * address becomes a link where the medium has links; the rest is text, escaped by whoever renders
 * it. Nothing here rewrites the words.
 */
import { escapeHtml } from './xml.js'

/** A run of a paragraph: text, or a link whose text is its address */
export interface NoteSpan {
  text: string
  href?: string
}

/** A note ready to render: who signed it and its paragraphs */
export interface RenderedNote {
  signedBy: string
  paragraphs: NoteSpan[][]
}

/** The stored fields a note is rendered from */
export interface StoredNote {
  body: string
  signedBy: string
}

/** Whether a code point is a control character other than tab and line breaks */
function isControl(code: number): boolean {
  return (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) || code === 0x7f
}

/**
 * Whether a code point can never stand in a note: U+FFFE and U+FFFF (not characters, and not
 * allowed in XML, so one would break the podcast feed), half of a surrogate pair standing alone
 * (the string iterator yields one only when it is unpaired), and the bidirectional embedding,
 * override and isolate controls, which reorder the text around them.
 */
function isRefused(code: number): boolean {
  return code === 0xfffe || code === 0xffff || (code >= 0xd800 && code <= 0xdfff) || (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069)
}

/** What kind of character the text holds that a note may not, or null */
function forbiddenCharacter(text: string): 'control' | 'refused' | null {
  for (const char of text) {
    const code = char.codePointAt(0)!
    if (isControl(code)) return 'control'
    if (isRefused(code)) return 'refused'
  }
  return null
}

/** Zero-width space, non-joiner, joiner, word joiner and byte order mark: they show nothing */
const ZERO_WIDTH = new Set([0x200b, 0x200c, 0x200d, 0x2060, 0xfeff])

/** Whether the text shows nothing: empty once zero-width characters and whitespace are gone */
function showsNothing(text: string): boolean {
  for (const char of text) {
    if (!ZERO_WIDTH.has(char.codePointAt(0)!) && char.trim() !== '') return false
  }
  return true
}

/** Line breaks as `\n`, and no whitespace around the text: the form the store keeps and limits count */
export function normalizeNoteBody(body: string): string {
  return body.replace(/\r\n?/g, '\n').trim()
}

const CHARACTER_PROBLEM = {
  control: 'a control character',
  refused: 'a character a note cannot carry (a non-character, a lone surrogate or a text-direction control)',
} as const

/** Why a body or sign-off cannot be stored, or null when it can (`body` already normalized) */
export function noteFieldProblem(body: string, signedBy: string, limits: { maxBodyChars: number; maxSignedByChars: number }): string | null {
  if (showsNothing(body)) return 'The note needs some text'
  if (body.length > limits.maxBodyChars) return `The note is longer than ${limits.maxBodyChars} characters`
  const inBody = forbiddenCharacter(body)
  if (inBody) return `The note holds ${CHARACTER_PROBLEM[inBody]}`
  if (showsNothing(signedBy)) return 'The note needs a sign-off'
  if (signedBy.length > limits.maxSignedByChars) return `The sign-off is longer than ${limits.maxSignedByChars} characters`
  if (/[\n\r\t]/.test(signedBy)) return 'The sign-off must be one line'
  const inSignOff = forbiddenCharacter(signedBy)
  if (inSignOff === 'control') return 'The sign-off must be one line'
  if (inSignOff) return `The sign-off holds ${CHARACTER_PROBLEM[inSignOff]}`
  return null
}

/** The paragraphs of a body, each with its whitespace runs as single spaces */
export function noteParagraphTexts(body: string): string[] {
  return normalizeNoteBody(body)
    .split(/\n[ \t]*\n/)
    .map(paragraph => paragraph.replace(/\s+/g, ' ').trim())
    .filter(paragraph => paragraph.length > 0)
}

const ADDRESS = /https:\/\/[^\s<>"']+/g
/** Sentence punctuation right after an address belongs to the sentence */
const TRAILING_PUNCTUATION = /[.,;:!?]+$/

/** Drop trailing punctuation, and a closing parenthesis the address did not open */
function trimAddress(address: string): string {
  let trimmed = address
  for (;;) {
    const before = trimmed
    trimmed = trimmed.replace(TRAILING_PUNCTUATION, '')
    if (trimmed.endsWith(')') && (trimmed.match(/\(/g)?.length ?? 0) < (trimmed.match(/\)/g)?.length ?? 0)) trimmed = trimmed.slice(0, -1)
    if (trimmed === before) return trimmed
  }
}

/** A paragraph's text as spans, each bare `https://` address a link */
export function linkifyNoteText(text: string): NoteSpan[] {
  const spans: NoteSpan[] = []
  let rest = 0
  for (const match of text.matchAll(ADDRESS)) {
    const address = trimAddress(match[0])
    if (address.length <= 'https://'.length) continue
    const start = match.index
    if (start > rest) spans.push({ text: text.slice(rest, start) })
    spans.push({ text: address, href: address })
    rest = start + address.length
  }
  if (rest < text.length) spans.push({ text: text.slice(rest) })
  return spans
}

/** A stored note as readers get it */
export function renderNote(note: StoredNote): RenderedNote {
  return { signedBy: note.signedBy, paragraphs: noteParagraphTexts(note.body).map(linkifyNoteText) }
}

/** The heading over a note, in every medium */
export function noteHeading(signedBy: string): string {
  return `A note from ${signedBy}`
}

/** A paragraph as plain text: the addresses as they were written */
export function noteParagraphPlain(paragraph: NoteSpan[]): string {
  return paragraph.map(span => span.text).join('')
}

/** A paragraph as escaped HTML, each link an `<a>` with the given inline style (empty: none) */
export function noteParagraphHtml(paragraph: NoteSpan[], linkStyle = ''): string {
  const style = linkStyle ? ` style="${linkStyle}"` : ''
  return paragraph.map(span => (span.href ? `<a href="${escapeHtml(span.href)}"${style}>${escapeHtml(span.text)}</a>` : escapeHtml(span.text))).join('')
}
