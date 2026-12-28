import { describe, it, expect } from 'vitest'
import { siteProfile } from './siteProfile.js'
import { DEFAULT_TOPIC_COLOR, topicColor, topicColorsOf } from './topicColors.js'

describe('topicColorsOf', () => {
  it("colors a fork's own topics by the palette its profile names, whatever their slugs", () => {
    const colors = topicColorsOf([
      { slug: 'local-politics', name: 'Local Politics', color: 'red' },
      { slug: 'housing', name: 'Housing', color: 'red' },
      { slug: 'schools', name: 'Schools', color: 'teal' },
    ])
    expect(colors).toEqual({ 'local-politics': '#f87171', housing: '#f87171', schools: '#2dd4bf' })
  })
})

describe('topicColor', () => {
  it("gives a top-level topic its own color and any other topic the brand pink, as the website's category colors do", () => {
    const topic = siteProfile.topics[0]!
    expect(topicColor(topic.slug)).toBe(topicColorsOf([topic])[topic.slug])
    expect(topicColor(topic.slug)).not.toBe(DEFAULT_TOPIC_COLOR)
    expect(topicColor('pandemics')).toBe(DEFAULT_TOPIC_COLOR)
    expect(topicColor('toString')).toBe(DEFAULT_TOPIC_COLOR)
  })
})
