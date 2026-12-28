import { describe, it, expect } from 'vitest'
import { BLUESKY_GRAPHEME_LIMIT, countGraphemes, episodePostText, newsletterPostText } from './blueskyWeeklyText.js'
import { SOCIAL_POST_AI_SEGMENT } from '../lib/aiLabelCopy.js'
import { config } from '../config.js'

describe('newsletterPostText', () => {
  it("names the edition and lists the issue's top headlines, then the AI label as the story posts word it", () => {
    const text = newsletterPostText('full', 'Week 52, 2026', ['First headline', 'Second headline', 'Third headline'])
    const lines = text.split('\n')
    expect(lines[0]).toBe(`This week's ${config.site.name} newsletter:`)
    expect(lines.slice(1, 4)).toEqual(['• First headline', '• Second headline', '• Third headline'])
    expect(lines.at(-1)).toBe(SOCIAL_POST_AI_SEGMENT)
  })

  it('names the uplifting edition for an issue of that edition', () => {
    expect(newsletterPostText('uplifting', 'Week 52, 2026', ['A']).split('\n')[0]).toBe(`This week's ${config.site.upliftingEditionName} newsletter:`)
  })

  it('lists the issue title when it has no headlines, and then needs no AI label', () => {
    const text = newsletterPostText('full', 'Week 52, 2026', [])
    expect(text.split('\n')).toEqual([expect.any(String), '• Week 52, 2026'])
  })

  it('drops the last headlines, then shortens the first, to stay within 300 graphemes, the AI label always kept', () => {
    const long = 'Ü'.repeat(120)
    const three = newsletterPostText('full', 'Week 52, 2026', [long, long, long])
    expect(countGraphemes(three)).toBeLessThanOrEqual(BLUESKY_GRAPHEME_LIMIT)
    expect(three.split('\n').filter(line => line.startsWith('• '))).toHaveLength(2)
    expect(three.endsWith(`\n${SOCIAL_POST_AI_SEGMENT}`)).toBe(true)

    const huge = newsletterPostText('full', 'Week 52, 2026', ['x'.repeat(400)])
    expect(countGraphemes(huge)).toBeLessThanOrEqual(BLUESKY_GRAPHEME_LIMIT)
    expect(huge).toContain('…')
    expect(huge.endsWith(`\n${SOCIAL_POST_AI_SEGMENT}`)).toBe(true)
  })
})

describe('episodePostText', () => {
  it('names the show and the episode, then the AI label', () => {
    const text = episodePostText('Actually Relevant Podcast', 'Rivers come back')
    const lines = text.split('\n')
    expect(lines[0]).toContain('Actually Relevant Podcast')
    expect(lines[1]).toBe('Rivers come back')
    expect(lines.at(-1)).toBe(SOCIAL_POST_AI_SEGMENT)
  })

  it('shortens an overlong title to fit', () => {
    const text = episodePostText('Show', 'y'.repeat(500))
    expect(countGraphemes(text)).toBeLessThanOrEqual(BLUESKY_GRAPHEME_LIMIT)
    expect(text.endsWith(`\n${SOCIAL_POST_AI_SEGMENT}`)).toBe(true)
  })
})
