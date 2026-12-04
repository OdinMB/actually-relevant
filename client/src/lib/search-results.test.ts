import { describe, it, expect } from 'vitest'
import { makeStory } from '../test/stories'
import { searchEntries, searchSections, type SearchEntry } from './search-results'

const AI = { name: 'Artificial Intelligence', slug: 'artificial-intelligence', parent: { name: 'Existential Threats', slug: 'existential-threats' } }
const PLANET = { name: 'Planet & Climate', slug: 'planet-climate', parent: null }

const story = (id: string, over: Parameters<typeof makeStory>[0] = {}) => makeStory({ id, slug: id, ...over })
const inOngoing = (id: string, slug: string, over: Parameters<typeof makeStory>[0] = {}) =>
  story(id, { overview: { slug, title: `Ongoing ${slug}`, stories: 9 }, ...over })

/** An entry as its story ids: "a", or "[b c]" for a group. */
const ids = (entries: SearchEntry[]) => entries.map(e => (e.kind === 'story' ? e.story.id : `[${e.stories.map(s => s.id).join(' ')}]`))

describe('searchEntries', () => {
  it('puts the results of one ongoing story in one group, where its best-ranked result stood, between single stories', () => {
    const results = [story('a'), inOngoing('b', 'ebola'), story('c'), inOngoing('d', 'floods'), inOngoing('e', 'ebola'), inOngoing('f', 'floods'), story('g')]
    expect(ids(searchEntries(results, { sort: 'best', section: null }))).toEqual(['a', '[b e]', 'c', '[d f]', 'g'])
  })

  it('leaves a lone result of an ongoing story a single story', () => {
    const results = [inOngoing('a', 'ebola'), story('b')]
    const entries = searchEntries(results, { sort: 'best', section: null })
    expect(ids(entries)).toEqual(['a', 'b'])
  })

  it('carries the ongoing story of the group', () => {
    const [group] = searchEntries([inOngoing('a', 'ebola'), inOngoing('b', 'ebola')], { sort: 'best', section: null })
    expect(group).toMatchObject({ kind: 'group', overview: { slug: 'ebola', title: 'Ongoing ebola' } })
  })

  it('sorts newest first before grouping, so a group stands where its newest result would', () => {
    const results = [
      inOngoing('old', 'ebola', { datePublished: '2026-01-01T00:00:00Z' }),
      story('mid', { datePublished: '2026-06-01T00:00:00Z' }),
      inOngoing('new', 'ebola', { datePublished: '2026-11-01T00:00:00Z' }),
      story('newest', { datePublished: '2026-12-01T00:00:00Z' }),
    ]
    expect(ids(searchEntries(results, { sort: 'newest', section: null }))).toEqual(['newest', '[new old]', 'mid'])
  })

  it("keeps a section's results only, a sub-area's story in its section, and groups only what the filter leaves", () => {
    const results = [
      story('a', { issue: AI }),
      inOngoing('b', 'ebola', { issue: PLANET }),
      inOngoing('c', 'ebola', { issue: AI }),
      story('d', { issue: PLANET }),
    ]
    expect(ids(searchEntries(results, { sort: 'best', section: 'existential-threats' }))).toEqual(['a', 'c'])
    expect(ids(searchEntries(results, { sort: 'best', section: 'planet-climate' }))).toEqual(['b', 'd'])
  })
})

describe('searchSections', () => {
  it("counts the results per section, the fullest first, named as the stories name the section, a story without an issue under its feed's", () => {
    const fromFeed = story('e', { issue: null })
    const results = [story('a', { issue: PLANET }), story('b', { issue: AI }), story('c', { issue: AI }), story('d', { issue: AI }), fromFeed]
    expect(searchSections(results)).toEqual([
      { slug: 'existential-threats', name: 'Existential Threats', count: 3 },
      { slug: 'planet-climate', name: 'Planet & Climate', count: 2 },
    ])
  })
})
