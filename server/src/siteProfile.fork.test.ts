/**
 * A fork's output names the fork: with a made-up fork's site profile (shared/fixtures/fork-site-profile.json)
 * in place of this site's, the outputs that carry the site's identity (crawler and analytics user
 * agents, emails, the podcast feed and show notes, RSS, the API docs, the AI labels, every prompt that
 * names the site, the topic order and colors, the admin's notices and job notes) carry nothing of Actually Relevant's: not its name, its
 * addresses, its operator or its donation page (`.context/site-profile.md`, "Leak test"). A new
 * hardcoded name in one of these paths fails here.
 */
import { readFileSync } from 'fs'
import { describe, expect, it, vi } from 'vitest'

const sent = vi.hoisted(() => {
  // The profile's values, not a developer's server/.env: these settings override the profile when set
  // The edition segments too, so the editions are closed and their refusals can be read without a database
  for (const name of ['SITE_URL', 'API_URL', 'CLIENT_URL', 'PLUNK_FROM_NAME', 'PLUNK_FULL_EDITION_SEGMENT_ID', 'PLUNK_UPLIFTING_SEGMENT_ID'])
    vi.stubEnv(name, '')
  return [] as { subject: string; body: string }[]
})

vi.mock('./lib/siteProfile.js', async importOriginal => {
  const actual = await importOriginal<typeof import('./lib/siteProfile.js')>()
  const fork = actual.parseSiteProfile(JSON.parse(readFileSync(new URL('../../shared/fixtures/fork-site-profile.json', import.meta.url), 'utf8')))
  return { ...actual, siteProfile: fork }
})
vi.mock('./services/plunk.js', () => ({ sendTransactional: async (m: { subject: string; body: string }) => void sent.push(m) }))

import { config } from './config.js'
import { noStoriesNotice } from './jobs/generateNewsletter.js'
import { NOTES } from './jobs/jobNotes.js'
import { upliftingEditionProblem } from './jobs/publishNewsletter.js'
import * as aiLabels from './lib/aiLabelCopy.js'
import { CRAWLER_PRODUCT_TOKEN, CRAWLER_USER_AGENT } from './lib/crawlerIdentity.js'
import { NOTICE_KIND_IDS, NOTICE_KINDS, pushTextOf } from './lib/noticeKinds.js'
import { getOpenAPIDocument } from './lib/openapi.js'
import { buildFeed } from './lib/rssFeed.js'
import { ROBOT_UA, SERVER_USER_AGENT } from './lib/simpleAnalytics.js'
import { TOPIC_COLORS } from './lib/topicColors.js'
import { buildBlueskyPickBestPrompt, buildBlueskyPostPrompt } from './prompts/bluesky.js'
import { buildMastodonPostPrompt } from './prompts/mastodon.js'
import { buildPodcastSelectPrompt } from './prompts/podcast-select.js'
import { buildPodcastPrompt } from './prompts/podcast.js'
import { buildEarlierPrompt, CITATIONS, factsBlock } from './prompts/research.js'
import { buildUpliftingSelectPrompt } from './prompts/uplifting-select.js'
import { sendConfirmationEmail } from './services/confirmationEmail.js'
import { SITE_NAME } from './services/linkPreview.js'
import { renderHtml } from './services/newsletter.js'
import { editionAudience, editionCopy } from './services/newsletterEdition.js'
import { upliftingShowProblem } from './services/podcastEdition.js'
import { buildPodcastFeedXml } from './services/podcastFeed.js'
import { episodeDescriptionHtml, episodeDescriptionText, type PublishedEpisode } from './services/podcastShow.js'
import { newsletterIssueSortIndex } from './services/promptInputs.js'
import { OUR_OUTLET } from './services/researchedStory.js'

/** Anything of this site's identity: its names, domain, operator, owner's pages and donation page. */
const THIS_SITE = /actually ?relevant|actually ?uplifting|odinmb|ko-fi|m(ü|ue)hlenbein|odins\.website|sonnenallee/i
/** This site's topics, which a fork's examples and docs must not name either. */
const THIS_SITES_TOPICS = /human[ -]development|planet[ -](&[ -])?climate|existential[ -]threats|science[ -](&[ -])?technology/i

const episode = (edition: 'full' | 'uplifting'): PublishedEpisode => ({
  id: 'e1',
  title: 'Week 1',
  kind: 'weekly',
  edition,
  summary: 'Summary.',
  stories: [{ title: 'T', publisher: 'P', sourceUrl: 'https://news.example/a', slug: 's' }] as PublishedEpisode['stories'],
  humanEdited: false,
  audioUrl: 'https://audio.civicsignal.example/e1.mp3',
  audioBytes: 100,
  durationSec: 300,
  transcriptUrl: null,
  chaptersUrl: null,
  publishedAt: new Date('2026-12-05T07:00:00Z'),
  note: null,
})

const post = { id: 's1', title: 'Title', titleLabel: 'Label', summary: 'Summary.', relevanceSummary: 'Why.', maxChars: 200 }
const kinds = ['weekly', 'standalone', 'uplifting'] as const

