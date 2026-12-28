// @vitest-environment node
// Beside vite.config.ts, outside src/: the app's type-check (tsconfig.json, src only) leaves the build config out
import { describe, it, expect, vi } from 'vitest'
import type prerender from '@prerenderer/rollup-plugin'
import { SHELL_FILE } from './src/lib/buildOutputCheck'

type PrerenderOptions = NonNullable<Parameters<typeof prerender>[0]>

// The prerender plugin hides its options; capture what vite.config.ts passes it
const captured = vi.hoisted(() => ({ options: null as unknown }))
vi.mock('@prerenderer/rollup-plugin', () => ({
  default: (options: unknown) => {
    captured.options = options
    return { name: 'Prerender Plugin' }
  },
}))

const { default: config } = await import('./vite.config')
const options = captured.options as PrerenderOptions

const CANONICAL = '<link data-rh="true" rel="canonical" href="https://actuallyrelevant.news/about" />'
const page = (route: string) => ({ route, originalRoute: route, html: `<html><head>${CANONICAL}</head><body><div id="root"></div></body></html>` })

describe('vite.config.ts', () => {
  it("finishes each prerendered page with finishPrerenderedPage: the homepage's file loses its canonical, other pages keep theirs", async () => {
    const homepage = page('/')
    const about = page('/about')
    await options.postProcess?.(homepage, [homepage, about])
    await options.postProcess?.(about, [homepage, about])
    expect(homepage.html.startsWith('<!DOCTYPE html>')).toBe(true)
    expect(homepage.html).not.toContain('rel="canonical"')
    expect(about.html.startsWith('<!DOCTYPE html>')).toBe(true)
    expect(about.html).toContain(CANONICAL)
  })

  it('writes the app shell under the name the output check expects', () => {
    expect(`index${String(options.fallback)}.html`).toBe(SHELL_FILE)
  })

  it('checks the build output', () => {
    const names = (config.plugins ?? []).flat().map(plugin => (plugin && typeof plugin === 'object' && 'name' in plugin ? plugin.name : null))
    expect(names).toContain('build-output-check')
  })
})
