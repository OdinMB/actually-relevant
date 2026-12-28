import { describe, it, expect } from 'vitest'
import { TOPIC_HASHTAGS, topicHashtags, topicHashtagsOf } from './socialHashtags.js'
import { config } from '../config.js'
import { isUpstreamProfile } from '../test/upstreamProfile.js'

describe('topicHashtags', () => {
  it("gives each top-level topic the profile's hashtags, letters and digits only", () => {
    for (const topic of config.site.topics) {
      const tags = topicHashtags({ slug: topic.slug, parent: null })
      expect(tags, topic.slug).toEqual(topic.hashtags ?? [])
      for (const tag of tags) expect(tag).toMatch(/^[A-Za-z][A-Za-z0-9]*$/)
    }
  })

  it.runIf(isUpstreamProfile())('gives every topic of this site at least one hashtag', () => {
    for (const topic of config.site.topics) expect(topicHashtags({ slug: topic.slug, parent: null }).length, topic.slug).toBeGreaterThan(0)
  })

  it("gives a subtopic its parent topic's hashtags", () => {
    const topics = [
      { slug: 'planet', name: 'Planet', color: 'teal' as const, hashtags: ['Climate'] },
      { slug: 'people', name: 'People', color: 'amber' as const },
    ]
    expect(topicHashtagsOf(topics)).toEqual({ planet: ['Climate'] })
    const [first] = config.site.topics
    expect(topicHashtags({ slug: 'some-subtopic', parent: { slug: first!.slug } })).toEqual(TOPIC_HASHTAGS[first!.slug] ?? [])
  })

  it('gives none for a story without a topic, a topic it does not know, or one read without its slug', () => {
    expect(topicHashtags(null)).toEqual([])
    expect(topicHashtags(undefined)).toEqual([])
    expect(topicHashtags({ slug: 'constructor', parent: null })).toEqual([])
    expect(topicHashtags({ name: 'Climate' } as never)).toEqual([])
  })
})
