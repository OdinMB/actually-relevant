import { describe, it, expect, vi } from 'vitest'
import type { Rollup } from 'vite'
import { buildOutputCheck, checkBuildOutput, SHELL_FILE } from './buildOutputCheck'

const API = 'https://api.example.org'
const SHELL = '<!DOCTYPE html><html><head><title>Actually Relevant</title></head><body><div id="root"></div></body></html>'
const HOMEPAGE = `<!DOCTYPE html><html><head><title>Actually Relevant</title><link rel="preload" href="${API}/api/homepage" as="fetch" crossorigin />
</head><body><div id="root"><main><h1>Today</h1></main></div></body></html>`

describe('checkBuildOutput', () => {
  it('passes the shell with an empty root and a homepage with no canonical and its preload', () => {
    expect(checkBuildOutput({ homepage: HOMEPAGE, shell: SHELL }, API)).toEqual({ errors: [], warnings: [] })
  })

  it('fails without the app shell, which the backend serves the link-preview pages in', () => {
    const { errors } = checkBuildOutput({ homepage: HOMEPAGE }, API)
    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain(SHELL_FILE)
  })

  it("fails when the shell's root holds anything", () => {
    for (const shell of [SHELL.replace('<div id="root"></div>', '<div id="root"><main>Today</main></div>'), SHELL.replace('<div id="root"></div>', '')]) {
      const { errors } = checkBuildOutput({ homepage: HOMEPAGE, shell }, API)
      expect(errors).toHaveLength(1)
      expect(errors[0]).toContain('#root')
    }
  })

  it("accepts whitespace inside the shell's root", () => {
    expect(checkBuildOutput({ homepage: HOMEPAGE, shell: SHELL.replace('<div id="root"></div>', '<div id="root">\n  </div>') }, API).errors).toEqual([])
  })

  it("fails when the homepage's file names a canonical, which the catch-all would serve at other addresses", () => {
    for (const canonical of [
      '<link rel="canonical" href="https://actuallyrelevant.news/" />',
      '<link data-rh="true" href="https://actuallyrelevant.news/" rel="CANONICAL">',
    ]) {
      const { errors } = checkBuildOutput({ homepage: HOMEPAGE.replace('</head>', `${canonical}</head>`), shell: SHELL }, API)
      expect(errors).toHaveLength(1)
      expect(errors[0]).toContain('canonical')
    }
  })

  it("fails without the homepage's file", () => {
    expect(checkBuildOutput({ shell: SHELL }, API).errors).toHaveLength(1)
  })

  it('warns, without failing, when a build against the API left out the homepage preload', () => {
    const { errors, warnings } = checkBuildOutput({ homepage: HOMEPAGE.replace(/<link rel="preload"[^>]*>/, ''), shell: SHELL }, API)
    expect(errors).toEqual([])
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('/api/homepage')
  })

  it('expects no preload from a build without an API address (CI)', () => {
    expect(checkBuildOutput({ homepage: HOMEPAGE.replace(/<link rel="preload"[^>]*>/, ''), shell: SHELL }, undefined)).toEqual({ errors: [], warnings: [] })
  })
})

describe('buildOutputCheck, the plugin', () => {
  const asset = (fileName: string, source: string | Uint8Array) => ({
    type: 'asset',
    fileName,
    source,
    name: undefined,
    names: [],
    originalFileName: null,
    originalFileNames: [],
    needsCodeReference: false,
  })
  const run = (bundle: Record<string, ReturnType<typeof asset>>) => {
    const context = {
      warn: vi.fn(),
      error: vi.fn((message: string) => {
        throw new Error(message)
      }),
    }
    const plugin = buildOutputCheck(API)
    const hook = plugin.writeBundle
    if (typeof hook !== 'function') throw new Error('the plugin has no writeBundle hook')
    const call = () => hook.call(context as unknown as Rollup.PluginContext, {} as Rollup.NormalizedOutputOptions, bundle as unknown as Rollup.OutputBundle)
    return { context, call }
  }

  it('checks the files as written, failing the build on an error', () => {
    const { context, call } = run({
      'index.html': asset('index.html', HOMEPAGE.replace('</head>', '<link rel="canonical" href="/" /></head>')),
      [SHELL_FILE]: asset(SHELL_FILE, SHELL),
    })
    expect(call).toThrow(/canonical/)
    expect(context.error).toHaveBeenCalledOnce()
  })

  it('reads files given as bytes and passes a sound build, passing warnings on', () => {
    const bytes = (text: string) => new TextEncoder().encode(text)
    const { context, call } = run({
      'index.html': asset('index.html', bytes(HOMEPAGE.replace(/<link rel="preload"[^>]*>/, ''))),
      [SHELL_FILE]: asset(SHELL_FILE, bytes(SHELL)),
    })
    expect(call).not.toThrow()
    expect(context.warn).toHaveBeenCalledOnce()
    expect(context.error).not.toHaveBeenCalled()
  })

  it('runs in builds only', () => {
    expect(buildOutputCheck(API).apply).toBe('build')
  })
})
