import { describe, it, expect } from 'vitest'
import { SITE_NAME } from '../../config'
import { DAY_YEAR, MONTH_YEAR, SHORT_DAY, SHORT_MONTH, siteDate } from '../../test/siteDates'
import { cardMeta, countLine, newCount, newLine, overviewHead, OVERVIEW_LABEL_TEXT, roleLine, shortDay, statusLine } from './overviewCopy'

const head = { status: 'open' as const, since: '2026-03-04T08:00:00.000Z', closedAt: null, closedReason: null, lastEntryAt: '2026-11-18T08:00:00.000Z' }

describe('statusLine', () => {
  it('says since when an open ongoing story was founded', () => {
    expect(statusLine(head)).toBe(`Ongoing story · since ${siteDate('2026-03-04', MONTH_YEAR)}`)
  })

  it('says when a quiet one last had a story, and when one an editor closed ended', () => {
    expect(statusLine({ ...head, status: 'quiet' })).toBe(`No new reporting since ${siteDate('2026-11-18', DAY_YEAR)}`)
    expect(statusLine({ ...head, status: 'closed', closedReason: 'editor', closedAt: '2026-11-19T10:00:00.000Z' })).toBe(
      `Ended ${siteDate('2026-11-19', DAY_YEAR)}`,
    )
  })

  it('reads a faded one as a quiet one, by its last story, not the day it faded', () => {
    expect(statusLine({ ...head, status: 'closed', closedReason: 'faded', closedAt: '2027-03-18T03:00:00.000Z' })).toBe(
      `No new reporting since ${siteDate('2026-11-18', DAY_YEAR)}`,
    )
  })
})

describe('countLine', () => {
  it('counts the stories and names the last change', () => {
    expect(countLine({ stories: 12, lastChange: '2026-11-18T08:00:00.000Z' })).toBe(`12 stories · last change ${siteDate('2026-11-18', DAY_YEAR)}`)
    expect(countLine({ stories: 1, lastChange: '2026-11-18T08:00:00.000Z' })).toBe(`1 story · last change ${siteDate('2026-11-18', DAY_YEAR)}`)
  })
})

describe('the card lines', () => {
  const card = { closedReason: null, closedAt: null }

  it("writes a leader's line after its count of new stories", () => {
    expect(newCount(20)).toBe('20 new')
    expect(newLine({ stories: 92, since: '2026-05-17T08:00:00.000Z' })).toBe(`in 6 weeks · 92 stories since ${siteDate('2026-05-17', SHORT_MONTH)}`)
  })

  it("names an open development's latest story, and since when one that is not open is quiet", () => {
    expect(cardMeta({ ...card, stories: 4, status: 'open', lastEntryAt: '2026-11-14T08:00:00.000Z' })).toBe(
      `4 stories · latest ${siteDate('2026-11-14', SHORT_DAY)}`,
    )
    expect(cardMeta({ ...card, stories: 1, status: 'quiet', lastEntryAt: '2026-08-02T08:00:00.000Z' })).toBe(
      `1 story · quiet since ${siteDate('2026-08-02', SHORT_DAY)}`,
    )
    expect(cardMeta({ ...card, stories: 3, status: 'closed', closedReason: 'faded', closedAt: '2026-10-30T03:00:00.000Z', lastEntryAt: null })).toBe(
      '3 stories',
    )
  })

  it('reads a faded development as a quiet one, and says when one an editor closed ended', () => {
    const closed = { ...card, stories: 5, status: 'closed' as const, lastEntryAt: '2026-08-02T08:00:00.000Z' }
    expect(cardMeta({ ...closed, closedReason: 'faded', closedAt: '2026-10-30T03:00:00.000Z' })).toBe(
      `5 stories · quiet since ${siteDate('2026-08-02', SHORT_DAY)}`,
    )
    expect(cardMeta({ ...closed, closedReason: 'editor', closedAt: '2026-09-14T10:00:00.000Z' })).toBe(`5 stories · ended ${siteDate('2026-09-14', SHORT_DAY)}`)
    expect(cardMeta({ ...closed, closedReason: 'editor', closedAt: null })).toBe(`5 stories · last story ${siteDate('2026-08-02', SHORT_DAY)}`)
  })

  it('writes a short day by UTC', () => {
    expect(shortDay('2026-11-30T23:30:00.000Z')).toBe(siteDate('2026-11-30', SHORT_DAY))
  })
})

describe('roleLine', () => {
  it("names a turning point's kind, and nothing for a routine story", () => {
    expect(roleLine({ role: 'turning_point', roleKind: 'deescalation' })).toBe('Turning point · de-escalation')
    expect(roleLine({ role: 'turning_point', roleKind: 'a-kind-added-later' })).toBe('Turning point')
    expect(roleLine({ role: 'routine', roleKind: null })).toBeNull()
  })
})

describe('overviewHead', () => {
  it("writes the server's link-preview title and description, the owner's AI label last", () => {
    // The label's wording, as server/src/lib/aiLabelCopy.ts holds it (OVERVIEW_AI_LABEL)
    expect(OVERVIEW_LABEL_TEXT).toBe('Timeline by AI, from our stories.')
    expect(overviewHead({ title: 'Ebola in Ituri', stories: 3, since: '2026-10-01T08:00:00.000Z' })).toEqual({
      title: `Ebola in Ituri: ongoing story - ${SITE_NAME}`,
      description: `3 stories since ${siteDate('2026-10-01', MONTH_YEAR)}, followed as one ongoing story. Timeline by AI, from our stories.`,
    })
  })
})
