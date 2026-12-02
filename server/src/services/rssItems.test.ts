import { describe, it, expect } from 'vitest'
import { config } from '../config.js'
import { rssItemDescription } from './rssItems.js'

const sources = {
  count: 4,
  outlets: ['DW', 'BBC', 'PBS', 'NPR'].map(name => ({ name, host: `${name.toLowerCase()}.example`, url: null })),
}

describe('rssItemDescription', () => {
  it('is the prefixed summary alone for a story without sources or an ongoing story', () => {
    expect(rssItemDescription({ summary: 'What happened.', feed: { title: 'Daily Maverick' } })).toBe('[AI-generated] What happened.')
  })

  it('adds the sources after the summary, the prefix staying first, then the timeline link', () => {
    const text = rssItemDescription({
      summary: 'What happened.',
      sources,
      overview: { slug: 'ebola' },
      feed: { title: 'Feed', displayTitle: 'Daily Maverick' },
    })
    expect(text).toBe(
      `[AI-generated] What happened.\n\nSources: Daily Maverick, DW, BBC and 2 more.\n\nPart of an ongoing story. See the timeline: ${config.siteUrl}/ongoing/ebola`,
    )
  })

  it('has no description without a summary', () => {
    expect(rssItemDescription({ summary: null, sources, overview: { slug: 'ebola' } })).toBeUndefined()
  })
})
