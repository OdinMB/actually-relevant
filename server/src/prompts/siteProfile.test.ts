import { describe, expect, it } from 'vitest'
import { buildBlueskyPickBestPrompt, buildBlueskyPostPrompt } from './bluesky.js'
import { buildMastodonPostPrompt } from './mastodon.js'
import { buildPodcastSelectPrompt, type PodcastSelectKind } from './podcast-select.js'
import { buildPodcastPrompt, type PodcastPromptKind } from './podcast.js'
import { buildEarlierPrompt, CITATIONS, factsBlock } from './research.js'
import { buildUpliftingSelectPrompt } from './uplifting-select.js'
import { isUpstreamProfile } from '../test/upstreamProfile.js'

/**
 * Every prompt that names the site reads the name from the site profile (`shared/site-profile.json`,
 * `.context/site-profile.md`). These snapshots were recorded before the names moved to the profile,
 * so with the default profile each prompt is the text it was, byte for byte: a change here changes
 * what the models are asked, which needs `eval:recalibrate` (`.context/model-eval.md`).
 */

const post = { id: 's1', title: 'Title', titleLabel: 'Label', summary: 'Summary.', relevanceSummary: 'Why.', maxChars: 200 }
const pick = { ...post, relevance: 7, emotionTag: 'calm', issueName: 'Planet & Climate', datePublished: '2026-12-01' }
const selectStory = { id: 's1', issue: 'Planet & Climate', title: 'Title', summary: 'Summary.', relevance: 7, emotionTag: 'calm' }
const podcastStory = {
  ref: 1,
  issue: 'Planet & Climate',
  title: 'Title',
  publisher: 'Outlet',
  summary: 'Summary.',
  whyItMatters: 'Why.',
  limitingFactors: 'Limits.',
}
const budget = { min: 4200, max: 6200, aim: 4900 }
const fact = { id: 'E1F1', statement: 'A statement.', measures: null, supportingSentence: 'A sentence.' }
const kinds = ['weekly', 'standalone', 'uplifting'] as const

// This site's prompts byte for byte: only with its own profile (a fork's are checked by siteProfile.fork.test.ts)
describe.runIf(isUpstreamProfile())('prompts that name the site', () => {
  it('social posts', () => {
    expect(buildBlueskyPostPrompt(post)).toMatchSnapshot()
    expect(buildBlueskyPickBestPrompt([pick])).toMatchSnapshot()
    expect(buildMastodonPostPrompt(post)).toMatchSnapshot()
  })

  it.each(kinds)('podcast selection and script, %s', kind => {
    expect(buildPodcastSelectPrompt([selectStory], 4, 5, kind satisfies PodcastSelectKind)).toMatchSnapshot()
    expect(buildPodcastPrompt([podcastStory], budget, kind satisfies PodcastPromptKind)).toMatchSnapshot()
  })

  it('research', () => {
    const story = { title: 'Title', summary: 'Summary.', date: '2026-12-01' }
    expect(
      buildEarlierPrompt({ story, candidates: [{ date: '2026-11-01', title: 'Earlier', summary: 'S.', relevanceSummary: 'R.', whyItMatters: 'W.' }] }),
    ).toMatchSnapshot()
    expect(factsBlock([], [{ id: 'E1', title: 'Earlier', date: '2026-11-01', relation: 'background', facts: [fact] }])).toMatchSnapshot()
    expect(CITATIONS).toMatchSnapshot()
  })

  it('the uplifting issue', () => {
    expect(
      buildUpliftingSelectPrompt([{ id: 's1', title: 'Title', summary: 'Summary.', issueName: 'Planet & Climate', emotionTag: 'uplifting' }], 1),
    ).toMatchSnapshot()
  })
})
