import { describe, it, expect } from 'vitest'
import { fitShareText } from './sharePrefill'

const SUFFIX = '(AI summary via Actually Relevant)'

describe('fitShareText', () => {
  it('keeps a text that fits whole', () => {
    expect(fitShareText('Short blurb.', SUFFIX, 300)).toBe(`Short blurb. ${SUFFIX}`)
  })

  it('cuts the description at a word with an ellipsis, so text and reserved room stay within the limit', () => {
    const text = fitShareText('one two three four five six seven', SUFFIX, 60, 10)
    expect(text).toBe(`one two three… ${SUFFIX}`)
    expect(text.length + 10).toBeLessThanOrEqual(60)
  })

  it('never splits a character made of several code units', () => {
    const text = fitShareText('🌍🌍🌍🌍🌍🌍🌍🌍🌍🌍', SUFFIX, SUFFIX.length + 1 + 7)
    expect(text).toBe(`🌍🌍🌍… ${SUFFIX}`)
  })

  it('leaves only the suffix when no room is left for the description', () => {
    expect(fitShareText('Some blurb', SUFFIX, SUFFIX.length + 2)).toBe(SUFFIX)
  })
})
