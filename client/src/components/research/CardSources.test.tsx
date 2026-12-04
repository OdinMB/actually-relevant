import { describe, expect, it } from 'vitest'
import { fitsInline, moreSourcesName, sourcesPlan } from './CardSources'

describe('fitsInline', () => {
  it('keeps the group beside the outlet and date while the separator and the link fit there', () => {
    expect(fitsInline(400, 200, 184)).toBe(true)
    expect(fitsInline(400, 200, 185)).toBe(false)
  })

  it('stays inline before anything is laid out', () => {
    expect(fitsInline(0, 0, 0)).toBe(true)
  })
})

const outlets = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `Outlet ${i + 1}`, host: null, url: null }))

describe('sourcesPlan', () => {
  it('shows an icon for every outlet while "+N other sources" would be wider than the icons it replaces', () => {
    for (const n of [2, 3, 4, 8]) {
      const plan = sourcesPlan({ count: n, outlets: outlets(n) }, true)
      expect(plan).toEqual({ shown: outlets(n), text: null })
    }
  })

  it('folds the tail once the text is narrower than its icons', () => {
    expect(sourcesPlan({ count: 9, outlets: outlets(9) }, true)).toEqual({ shown: outlets(3), text: '+6 other sources' })
  })

  it('always folds outlets the summary does not name (a summary stored with the first three only)', () => {
    expect(sourcesPlan({ count: 4, outlets: outlets(3) }, true)).toEqual({ shown: outlets(3), text: '+1 other source' })
  })

  it('shows the count alone without icons', () => {
    expect(sourcesPlan({ count: 4, outlets: outlets(4) }, false)).toEqual({ shown: [], text: '+4 sources' })
  })
})

describe('moreSourcesName', () => {
  it('names the outlets after a count when only icons show', () => {
    expect(moreSourcesName({ count: 2, outlets: outlets(2) }, null)).toBe('2 more sources: Outlet 1, Outlet 2, see the list')
  })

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