describe("a fork's site profile", () => {
  it('names the fork in the crawler and analytics user agents', () => {
    expect(CRAWLER_PRODUCT_TOKEN).toBe('CivicSignal')
    expect(CRAWLER_USER_AGENT).toBe('CivicSignal/1.0 (news curation bot; +https://civicsignal.example/bot)')
    expect(SERVER_USER_AGENT).not.toMatch(THIS_SITE)
    // The fork's crawler page is at /bot: the analytics events must still not read as a robot's
    expect(SERVER_USER_AGENT).not.toMatch(ROBOT_UA)
  })

  it("sets the server's addresses, sender name, links and podcast identity", () => {
    const identity = {
      siteUrl: config.siteUrl,
      apiUrl: config.apiUrl,
      clientUrl: config.clientUrl,
      fromName: config.plunk.fromName,
      links: config.links,
      donation: config.donation,
      podcast: config.podcast,
      siteName: SITE_NAME,
      outlet: OUR_OUTLET,
    }
    expect(JSON.stringify(identity)).not.toMatch(THIS_SITE)
    expect(config.links.kofi).toBe('')
  })

  it('puts nothing of this site in the emails, the feeds, the API docs or the AI labels', async () => {
    await sendConfirmationEmail('reader@example.org', 'token')
    const fullNewsletter = renderHtml({ title: 'Week 1', content: '', edition: 'full' }, 'https://civicsignal.example/newsletter/week-1')
    const outputs = [
      ...sent.flatMap(m => [m.subject, m.body]),
      fullNewsletter,
      renderHtml({ title: 'Week 1', content: '', edition: 'uplifting' }, 'https://civicsignal.example/newsletter/week-1'),
      JSON.stringify([editionCopy('full'), editionCopy('uplifting')]),
      ...(['full', 'uplifting'] as const).flatMap(edition => [
        buildPodcastFeedXml([episode(edition)], edition),
        episodeDescriptionHtml(episode(edition)),
        episodeDescriptionText(episode(edition)),
      ]),
      buildFeed({ title: 'T', description: 'D', feedPath: '/api/feed' }).rss2(),
      JSON.stringify(getOpenAPIDocument()),
      JSON.stringify(Object.values(aiLabels).filter(value => typeof value !== 'function')),
      aiLabels.socialBotBio(3),
      aiLabels.rssChannelDescription(),
    ]
    for (const output of outputs) expect(output).not.toMatch(THIS_SITE)
    // The API docs' examples use the fork's topics
    const apiDocs = JSON.stringify(getOpenAPIDocument())
    expect(apiDocs).not.toMatch(THIS_SITES_TOPICS)
    expect(apiDocs).toContain('"example":"local-politics"')
    // No donation page: no ask in the email, no funding tag in the feed
    expect(outputs.join('\n')).not.toContain('podcast:funding')
    expect(fullNewsletter).not.toContain('<!-- Support -->')
  })

  it('names the fork, never this site, in every prompt that names the site', () => {
    const prompts = [
      buildBlueskyPostPrompt(post),
      buildBlueskyPickBestPrompt([{ ...post, relevance: 7, emotionTag: 'calm', issueName: 'Housing', datePublished: '2026-12-01' }]),
      buildMastodonPostPrompt(post),
      ...kinds.map(kind => buildPodcastSelectPrompt([{ id: 's1', issue: 'Housing', title: 'T', summary: 'S.', relevance: 7, emotionTag: 'calm' }], 4, 5, kind)),
      ...kinds.map(kind =>
        buildPodcastPrompt(
          [{ ref: 1, issue: 'Housing', title: 'T', publisher: 'P', summary: 'S.', whyItMatters: 'W.', limitingFactors: 'L.' }],
          { min: 4200, max: 6200, aim: 4900 },
          kind,
        ),
      ),
      buildEarlierPrompt({ story: { title: 'T', summary: 'S.', date: '2026-12-01' }, candidates: [] }),
      factsBlock([], [{ id: 'E1', title: 'Earlier', date: '2026-11-01', relation: 'background', facts: [] }]),
      CITATIONS,
      buildUpliftingSelectPrompt([{ id: 's1', title: 'T', summary: 'S.', issueName: 'Housing', emotionTag: 'uplifting' }], 1),
    ]
    for (const prompt of prompts) {
      expect(prompt).not.toMatch(THIS_SITE)
      expect(prompt).toMatch(/Civic Signal|Civic Bright Side/)
    }
  })

  it("names the fork's edition, never this site, in the admin's notices, pushes and job notes", async () => {
    const outputs = [
      ...NOTICE_KIND_IDS.flatMap(kind => {
        const entry = NOTICE_KINDS[kind]
        // A template without a fill says the same words every time, so all of them can be read here
        return [entry.label, entry.description, ...(entry.push.length === 0 ? Object.values(pushTextOf(kind, undefined)) : [])]
      }),
      ...Object.values(NOTES).map(note => note()),
      JSON.stringify(noStoriesNotice('uplifting', '2026-W49')),
      upliftingEditionProblem(),
      upliftingShowProblem({ enabled: false, copyConfirmed: false, artworkUrl: '' }),
      JSON.stringify(await editionAudience('uplifting')),
    ]
    for (const output of outputs) expect(output).not.toMatch(THIS_SITE)
    // The ones that name the second edition name the fork's
    expect(outputs.filter(output => output?.includes(config.site.upliftingEditionName)).length).toBeGreaterThan(5)
  })

  it("orders and colors the newsletter's topics by the fork's topics", () => {
    expect(['schools', 'housing', 'local-politics', 'other'].map(newsletterIssueSortIndex)).toEqual([2, 0, 1, 3])
    expect(Object.keys(TOPIC_COLORS)).toEqual(['housing', 'local-politics', 'schools'])
  })
})
