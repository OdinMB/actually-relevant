// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { build, type Rollup } from 'vite'
import { describe, expect, it } from 'vitest'
import { siteProfileModule, siteProfilePlugin } from './siteProfileModule'

const CLIENT_ROOT = resolve(__dirname, '../..')
const profileText = readFileSync(resolve(CLIENT_ROOT, '../shared/site-profile.json'), 'utf8')
const profile = JSON.parse(profileText) as Record<string, unknown> & {
  operator: { name: string; email: string; postalAddress: string[]; editoriallyResponsible: { name: string; postalAddress: string[] } }
}

/** What must never ship as readable text: the operator's details and the file's notes. */
const PRIVATE = [
  profile.operator.name,
  profile.operator.email,
  ...profile.operator.postalAddress,
  profile.operator.editoriallyResponsible.name,
  ...profile.operator.editoriallyResponsible.postalAddress,
  ...[...profileText.matchAll(/"\$comment": "([^"]{0,40})/g)].map(m => m[1] as string),
]

/** The profile minus its notes, as the client should see it. */
const withoutComments = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(withoutComments)
    : value !== null && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value)
            .filter(([key]) => key !== '$comment')
            .map(([key, item]) => [key, withoutComments(item)]),
        )
      : value

/** The module's default export, evaluated. */
function evaluate(code: string): unknown {
  const context: { result?: unknown } = {}
  runInNewContext(code.replace('export default', 'result ='), context)
  return context.result
}

/** The siteProfile.ts module built for production, with or without the plugin: its shipped text. */
async function builtText(withPlugin: boolean): Promise<string> {
  const output = (await build({
    configFile: false,
    root: CLIENT_ROOT,
    logLevel: 'silent',
    plugins: withPlugin ? [siteProfilePlugin()] : [],
    build: { write: false, minify: true, lib: { entry: resolve(CLIENT_ROOT, 'src/siteProfile.ts'), formats: ['es'], fileName: 'profile' } },
  })) as Rollup.RollupOutput[]
  return output.flatMap(o => o.output.map(chunk => (chunk.type === 'chunk' ? chunk.code : String(chunk.source)))).join('\n')
}

describe('the site profile in the production bundle', () => {
  it('gives the client the same values, minus the notes and the server-only podcast', () => {
    const code = siteProfileModule(profile as Parameters<typeof siteProfileModule>[0])
    const { podcast: _podcast, ...clientPart } = withoutComments(profile) as Record<string, unknown>
    expect(evaluate(code)).toEqual(clientPart)
  })

  it("ships no operator detail and no note as readable text, where Vite's own JSON import would", async () => {
    expect(PRIVATE.length).toBeGreaterThan(5)
    const plain = await builtText(false)
    expect(PRIVATE.filter(text => plain.includes(text))).toEqual(PRIVATE)

    const shipped = await builtText(true)
    expect(PRIVATE.filter(text => shipped.includes(text))).toEqual([])
    expect(shipped).toContain(String(profile.name))
  }, 60_000)

  it('is a plugin of the client build', async () => {
    const config = readFileSync(resolve(CLIENT_ROOT, 'vite.config.ts'), 'utf8')
    expect(config).toMatch(/plugins:\s*\[[^\]]*siteProfilePlugin\(\)/)
  })
})
