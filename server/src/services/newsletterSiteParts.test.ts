import { describe, expect, it } from 'vitest'
import { slugPrefixOf } from './newsletterEdition.js'
import { colorStripCells } from './newsletterSiteParts.js'

describe("the newsletter's parts from the site profile", () => {
  it('gives each topic an equal share of the color strip, however many there are', () => {
    expect(colorStripCells(['#fbbf24', '#2dd4bf', '#f87171', '#818cf8']).match(/width: 25%/g)).toHaveLength(4)
    const three = colorStripCells(['#2dd4bf', '#f87171', '#fbbf24'])
    expect(three.match(/width: 33\.33%/g)).toHaveLength(3)
    expect(three.indexOf('#2dd4bf')).toBeLessThan(three.indexOf('#fbbf24'))
  })

  it("starts the uplifting edition's issue slugs with its name as a slug", () => {
    expect(slugPrefixOf('Actually Uplifting')).toBe('actually-uplifting-')
    expect(slugPrefixOf('Civic Bright Side!')).toBe('civic-bright-side-')
  })
})
