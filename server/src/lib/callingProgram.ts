/**
 * The name of the program behind a request, from its user agent: `python-requests`, `GPTBot`, `curl`.
 * Never the user agent itself, whose version and device details can single a person out. Browsers are
 * all `browser`.
 */

/** A product name: starts with a letter, then letters, digits, `.`, `_` or `-`; so never an email address. */
const PRODUCT = /^([A-Za-z][\w.-]{0,39})(?=[/\s;(]|$)/
/** A crawler naming itself inside a browser-like user agent: `… (compatible; GPTBot/1.1; …)`. */
const CRAWLER = /\b([A-Za-z][\w-]{0,30}(?:bot|crawler|spider)[\w-]{0,8})\b/i

export function callingProgram(userAgent: string | undefined): string {
  const text = userAgent?.trim().slice(0, 500)
  if (!text) return 'unnamed'
  const product = PRODUCT.exec(text)?.[1]
  if (!product) return 'other'
  if (product.toLowerCase() !== 'mozilla') return product
  return CRAWLER.exec(text)?.[1] ?? 'browser'
}
