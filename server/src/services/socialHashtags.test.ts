import { describe, it, expect } from 'vitest'
import { TOPIC_HASHTAGS, topicHashtags } from './socialHashtags.js'
import { TOPIC_COLORS } from '../lib/topicColors.js'

describe('topicHashtags', () => {
  it('gives every top-level topic at least one hashtag of letters and digits only', () => {
    for (const slug of Object.keys(TOPIC_COLORS)) {
      const tags = topicHashtags({ slug, parent: null })
      expect(tags.length, slug).toBeGreaterThan(0)
      for (const tag of tags) expect(tag).toMatch(/^[A-Za-z][A-Za-z0-9]*$/)
    }
  })

  it("gives a subtopic its parent topic's hashtags", () => {
    expect(topicHashtags({ slug: 'biodiversity', parent: { slug: 'planet-climate' } })).toEqual(TOPIC_HASHTAGS['planet-climate'])
  })

  it('gives none for a story without a topic, a topic it does not know, or one read without its slug', () => {
    expect(topicHashtags(null)).toEqual([])
    expect(topicHashtags(undefined)).toEqual([])
    expect(topicHashtags({ slug: 'constructor', parent: null })).toEqual([])
    expect(topicHashtags({ name: 'Climate' })).toEqual([])
  })
})
