/**
 * Share prefills for sites that cap a post's length (Bluesky's 300 graphemes, Reddit's 300-character
 * title). The AI note after the description is never cut: the description is shortened instead.
 * Lengths are measured in UTF-16 code units, never fewer than graphemes or characters, so a text that
 * fits here fits both sites.
 */

/** Bluesky's post limit, which counts the address in the text too. */
export const BLUESKY_TEXT_LIMIT = 300
/** Reddit's title limit; the address goes in its own field. */
export const REDDIT_TITLE_LIMIT = 300

const ELLIPSIS = '…'

// Intl.Segmenter is in every current browser but not in the client's TypeScript lib, so typed here
type GraphemeSegmenter = new (locales: undefined, options: { granularity: 'grapheme' }) => { segment(text: string): Iterable<{ segment: string }> }

/** The text's user-perceived characters; its code points where the browser has no Intl.Segmenter. */
function graphemes(text: string): string[] {
  const Segmenter = typeof Intl === 'undefined' ? undefined : (Intl as unknown as { Segmenter?: GraphemeSegmenter }).Segmenter
  if (typeof Segmenter === 'function') return Array.from(new Segmenter(undefined, { granularity: 'grapheme' }).segment(text), part => part.segment)
  return Array.from(text)
}

/**
 * "<description> <suffix>", the description cut at a word with an ellipsis where needed so the text
 * plus `reserved` (room the caller adds after it, such as " <url>") stays within `maxLength`. With no
 * room left for any of the description, the suffix alone.
 */
export function fitShareText(description: string, suffix: string, maxLength: number, reserved = 0): string {
  const whole = `${description} ${suffix}`
  if (whole.length + reserved <= maxLength) return whole

  const budget = maxLength - reserved - suffix.length - ' '.length - ELLIPSIS.length
  if (budget <= 0) return suffix

  const parts = graphemes(description)
  let kept = ''
  let used = 0
  for (; used < parts.length; used++) {
    const part = parts[used]!
    if (kept.length + part.length > budget) break
    kept += part
  }
  // Cut mid-word: go back to the last space, when there is one
  const nextIsSpace = /^\s/.test(parts[used] ?? ' ')
  const lastSpace = kept.lastIndexOf(' ')
  if (!nextIsSpace && lastSpace > 0) kept = kept.slice(0, lastSpace)
  kept = kept.trimEnd()

  return kept ? `${kept}${ELLIPSIS} ${suffix}` : suffix
}
