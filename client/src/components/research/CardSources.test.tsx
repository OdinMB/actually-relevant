import { describe, expect, it } from 'vitest'
import { fitsInline, moreSourcesName } from './CardSources'

describe('fitsInline', () => {
  it('keeps the group beside the outlet and date while the separator and the link fit there', () => {
    expect(fitsInline(400, 200, 184)).toBe(true)
    expect(fitsInline(400, 200, 185)).toBe(false)
  })

  it('stays inline before anything is laid out', () => {
    expect(fitsInline(0, 0, 0)).toBe(true)
  })
})

describe('moreSourcesName', () => {
  it('starts with the visible text, then names the outlets and the rest', () => {
    expect(
      moreSourcesName({
        count: 2,
        outlets: [
          { name: 'DW', host: null, url: null },
          { name: 'BBC', host: null, url: null },
        ],
      }),
    ).toBe('+2 sources: DW, BBC, see the list')
  })
})
