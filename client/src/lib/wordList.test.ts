import { describe, expect, it } from 'vitest'
import { countInWords, listInWords } from './wordList'

describe('listInWords', () => {
  it('joins items as an English list, with a serial comma from three items on', () => {
    expect(listInWords(['A'])).toBe('A')
    expect(listInWords(['A', 'B'])).toBe('A and B')
    expect(listInWords(['Human Development', 'Planet & Climate', 'Existential Threats', 'Science & Technology'])).toBe(
      'Human Development, Planet & Climate, Existential Threats, and Science & Technology',
    )
    expect(listInWords([])).toBe('')
  })
})

describe('countInWords', () => {
  it('spells out one to ten, capitalized, and writes larger numbers as digits', () => {
    expect(countInWords(4)).toBe('Four')
    expect(countInWords(1)).toBe('One')
    expect(countInWords(10)).toBe('Ten')
    expect(countInWords(12)).toBe('12')
  })
})
