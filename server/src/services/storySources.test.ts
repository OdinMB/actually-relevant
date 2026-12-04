import { describe, expect, it } from 'vitest'
import { Prisma } from '@prisma/client'
import { basedOnLine, foundOnWithSources, rssSourcesLine, servedSources, sourceSummaryColumn, sourceSummaryOf } from './storySources.js'
import type { ResearchedSource } from './researchedStory.js'

const source = (over: Partial<ResearchedSource> & Pick<ResearchedSource, 'id' | 'outlet'>): ResearchedSource => ({
  origin: 'source',
  host: null,
  url: null,
  title: 'A headline',
  date: null,
  country: null,
  kind: 'news-report',
  storyId: null,
  slug: null,
  ...over,
})

const original = source({ id: 'S0', origin: 'original', outlet: 'Daily Maverick', host: 'dailymaverick.co.za', url: 'https://www.dailymaverick.co.za/a' })
const dw = source({ id: 'S1', outlet: 'DW', host: 'dw.com', url: 'https://www.dw.com/x' })
const bbc = source({ id: 'S2', outlet: 'BBC', host: 'bbc.co.uk', url: 'https://www.bbc.co.uk/y' })
const pbs = source({ id: 'S3', outlet: 'PBS', host: 'pbs.org', url: 'https://www.pbs.org/z' })
const unaids = source({ id: 'S4', outlet: 'UNAIDS', host: 'unaids.org', url: 'https://www.unaids.org/w' })
const earlier = source({ id: 'E1', origin: 'earlier', outlet: 'Actually Relevant', title: 'Our earlier story', storyId: 'story-9', slug: 'earlier' })

describe('sourceSummaryOf', () => {
  it('counts the outside sources besides the original and keeps every one with its address, in order', () => {
    expect(sourceSummaryOf({ sources: [original, dw, bbc, pbs, unaids, earlier] })).toEqual({
      count: 4,
      outlets: [
        { name: 'DW', host: 'dw.com', url: 'https://www.dw.com/x' },
        { name: 'BBC', host: 'bbc.co.uk', url: 'https://www.bbc.co.uk/y' },
        { name: 'PBS', host: 'pbs.org', url: 'https://www.pbs.org/z' },
        { name: 'UNAIDS', host: 'unaids.org', url: 'https://www.unaids.org/w' },
      ],
    })
  })

  it('never counts our own earlier stories', () => {
    expect(sourceSummaryOf({ sources: [original, earlier] })).toEqual({ count: 0, outlets: [] })
  })

  it("does not repeat the original's outlet, by host or by name", () => {
    const sameHost = source({ id: 'S1', outlet: 'Maverick Citizen', host: 'dailymaverick.co.za', url: 'https://dailymaverick.co.za/b' })
    const sameName = source({ id: 'S2', outlet: 'daily maverick', host: 'other.example', url: 'https://other.example/c' })
    expect(sourceSummaryOf({ sources: [original, sameHost, sameName, dw] }).count).toBe(1)
  })

  it('counts an outlet once, whatever how many of its articles research cites', () => {
    const dw2 = source({ id: 'S5', outlet: 'Deutsche Welle', host: 'www.dw.com', url: 'https://www.dw.com/other' })
    const bbc2 = source({ id: 'S6', outlet: 'BBC', host: 'bbc.com', url: 'https://www.bbc.com/news' })
    expect(sourceSummaryOf({ sources: [original, dw, dw2, bbc, bbc2] }).count).toBe(2)
  })

  it('counts a source without an address by its name', () => {
    const noHost = source({ id: 'S1', outlet: 'Frontline' })
    expect(sourceSummaryOf({ sources: [original, noHost, dw] })).toEqual({
      count: 2,
      outlets: [
        { name: 'Frontline', host: null, url: null },
        { name: 'DW', host: 'dw.com', url: 'https://www.dw.com/x' },
      ],
    })
  })
})

describe('sourceSummaryColumn', () => {
  it('is the summary of a stored version, and empty with none', () => {
    expect(sourceSummaryColumn({ paragraphs: [], sources: [original, dw] })).toEqual({
      count: 1,
      outlets: [{ name: 'DW', host: 'dw.com', url: 'https://www.dw.com/x' }],
    })
    expect(sourceSummaryColumn(Prisma.DbNull)).toBe(Prisma.DbNull)
    expect(sourceSummaryColumn(null)).toBe(Prisma.DbNull)
    expect(sourceSummaryColumn({ paragraphs: [] })).toBe(Prisma.DbNull)
  })
})

describe('servedSources', () => {
  const stored = sourceSummaryOf({ sources: [original, dw, bbc, pbs, unaids] })

  it('serves the summary only with at least two outside sources besides the original', () => {
    expect(servedSources(stored)).toEqual(stored)
    expect(servedSources(sourceSummaryOf({ sources: [original, dw] }))).toBeNull()
    expect(servedSources(sourceSummaryOf({ sources: [original, dw, bbc] }))?.count).toBe(2)
  })

  it('serves nothing for a story never researched or a stored value of another shape', () => {
    expect(servedSources(null)).toBeNull()
    expect(servedSources({ count: 'many' })).toBeNull()
  })
})

describe('the plain-text lines', () => {
  const sources = servedSources(sourceSummaryOf({ sources: [original, dw, bbc, pbs, unaids] }))!

  it('name the original first, then the others, with the same count as the cards', () => {
    expect(basedOnLine('Daily Maverick', sources)).toBe('Based on 5 sources: Daily Maverick, DW, BBC +2')
    expect(rssSourcesLine('Daily Maverick', sources)).toBe('Sources: Daily Maverick, DW, BBC and 2 more.')
    expect(foundOnWithSources('Daily Maverick', sources)).toBe('Daily Maverick + 4 sources')
  })

  it('leave out the remainder when every source is named', () => {
    const three = servedSources(sourceSummaryOf({ sources: [original, dw, bbc] }))!
    expect(basedOnLine('Daily Maverick', three)).toBe('Based on 3 sources: Daily Maverick, DW, BBC')
    expect(rssSourcesLine('Daily Maverick', three)).toBe('Sources: Daily Maverick, DW, BBC.')
  })

  it('are only the publisher without a summary', () => {
    expect(basedOnLine('Daily Maverick', null)).toBeNull()
    expect(rssSourcesLine('Daily Maverick', null)).toBeNull()
    expect(foundOnWithSources('Daily Maverick', null)).toBe('Daily Maverick')
  })
})
