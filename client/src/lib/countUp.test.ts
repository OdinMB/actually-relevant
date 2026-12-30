import { describe, it, expect } from 'vitest'
import { countAt } from './countUp'

describe('countAt', () => {
  it('starts at 0 and ends on the value', () => {
    expect(countAt(80213, 0)).toBe(0)
    expect(countAt(80213, 1)).toBe(80213)
  })

  it('slows into the value: more than half of it by halfway', () => {
    expect(countAt(100, 0.5)).toBe(88)
  })

  it('stays within 0 and the value outside the count’s time, and gives whole numbers', () => {
    expect(countAt(98, -1)).toBe(0)
    expect(countAt(98, 3)).toBe(98)
    expect(Number.isInteger(countAt(98, 0.37))).toBe(true)
  })
})
