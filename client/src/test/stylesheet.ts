import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * The site's stylesheet (`src/index.css`) as written, read from disk: under Vitest a CSS import is an
 * empty string, `?raw` and `import.meta.glob` included, since its `css` option leaves CSS out.
 */
export const STYLESHEET = readFileSync(resolve(__dirname, '../index.css'), 'utf8')

/** The declarations of the stylesheet's rule for exactly this selector, up to its closing brace. */
export function ruleFor(selector: string): string {
  const start = STYLESHEET.indexOf(`${selector} {`)
  if (start === -1) throw new Error(`no rule for ${selector}`)
  return STYLESHEET.slice(start, STYLESHEET.indexOf('}', start))
}

/** The whole of the block an at-rule opens (`@media (…)`), nested rules included, up to its closing brace. */
export function blockFor(atRule: string): string {
  const start = STYLESHEET.indexOf(`${atRule} {`)
  if (start === -1) throw new Error(`no block for ${atRule}`)
  let depth = 0
  for (let i = STYLESHEET.indexOf('{', start); i < STYLESHEET.length; i++) {
    if (STYLESHEET[i] === '{') depth++
    if (STYLESHEET[i] === '}' && --depth === 0) return STYLESHEET.slice(start, i + 1)
  }
  throw new Error(`the block for ${atRule} never closes`)
}

/** How many blocks are open at this offset: 0 at the top level, outside any `@layer` or `@media`. */
export function depthAt(offset: number): number {
  const before = STYLESHEET.slice(0, offset)
  return before.split('{').length - before.split('}').length
}
