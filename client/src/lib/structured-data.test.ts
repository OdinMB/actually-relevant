import { describe, it, expect } from 'vitest'
import indexHtml from '../../index.html?raw'
import { buildArticleSchema, buildOrganizationSchema, buildPodcastEpisodeSchema, toJsonLd } from './structured-data'
import { storyOgImageUrl } from './api'
import { BLUESKY_PROFILE_URL, GITHUB_REPO_URL, MASTODON_PROFILE_URL } from '../config'
import { makeStory } from '../test/stories'

describe('buildOrganizationSchema', () => {
  it("names the project's Bluesky, Mastodon and GitHub profiles as the same organization", () => {
    expect(buildOrganizationSchema().sameAs).toEqual([BLUESKY_PROFILE_URL, MASTODON_PROFILE_URL, GITHUB_REPO_URL])
  })
})

describe('buildArticleSchema', () => {
  it("uses the story's own preview image, the one its og:image names", () => {
    expect(buildArticleSchema(makeStory({ slug: 'rivers-come-back' })).image).toBe(storyOgImageUrl('rivers-come-back'))
  })

  it('points machines to the page that explains the AI process, and keeps the Organization author', () => {
    const schema = buildArticleSchema(makeStory())
    expect(schema.publishingPrinciples).toBe('https://actuallyrelevant.news/methodology')
    expect(schema.author).toEqual({ '@type': 'Organization', name: 'Actually Relevant', url: 'https://actuallyrelevant.news' })
  })

  it('describes the story by its summary as plain text, cut to 200 characters', () => {
    expect(buildArticleSchema(makeStory({ summary: '**Cities** cut smog, [the agency](https://example.org/report) says.' })).description).toBe(
      'Cities cut smog, the agency says.',
    )
    const long = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ')
    expect(buildArticleSchema(makeStory({ summary: `_${long}_` })).description).toBe(long.slice(0, 200))
  })

  it("gives the newest Update's day as dateModified, and none for a story never updated", () => {
    const update = { note: { text: 'n', citations: [] }, changes: [], sources: [] }
    const updates = [
      { ...update, date: '2026-11-18' },
      { ...update, date: '2026-11-15' },
    ]
    expect(buildArticleSchema(makeStory(), updates).dateModified).toBe('2026-11-18')
    expect(buildArticleSchema(makeStory(), [])).not.toHaveProperty('dateModified')
    expect(buildArticleSchema(makeStory())).not.toHaveProperty('dateModified')
  })
})

describe('buildPodcastEpisodeSchema', () => {
  const episode = {
    id: 'ep-1',
    title: 'W42',
    summary: 'S.',
    publishedAt: '2026-10-12T07:30:00.000Z',
    durationSec: 372,
    audioUrl: 'https://audio.example/e.mp3',
    edition: 'full' as const,
  }

  it('states the duration as ISO 8601 and points at the transcript page and the show', () => {
    const schema = buildPodcastEpisodeSchema(episode)
    expect(schema.timeRequired).toBe('PT6M12S')
    expect(schema.url).toBe('https://actuallyrelevant.news/podcast/ep-1/transcript')
    expect(schema.partOfSeries).toMatchObject({
      name: 'Actually Relevant',
      url: 'https://actuallyrelevant.news/podcast',
      webFeed: 'https://actuallyrelevant.news/podcast.xml',
    })
  })

  it("names an Actually Uplifting episode's own show and feed", () => {
    expect(buildPodcastEpisodeSchema({ ...episode, edition: 'uplifting' }).partOfSeries).toMatchObject({
      name: 'Actually Uplifting',
      url: 'https://actuallyrelevant.news/podcast/uplifting',
      webFeed: 'https://actuallyrelevant.news/podcast-uplifting.xml',
    })
  })

  it('leaves the duration out when it is not known', () => {
    expect(buildPodcastEpisodeSchema({ ...episode, durationSec: null })).not.toHaveProperty('timeRequired')
  })
})

describe('app shell author metadata', () => {
  const doc = new DOMParser().parseFromString(indexHtml, 'text/html')

  it('names the project, not a person, as the author', () => {
    expect(doc.querySelector('meta[name="author"]')?.getAttribute('content')).toBe('Actually Relevant')
  })

  it('carries no article:author, which only story pages set (their Helmet, and the backend for crawlers)', () => {
    expect(doc.querySelector('meta[property="article:author"]')).toBeNull()
  })
})

describe('toJsonLd', () => {
  const hostile = { headline: '</script><script>alert(1)</script> & more', note: 'line\u2028sep\u2029para' }

  it('leaves no character that can end the script element or break a JS parser', () => {
    const out = toJsonLd(hostile)
    expect(out).not.toMatch(/[<>&\u2028\u2029]/)
    expect(out).toContain('\\u003c/script\\u003e')
  })

  it('parses back to the same value', () => {
    expect(JSON.parse(toJsonLd(hostile))).toEqual(hostile)
  })
})
