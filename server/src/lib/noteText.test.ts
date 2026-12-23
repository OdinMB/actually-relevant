import { describe, it, expect } from 'vitest'
import {
  linkifyNoteText,
  normalizeNoteBody,
  noteFieldProblem,
  noteHeading,
  noteParagraphHtml,
  noteParagraphPlain,
  noteParagraphTexts,
  renderNote,
} from './noteText.js'

const LIMITS = { maxBodyChars: 20, maxSignedByChars: 5 }

describe('normalizeNoteBody', () => {
  it('turns every line break into \\n and trims the ends', () => {
    expect(normalizeNoteBody('  one\r\ntwo\rthree\n\n ')).toBe('one\ntwo\nthree')
  })
})

describe('noteFieldProblem', () => {
  it('accepts text and a sign-off within the limits', () => {
    expect(noteFieldProblem('Hello\n\nthere\tfriend', 'Ana', LIMITS)).toBeNull()
  })

  it.each([
    ['', 'Ana', 'needs some text'],
    ['x'.repeat(21), 'Ana', 'longer than 20 characters'],
    ['bell \u0007', 'Ana', 'control character'],
    ['Hello', '', 'needs a sign-off'],
    ['Hello', 'Ana Bo', 'sign-off is longer than 5'],
    ['Hello', 'A\nB', 'one line'],
    ['Hello', 'A\u0000', 'one line'],
    // Not characters, and not allowed in XML: one would break the podcast feed
    ['a \ufffe b', 'Ana', 'The note holds a character a note cannot carry'],
    ['a \uffff b', 'Ana', 'The note holds a character a note cannot carry'],
    // Half of a surrogate pair on its own, either half
    ['lone \ud800 x', 'Ana', 'The note holds a character a note cannot carry'],
    ['lone \udfff', 'Ana', 'The note holds a character a note cannot carry'],
    ['x\ud83d', 'Ana', 'The note holds a character a note cannot carry'],
    // Bidirectional embedding, override and isolate controls, at both ends of each range
    ['ab \u202a cd', 'Ana', 'The note holds a character a note cannot carry'],
    ['ab \u202e cd', 'Ana', 'The note holds a character a note cannot carry'],
    ['ab \u2066 cd', 'Ana', 'The note holds a character a note cannot carry'],
    ['ab \u2069 cd', 'Ana', 'The note holds a character a note cannot carry'],
    ['Hello', 'A\u202e', 'The sign-off holds a character a note cannot carry'],
    ['Hello', 'A\uffff', 'The sign-off holds a character a note cannot carry'],
    ['Hello', 'A\udc00', 'The sign-off holds a character a note cannot carry'],
    // Zero-width characters and whitespace alone show nothing
    ['\u200b \u200c\u200d \u2060\ufeff', 'Ana', 'needs some text'],
    ['Hello', '\u200b', 'needs a sign-off'],
    ['Hello', ' \u2060\ufeff\u200d ', 'needs a sign-off'],
  ])('refuses %j signed %j', (body, signedBy, problem) => {
    expect(noteFieldProblem(body, signedBy, LIMITS)).toContain(problem)
  })

  it('accepts a surrogate pair, a zero-width character among visible ones and the neighbours of each refused range', () => {
    expect(noteFieldProblem('Hi \u{1f600} and\u200b', 'A\u200dB', LIMITS)).toBeNull()
    expect(noteFieldProblem('a\u2029b\u202fc\u2065d\u206ae\ufffd', 'Ana', LIMITS)).toBeNull()
  })

  it('counts exactly the limit as within it', () => {
    expect(noteFieldProblem('x'.repeat(20), 'Ana B', LIMITS)).toBeNull()
  })
})

describe('noteParagraphTexts', () => {
  it('starts a paragraph at a blank line and joins single line breaks with a space', () => {
    expect(noteParagraphTexts('First line\nsame paragraph.\n\nSecond   one.\r\n \r\nThird.')).toEqual(['First line same paragraph.', 'Second one.', 'Third.'])
  })

  it('drops empty paragraphs from runs of blank lines', () => {
    expect(noteParagraphTexts('\n\nOne.\n\n\n\n\nTwo.\n\n')).toEqual(['One.', 'Two.'])
  })
})

describe('linkifyNoteText', () => {
  it('makes a bare https address a link and leaves the text around it', () => {
    expect(linkifyNoteText('See https://example.org/a?b=1 for more')).toEqual([
      { text: 'See ' },
      { text: 'https://example.org/a?b=1', href: 'https://example.org/a?b=1' },
      { text: ' for more' },
    ])
  })

  it('keeps sentence punctuation after an address out of the link', () => {
    expect(linkifyNoteText('Read https://example.org/x.')).toEqual([
      { text: 'Read ' },
      { text: 'https://example.org/x', href: 'https://example.org/x' },
      { text: '.' },
    ])
    expect(linkifyNoteText('(see https://example.org/y), then')).toEqual([
      { text: '(see ' },
      { text: 'https://example.org/y', href: 'https://example.org/y' },
      { text: '), then' },
    ])
  })

  it('keeps a parenthesis the address opened', () => {
    expect(linkifyNoteText('https://example.org/a_(b)')).toEqual([{ text: 'https://example.org/a_(b)', href: 'https://example.org/a_(b)' }])
  })

  it('links nothing but https', () => {
    expect(linkifyNoteText('http://example.org and javascript:alert(1) and https://')).toEqual([
      { text: 'http://example.org and javascript:alert(1) and https://' },
    ])
  })

  it('stops an address at a quote or angle bracket', () => {
    expect(linkifyNoteText('https://example.org/"><b>')).toEqual([{ text: 'https://example.org/', href: 'https://example.org/' }, { text: '"><b>' }])
  })

  it('links two addresses in one paragraph', () => {
    expect(
      linkifyNoteText('https://a.example and https://b.example')
        .filter(span => span.href)
        .map(span => span.href),
    ).toEqual(['https://a.example', 'https://b.example'])
  })
})

describe('renderNote', () => {
  it('gives the sign-off and the linked paragraphs', () => {
    expect(renderNote({ body: 'Hi all.\n\nMore at https://example.org.', signedBy: 'Ana' })).toEqual({
      signedBy: 'Ana',
      paragraphs: [[{ text: 'Hi all.' }], [{ text: 'More at ' }, { text: 'https://example.org', href: 'https://example.org' }, { text: '.' }]],
    })
  })
})

describe('rendering', () => {
  const paragraph = linkifyNoteText('<script>alert("x")</script> & https://example.org/?a=1&b=2')

  it('heads a note with its sign-off', () => {
    expect(noteHeading('Ana')).toBe('A note from Ana')
  })

  it('gives a paragraph as plain text with the address as written', () => {
    expect(noteParagraphPlain(paragraph)).toBe('<script>alert("x")</script> & https://example.org/?a=1&b=2')
  })

  it('escapes the text and the address in HTML', () => {
    expect(noteParagraphHtml(paragraph, 'color: red;')).toBe(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; <a href="https://example.org/?a=1&amp;b=2" style="color: red;">https://example.org/?a=1&amp;b=2</a>',
    )
  })

  it('leaves the style attribute out when none is given', () => {
    expect(noteParagraphHtml(linkifyNoteText('https://example.org'))).toBe('<a href="https://example.org">https://example.org</a>')
  })
})
