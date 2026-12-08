/**
 * The product code the harness uses, and the one way it loads it. Plain Node runs a product
 * TypeScript file by stripping its types, but resolves that file's own imports exactly as written,
 * and the product writes them for Vite and tsc (`./prerenderFlag` or `../config.js` for a `.ts`
 * file), which Node cannot find. So the harness imports only product modules that import nothing at
 * run time, and reads a constant of any other module from its source. A product file that stops
 * loading fails here with its name, the cause and what to do, instead of an import error deep in the
 * module graph. `test/product.test.mjs` loads everything `loadProduct` names, and fails when a
 * harness module reaches product code any other way.
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { repoRoot } from './paths.mjs'

/** A product file the harness could not load. */
export class ProductLoadError extends Error {
  constructor(message, options) {
    super(message, options)
    this.name = 'ProductLoadError'
  }
}

const REMEDY =
  'Fix it in the harness (harness/site/lib/product.mjs), not in the product: read the value from the source (readProductString), or import a module that imports nothing at run time.'

function firstLine(err) {
  return (err instanceof Error ? err.message : String(err)).split('\n')[0]
}

/**
 * Imports a product module, named by its path from the repository root (`server/src/lib/aiLabelCopy.ts`),
 * under plain Node. A module whose imports are all type-only loads (they are stripped); any other
 * import is resolved as written and, written for a bundler, fails.
 */
export async function importProductModule(relPath, { root = repoRoot } = {}) {
  try {
    return await import(pathToFileURL(path.join(root, relPath)).href)
  } catch (err) {
    const code = err && typeof err === 'object' && 'code' in err ? `${err.code}: ` : ''
    throw new ProductLoadError(`cannot load ${relPath} under plain Node (${code}${firstLine(err)}). ${REMEDY}`, { cause: err })
  }
}

/**
 * Reads `export const <name> = '<text>'` (a type annotation of `string` allowed) from a product
 * source file without importing it, so none of the module's own imports load. Refuses anything but a
 * plain string literal.
 */
export function readProductString(relPath, name, { root = repoRoot } = {}) {
  if (!/^[A-Za-z_$][\w$]*$/.test(name)) throw new TypeError(`not a constant's name: ${name}`)
  let source
  try {
    source = fs.readFileSync(path.join(root, relPath), 'utf8')
  } catch (err) {
    throw new ProductLoadError(`cannot read ${relPath} (${firstLine(err)}). ${REMEDY}`, { cause: err })
  }
  const declaration = new RegExp(`^export const ${name.replace(/\$/g, '\\$')}(?:\\s*:\\s*string)?\\s*=\\s*(['"])([^'"\\\\\\n]*)\\1\\s*;?\\s*$`, 'm')
  const match = declaration.exec(source)
  if (!match) throw new ProductLoadError(`${relPath} no longer declares ${name} as a plain string (export const ${name} = '…'), which the harness reads from it. ${REMEDY}`)
  return match[2]
}

/**
 * Every product value the harness uses: loaded once by the run (`child.mjs`), by `--list-routes` and
 * by the tests, and handed to what needs it.
 */
export async function loadProduct({ root = repoRoot } = {}) {
  const [copy, compact] = await Promise.all([
    importProductModule('server/src/lib/aiLabelCopy.ts', { root }),
    importProductModule('server/src/services/overviewCompact.ts', { root }),
  ])
  return {
    /** The client's marker on a page chunk's loading fallback, which a step waits to see gone (`settle` in browser.mjs). */
    routeFallbackAttr: readProductString('client/src/lib/renderComplete.ts', 'ROUTE_FALLBACK_ATTR', { root }),
    /** The server's approved AI wording (newsletter label, podcast lines), so the pages show it rather than a copy. */
    copy,
    /** The server's choice of a story page's timeline rows (`overviewCompact.ts`, pure), so the fixture box holds what production's would. */
    compactTimeline: compact.compactTimeline,
  }
}
