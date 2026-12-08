import { describe, it, expect, vi, afterEach } from 'vitest'
import { blockFor, depthAt, STYLESHEET } from '../test/stylesheet'
import { scrollBehavior } from './motion'

/** A `matchMedia` that answers `reduce` as given and records the queries it was asked. */
function stubReducedMotion(reduce: boolean) {
  const matchMedia = vi.fn((query: string) => ({ matches: reduce && query === '(prefers-reduced-motion: reduce)', media: query }))
  vi.stubGlobal('matchMedia', matchMedia)
  return matchMedia
}

afterEach(() => vi.unstubAllGlobals())

describe('scrollBehavior', () => {
  it('scrolls smoothly for a reader who has not asked for less motion', () => {
    stubReducedMotion(false)
    expect(scrollBehavior()).toBe('smooth')
  })

  it('jumps at once for a reader whose system asks for less motion (WCAG 2.3.3)', () => {
    const matchMedia = stubReducedMotion(true)
    expect(scrollBehavior()).toBe('auto')
    expect(matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)')
  })

  it('scrolls smoothly where the browser cannot say (no matchMedia)', () => {
    vi.stubGlobal('matchMedia', undefined)
    expect(scrollBehavior()).toBe('smooth')
  })
})

describe('the stylesheet under reduced motion', () => {
  const REDUCE = '@media (prefers-reduced-motion: reduce)'

  it('stops the pulsing skeletons and the spinning icons', () => {
    expect(blockFor(REDUCE)).toMatch(/\.animate-pulse,\s*\.animate-spin\s*\{\s*animation: none;\s*\}/)
  })

  it('turns smooth scrolling off on every element, a scroll-smooth class included', () => {
    expect(blockFor(REDUCE)).toMatch(/\*\s*\{\s*scroll-behavior: auto !important;\s*\}/)
  })

  it('stands at the top level, after the utilities it overrides, so it wins over them', () => {
    const block = STYLESHEET.indexOf(`${REDUCE} {`)
    expect(block).toBeGreaterThan(STYLESHEET.indexOf('@tailwind utilities;'))
    // Inside an `@layer` Tailwind would move it ahead of the utilities, where `.animate-spin` wins
    expect(depthAt(block)).toBe(0)
  })
})
