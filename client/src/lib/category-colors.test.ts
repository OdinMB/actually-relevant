import { describe, it, expect } from 'vitest'
import { getCategoryColor, sectionColor, sectionSlugOf } from './category-colors'
import { contrastRatio } from '../test/contrast'

const SLUGS = ['human-development', 'planet-climate', 'existential-threats', 'science-technology', 'general-news']

describe('category colors', () => {
  it.each(SLUGS)('%s: has a text shade of its hue that reaches 4.5:1 on white', slug => {
    expect(contrastRatio(getCategoryColor(slug).textHex, '#ffffff')).toBeGreaterThanOrEqual(4.5)
  })
})

describe('sectionSlugOf / sectionColor', () => {
  const subArea = { slug: 'artificial-intelligence', parent: { slug: 'existential-threats' } }

  it("gives a sub-area its parent's slug and color", () => {
    expect(sectionSlugOf(subArea)).toBe('existential-threats')
    expect(sectionColor(subArea)).toBe(getCategoryColor('existential-threats'))
  })

  it('gives a top-level issue its own, and no issue the general color', () => {
    expect(sectionSlugOf({ slug: 'planet-climate', parent: null })).toBe('planet-climate')
    expect(sectionSlugOf({ slug: 'planet-climate' })).toBe('planet-climate')
    expect(sectionSlugOf(null)).toBe('general-news')
    expect(sectionColor(undefined)).toBe(getCategoryColor('general-news'))
  })
})
