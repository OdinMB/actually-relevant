import { describe, it, expect, vi } from 'vitest'

vi.mock('../lib/prisma.js', () => ({ default: {} }))

const { goodNewsThresholds } = await import('./noticeGoodNews.js')

describe('goodNewsThresholds', () => {
  it('lists the early pings, then 1, 2.5 and 5 times each power of ten, up to the total', () => {
    expect(goodNewsThresholds(3, 10)).toEqual([1, 2, 3])
    expect(goodNewsThresholds(1200, 10)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 25, 50, 100, 250, 500, 1000])
    expect(goodNewsThresholds(30, 3)).toEqual([1, 2, 3, 10, 25])
    expect(goodNewsThresholds(0, 10)).toEqual([])
  })
})
