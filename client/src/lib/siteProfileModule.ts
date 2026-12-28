import { readFile } from 'node:fs/promises'
import type { Plugin } from 'vite'

/**
 * How the production build takes in shared/site-profile.json (`.context/site-profile.md`, "The
 * operator's details in the bundle"). Vite would inline the whole file as plain text, so the
 * operator's name, postal address and email would ship readable in the main bundle, the target of
 * every address scraper. This plugin hands the client a module instead in which every operator string
 * is built from its character codes at run time, `$comment` notes are left out, and so is `podcast`,
 * which only the server reads (its owner email is the operator's). The values the code sees are the
 * same; only the shipped text differs. Builds only: tests and the dev server read the file as it is.
 */

const VIRTUAL_PREFIX = '\0site-profile:'
const VIRTUAL_SUFFIX = '.mjs'
/** Character codes back to the string, at run time; a call the minifier does not fold. */
const DECODER = 'const fromCodes = codes => String.fromCharCode(...codes)'

type Json = string | number | boolean | null | Json[] | { [key: string]: Json }

/** A JS expression for `value`, each string within it written as character codes when `encode` is set. */
function literal(value: Json, encode: boolean): string {
  if (typeof value === 'string')
    return encode
      ? `fromCodes([${Array.from(value)
          .map(ch => ch.codePointAt(0))
          .join(',')}])`
      : JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(item => literal(item, encode)).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value).filter(([key]) => key !== '$comment')
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${literal(item, encode)}`).join(',')}}`
  }
  return JSON.stringify(value)
}

/** The ES module the client gets for the profile: comments and `podcast` left out, the operator encoded. */
export function siteProfileModule(profile: Record<string, Json>): string {
  const entries = Object.entries(profile).filter(([key]) => key !== '$comment' && key !== 'podcast')
  const body = entries.map(([key, value]) => `${JSON.stringify(key)}:${literal(value, key === 'operator')}`).join(',')
  return `${DECODER}\nexport default {${body}}\n`
}

/** The build plugin: shared/site-profile.json, imported from anywhere, becomes `siteProfileModule()`'s module. */
export function siteProfilePlugin(): Plugin {
  return {
    name: 'site-profile-private',
    apply: 'build',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (!source.endsWith('shared/site-profile.json')) return null
      const resolved = await this.resolve(source, importer, { skipSelf: true })
      // A module id, not a .json one, so that Vite's JSON plugin leaves it alone
      return resolved ? `${VIRTUAL_PREFIX}${resolved.id}${VIRTUAL_SUFFIX}` : null
    },
    async load(id) {
      if (!id.startsWith(VIRTUAL_PREFIX) || !id.endsWith(VIRTUAL_SUFFIX)) return null
      const file = id.slice(VIRTUAL_PREFIX.length, -VIRTUAL_SUFFIX.length)
      this.addWatchFile(file)
      return siteProfileModule(JSON.parse(await readFile(file, 'utf8')) as Record<string, Json>)
    },
  }
}
