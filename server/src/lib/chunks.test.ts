import { describe, expect, it } from 'vitest'
import { chunks } from './chunks.js'

describe('chunks', () => {
  it('cuts a list into runs of the size in order, the last one shorter', () => {
    expect(chunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(chunks([1, 2, 3, 4], 2)).toEqual([
      [1, 2],
      [3, 4],
    ])
  })

  it('gives none for an empty list, and one run for a list no longer than the size', () => {
    expect(chunks([], 3)).toEqual([])
    expect(chunks(['a', 'b'], 3)).toEqual([['a', 'b']])
  })
})
