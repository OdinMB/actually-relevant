import { describe, it, expect } from 'vitest'
import type { HomepageOngoing } from '@shared/types'
import { makeStory } from '../test/stories'
import { ongoingForSection } from './section-ongoing'

const dev = (slug: string, over: Partial<HomepageOngoing> = {}): HomepageOngoing => ({
  slug,
  title: `Development ${slug}`,
  section: 'planet-climate',
  stories: 4,
  lastEntryAt: '2026-11-29T08:00:00.000Z',
  latestTone: 'calm',
  ...over,
})

const inOverview = (slug: string) => makeStory({ overview: { slug, title: `Development ${slug}`, stories: 4 } })

describe('ongoingForSection', () => {
  const ongoing = [dev('a'), dev('b', { section: 'human-development' }), dev('c'), dev('d'), dev('e')]

  it("takes the section's developments in the order given, at most two", () => {
    expect(ongoingForSection(ongoing, 'planet-climate', [], 50).map(d => d.slug)).toEqual(['a', 'c'])
  })

  it('leaves out a development a story in the section, or the hero, is already part of', () => {
    expect(ongoingForSection(ongoing, 'planet-climate', [inOverview('a'), makeStory()], 50, 'c').map(d => d.slug)).toEqual(['d', 'e'])
  })

  it('at "Only uplifting" takes only developments whose newest story is uplifting, as the section stories are', () => {
    const mixed = [dev('a'), dev('c', { latestTone: 'uplifting' }), dev('d', { latestTone: 'negative' })]
    expect(ongoingForSection(mixed, 'planet-climate', [], 100).map(d => d.slug)).toEqual(['c'])
    expect(ongoingForSection(mixed, 'planet-climate', [], 0).map(d => d.slug)).toEqual(['a', 'c'])
  })

  it('is empty when nothing qualifies, or when the backend sends none', () => {
    expect(ongoingForSection(ongoing, 'science-technology', [], 50)).toEqual([])
    expect(ongoingForSection(undefined, 'planet-climate', [], 50)).toEqual([])
  })
})
