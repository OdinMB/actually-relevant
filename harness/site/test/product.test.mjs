/**
 * The product code the harness uses loads under plain Node, the way the run loads it: type stripping
 * and Node's own resolver, no bundler. Every product value goes through `loadProduct` (lib/product.mjs),
 * the harness's own sources import no product file any other way, and a product file Node cannot load
 * fails with its name, the cause and what to do.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { harnessDir } from '../lib/paths.mjs'
import { importProductModule, loadProduct, ProductLoadError, readProductString } from '../lib/product.mjs'

/** run.mjs and every module under lib/ and support/, with their source. */
function harnessSources() {
  const files = [path.join(harnessDir, 'run.mjs')]
  for (const dir of ['lib', 'support']) {
    for (const name of fs.readdirSync(path.join(harnessDir, dir))) if (name.endsWith('.mjs')) files.push(path.join(harnessDir, dir, name))
  }
  return files.map(file => ({ file, source: fs.readFileSync(file, 'utf8') }))
}

/**
 * The relative specifiers a module loads at run time: its static imports and re-exports, and its
 * literal `import()` calls outside comments (a JSDoc type import loads nothing).
 */
function runtimeSpecifiers(source) {
  const statics = [...source.matchAll(/^(?:import|export)\b[^;'"]*?\bfrom\s*['"]([^'"]+)['"]/gm), ...source.matchAll(/^import\s*['"]([^'"]+)['"]/gm)]
  const code = source
    .split('\n')
    .filter(line => !/^\s*(\*|\/\/|\/\*)/.test(line))
    .join('\n')
  const dynamics = [...code.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)]
  return [...statics, ...dynamics].map(m => m[1]).filter(specifier => specifier.startsWith('.'))
}

test("the harness's own modules load no product file directly: lib/product.mjs is the one way in", () => {
  const direct = []
  const doors = []
  for (const { file, source } of harnessSources()) {
    for (const specifier of runtimeSpecifiers(source)) {
      const resolved = path.resolve(path.dirname(file), specifier)
      if (path.relative(harnessDir, resolved).startsWith('..')) direct.push(`${path.relative(harnessDir, file)} imports ${specifier}`)
    }
    if (path.basename(file) !== 'product.mjs' && /\b(?:importProductModule|readProductString)\(/.test(source)) doors.push(path.relative(harnessDir, file))
  }
  assert.deepEqual(direct, [], 'load product code through loadProduct (lib/product.mjs), which fails with a clear message when Node cannot load it')
  assert.deepEqual(doors, [], 'name every product file in loadProduct, which the next test loads')
})

test('every product value the harness uses loads under plain Node', async () => {
  const product = await loadProduct()
  assert.equal(product.routeFallbackAttr, 'data-route-fallback')
  assert.equal(typeof product.copy.NEWSLETTER_TOP_LABEL.text, 'string')
  assert.equal(typeof product.copy.PODCAST_OPENER, 'string')
  assert.equal(typeof product.compactTimeline, 'function')
})

/** A scratch product tree under the system temp folder, removed after the test. */
function scratchRoot(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'site-harness-product-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.writeFileSync(path.join(root, 'package.json'), '{ "type": "module" }\n')
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
    fs.writeFileSync(path.join(root, name), text)
  }
  return root
}

test('a product module whose own import Node cannot resolve fails with its name, the cause and what to do', async t => {
  const root = scratchRoot(t, {
    'src/flag.ts': "export const FLAG: string = 'x'\n",
    // As the client writes its imports for Vite: no extension
    'src/uses-flag.ts': "import { FLAG } from './flag'\nexport const ATTR = `data-${FLAG}`\n",
    'src/leaf.ts': "export const LEAF: string = 'leaf'\n",
  })
  assert.equal((await importProductModule('src/leaf.ts', { root })).LEAF, 'leaf')
  await assert.rejects(importProductModule('src/uses-flag.ts', { root }), err => {
    assert.ok(err instanceof ProductLoadError)
    assert.match(err.message, /^cannot load src\/uses-flag\.ts under plain Node \(ERR_MODULE_NOT_FOUND: /)
    assert.match(err.message, /harness\/site\/lib\/product\.mjs/)
    return true
  })
})

test('a constant is read from the source as a plain string, or refused with the file and its name', t => {
  const root = scratchRoot(t, {
    'src/attrs.ts': [
      "import { other } from './other'",
      "export const PLAIN = 'data-plain'",
      'export const TYPED: string = "data-typed";',
      'export const BUILT = `data-${other}`',
      '',
    ].join('\n'),
  })
  assert.equal(readProductString('src/attrs.ts', 'PLAIN', { root }), 'data-plain')
  assert.equal(readProductString('src/attrs.ts', 'TYPED', { root }), 'data-typed')
  for (const name of ['BUILT', 'MISSING']) {
    assert.throws(
      () => readProductString('src/attrs.ts', name, { root }),
      err => err instanceof ProductLoadError && err.message.startsWith(`src/attrs.ts no longer declares ${name} as a plain string`),
    )
  }
  assert.throws(() => readProductString('src/gone.ts', 'PLAIN', { root }), err => err instanceof ProductLoadError && /^cannot read src\/gone\.ts/.test(err.message))
})
