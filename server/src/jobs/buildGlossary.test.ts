import { describe, expect, it } from 'vitest'
import { glossarySummary, type GlossaryTally } from './buildGlossary.js'

const tally = (over: Partial<GlossaryTally> = {}): GlossaryTally => ({
  named: 0,
  namingFailed: 0,
  grouped: 0,
  mergeFailed: 0,
  written: 0,
  tooFew: 0,
  entriesFailed: 0,
  dueLeft: 0,
  placed: 0,
  helps: 0,
  placementFailed: 0,
  retired: 0,
  storiesLeft: 0,
  namingCalls: 0,
  mergeCalls: 0,
  sentencesDrafted: 0,
  sentencesDropped: 0,
  ...over,
})

describe('glossarySummary', () => {
  it('says what a quiet run did', () => {
    expect(glossarySummary(tally())).toBe('Named 0 stories; 0 entries written; 0 stories judged, 0 entries placed')
  })

  it('names entries too short to show, retirements, what is left and the failed calls', () => {
    expect(
      glossarySummary(
        tally({ named: 12, written: 3, tooFew: 1, placed: 9, helps: 4, retired: 1, dueLeft: 2, storiesLeft: 5, namingFailed: 1, placementFailed: 1 }),
      ),
    ).toBe(
      'Named 12 stories; 3 entries written (1 too short to show); 9 stories judged, 4 entries placed; 1 entry retired; 2 entries left for the next run; 5 stories left to judge; 2 calls failed (tried again next run)',
    )
  })
})
