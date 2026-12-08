import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildFixtures } from '../lib/fixtures.mjs'
import { corsHeaders, createApiState, handleApiRequest, silentWav, specMatches, startFixtureServer } from '../lib/fixture-api.mjs'
import { loadProduct } from '../lib/product.mjs'

const apiOrigin = 'http://127.0.0.1:40002'
const now = new Date('2026-10-26T12:00:00Z')
const product = await loadProduct()

function api(options = {}) {
  return createApiState({ fixtures: buildFixtures(now, apiOrigin, product), apiOrigin, ...options })
}

/** A fixture story's slug by the start of its title. */
function slugOf(state, titleStart) {
  const story = state.fixtures.stories.find(s => s.title.startsWith(titleStart))
  assert.ok(story, titleStart)
  return story.slug
}

const HEAT = 'regional-grid-under-heat-stress'
const ANTIBIOTICS = 'new-antibiotics-struggle-to-reach-patients'
const TEACHERS = 'rural-schools-short-of-teachers'

function get(state, pathAndQuery) {
  const url = new URL(pathAndQuery, apiOrigin)
  const answer = handleApiRequest(state, { method: 'GET', path: url.pathname, query: url.searchParams, body: undefined })
  return { ...answer, json: answer.contentType?.startsWith('application/json') ? JSON.parse(answer.body) : undefined }
}

function post(state, path, body) {
  const answer = handleApiRequest(state, { method: 'POST', path, query: new URLSearchParams(), body })
  return { ...answer, json: JSON.parse(answer.body) }
}

test('the homepage has the four issues, each with its emotion buckets, and the open ongoing stories of its sections', () => {
  const { status, json } = get(api(), '/api/homepage')
  assert.equal(status, 200)
  assert.deepEqual(
    json.issues.map(i => i.slug),
    ['human-development', 'planet-climate', 'existential-threats', 'science-technology'],
  )
  for (const slug of Object.keys(json.storiesByIssue)) {
    const { uplifting, calm, negative } = json.storiesByIssue[slug]
    assert.ok(uplifting.length > 0 && calm.length > 0 && negative.length > 0, slug)
    assert.ok([uplifting, calm, negative].every(bucket => bucket.length <= 7), 'at most STORIES_PER_BUCKET each')
    assert.ok(uplifting.every(s => s.emotionTag === 'uplifting'))
    assert.ok(negative.every(s => s.emotionTag === 'frustrating' || s.emotionTag === 'scary'))
  }
  // The quiet one is not on the homepage; each open one under its section, with its newest story
  assert.deepEqual(
    json.ongoing.map(o => [o.slug, o.section, o.latest.title]),
    [
      [HEAT, 'planet-climate', 'Record heat pushes a regional power grid into rolling blackouts'],
      [ANTIBIOTICS, 'science-technology', 'The pipeline of new antibiotics thins as developers leave the market'],
    ],
  )
  const card = json.storiesByIssue['planet-climate'].negative.find(s => s.overview)
  assert.equal(card.overview.slug, HEAT, 'a homepage card shows its ongoing row')
})

test('stories filter by issue, child issue, emotion and search, newest first, paginated', () => {
  const state = api()
  const all = get(state, '/api/stories?pageSize=100').json
  assert.equal(all.total, 29)
  const dates = all.data.map(s => s.datePublished)
  assert.deepEqual(dates, [...dates].sort().reverse())
  assert.ok(all.data.every(s => s.aiGenerated.fields.includes('summary')))

  const issue = get(state, '/api/stories?issueSlug=planet-climate&pageSize=12').json
  assert.equal(issue.total, 9)
  const child = get(state, '/api/stories?issueSlug=energy').json
  assert.ok(child.total > 0 && child.data.every(s => s.issue.slug === 'energy'))
  const calm = get(state, '/api/stories?emotionTags=uplifting,calm').json
  assert.ok(calm.data.every(s => s.emotionTag === 'uplifting' || s.emotionTag === 'calm'))
  assert.equal(get(state, '/api/stories?search=MANGROVES').json.total, 1)
  assert.equal(get(state, '/api/stories?search=nothing-matches-this').json.total, 0)

  const page2 = get(state, '/api/stories?page=2&pageSize=12').json
  assert.equal(page2.page, 2)
  assert.equal(page2.data.length, 12)
  assert.equal(page2.totalPages, 3)
  assert.equal(get(state, '/api/stories?page=0').status, 400)
})

test('listed stories carry the ongoing story they are in and their outside sources, as their cards show them', () => {
  const state = api()
  const { data } = get(state, '/api/stories?pageSize=100').json
  const bySlug = slug => data.find(s => s.slug === slug)

  const heat = bySlug(slugOf(state, 'Record heat'))
  assert.deepEqual(
    [heat.overview.slug, heat.overview.title, heat.overview.stories, heat.overview.activity.stories.length],
    [HEAT, 'A regional power grid under heat stress', 5, 5],
  )
  assert.ok(heat.aiGenerated.fields.includes('overview'), 'the marker names the overview field')
  assert.equal(heat.sources.count, 2)

  const solar = bySlug(slugOf(state, 'Solar and wind'))
  assert.equal(solar.overview, null)
  assert.ok(!solar.aiGenerated.fields.includes('overview'))
  assert.deepEqual(
    solar.sources.outlets.map(o => o.host),
    ['gridwatch.example.org', 'energyledger.example.com', 'powerstats.example.net', 'coastalherald.example.org'],
  )
  assert.equal(bySlug(slugOf(state, 'Low-cost malaria')).sources.count, 9, 'enough to fold into "+N other sources"')
  assert.equal(bySlug(slugOf(state, 'Midwife training')).sources, null)
  for (const story of data) {
    for (const outlet of story.sources?.outlets ?? []) assert.match(outlet.host, /\.example\.(org|com|net)$/, 'invented outlets only')
  }
})

test("a story's page: its researched version, no Updates and no context cards, its timeline and glossary terms", () => {
  const state = api()
  const solarSlug = slugOf(state, 'Solar and wind')
  const solar = get(state, `/api/stories/${solarSlug}`).json
  assert.equal(solar.researched, true)
  assert.deepEqual(
    solar.research.sources.map(s => [s.id, s.origin]),
    [
      ['S0', 'original'],
      ['S1', 'source'],
      ['S2', 'source'],
      ['S3', 'source'],
      ['S4', 'source'],
    ],
  )
  const ids = new Set(solar.research.sources.map(s => s.id))
  const cited = [...solar.research.paragraphs.flatMap(p => p.sentences), ...solar.research.whyThisMatters].flatMap(s => s.citations)
  assert.ok(cited.length > 0 && cited.every(c => ids.has(c.sourceId)), 'every citation names a source of the story')
  assert.ok(solar.aiGenerated.fields.includes('research'))
  assert.deepEqual(solar.updates, [], 'research passes are off')

  const plain = get(state, `/api/stories/${slugOf(state, 'Midwife training')}`).json
  assert.deepEqual([plain.research, plain.researched, plain.aiGenerated.fields.includes('research')], [null, false, false])

  // Story context is off in production: every story answers the empty view
  const context = get(state, `/api/stories/${solarSlug}/context`).json
  assert.deepEqual([context.boxes, context.sources, context.asOf, context.aiGenerated.fields], [[], [], null, []])

  const heatSlug = slugOf(state, 'Record heat')
  const { timeline } = get(state, `/api/stories/${heatSlug}/timeline`).json
  assert.equal(timeline.overview.slug, HEAT)
  assert.deepEqual(
    timeline.rows.map(r => [r.began, r.current]),
    [
      [true, false],
      [false, false],
      [false, false],
      [false, true],
    ],
  )
  assert.deepEqual([timeline.after, timeline.hidden, timeline.later], [[], 1, 0])
  const earlier = get(state, `/api/stories/${slugOf(state, 'Utilities ask')}/timeline`).json.timeline
  assert.deepEqual([earlier.after.length, earlier.later], [1, 1], 'an earlier story names what came after it')
  assert.deepEqual(get(state, `/api/stories/${solarSlug}/timeline`).json, { timeline: null })
  assert.deepEqual(get(state, '/api/stories/no-such-story/timeline').json, { timeline: null })

  assert.deepEqual(
    get(state, `/api/stories/${heatSlug}/glossary`).json.entries.map(e => e.slug),
    ['rolling-blackout'],
  )
  assert.deepEqual(get(state, `/api/stories/${slugOf(state, 'Midwife training')}/glossary`).json, { entries: [] })
})

test('a story names the first newsletter issue and podcast episode it was in', () => {
  const state = api()
  const heat = get(state, `/api/stories/${slugOf(state, 'Record heat')}/appearances`).json
  assert.deepEqual([heat.newsletterIssue.slug, heat.newsletterIssue.edition], ['fixture-issue-2', 'full'], 'the earlier of the two issues')
  assert.equal(heat.podcastEpisode.id, 'fixture-episode-2')
  assert.ok(!('transcript' in heat.podcastEpisode), 'the episode as the show lists it')
  const none = { newsletterIssue: null, podcastEpisode: null }
  assert.deepEqual(get(state, `/api/stories/${slugOf(state, 'Hospitals report')}/appearances`).json, none)
  assert.deepEqual(get(state, '/api/stories/no-such-story/appearances').json, none)
})

test('ongoing stories: the list by issue and limit, and each page with "Where this stands" off', () => {
  const state = api()
  const list = get(state, '/api/overviews').json
  assert.equal(list.on, true)
  assert.deepEqual(
    list.overviews.map(o => [o.slug, o.status]),
    [
      [HEAT, 'open'],
      [ANTIBIOTICS, 'open'],
      [TEACHERS, 'quiet'],
    ],
  )
  const heatItem = list.overviews[0]
  assert.deepEqual([heatItem.recent.length, heatItem.latestTone, heatItem.activity.earlier], [5, 'negative', 0])
  assert.deepEqual(get(state, '/api/overviews?limit=0').json, { on: true, overviews: [] })
  const slugs = query => get(state, `/api/overviews?${query}`).json.overviews.map(o => o.slug)
  assert.deepEqual(slugs('issue=energy'), [HEAT], 'by area')
  assert.deepEqual(slugs('issue=human-development'), [TEACHERS], 'by section')
  assert.deepEqual(slugs('issue=science-technology&limit=1'), [ANTIBIOTICS])
  for (const query of ['limit=101', 'limit=-1', 'limit=1.5', 'issue=Not_A_Slug']) {
    assert.deepEqual(get(state, `/api/overviews?${query}`).status, 400, query)
  }

  const page = get(state, `/api/overviews/${HEAT}`).json
  assert.deepEqual([page.stands, page.sources, page.aiGenerated.fields], [null, [], ['title', 'entries']])
  assert.equal(page.entries.length, 5)
  const dates = page.entries.map(e => e.datePublished)
  assert.deepEqual(dates, [...dates].sort().reverse(), 'newest first')
  assert.ok(page.entries.every(e => e.updates.length === 0 && (e.role === 'turning_point' || e.roleKind === null)))
  const missing = get(state, '/api/overviews/no-such-overview')
  assert.equal(missing.status, 404)
  assert.deepEqual(missing.json, { error: 'Ongoing story not found' })
})

test("the glossary: its index, each entry's page with its stories, a 404 for one not shown", () => {
  const state = api()
  const list = get(state, '/api/glossary').json
  assert.equal(list.on, true)
  assert.deepEqual(
    list.entries.map(e => e.headword),
    ['Antimicrobial resistance', 'DNA synthesis screening', 'Grid-scale battery storage', 'Rolling blackout'],
  )
  const entry = get(state, '/api/glossary/rolling-blackout').json
  assert.deepEqual(entry.timeline, { slug: HEAT, title: 'A regional power grid under heat stress' }, 'its stories are in one ongoing story')
  assert.equal(entry.storyList.length, 3)
  const ids = new Set(entry.sources.map(s => s.id))
  assert.ok(entry.sentences.length >= 2 && entry.sentences.every(s => s.sourceIds.every(id => ids.has(id))))
  assert.ok(entry.sources.every(s => /\.example\.(org|com|net)\//.test(s.url)), 'invented sources only')
  assert.equal(get(state, '/api/glossary/grid-scale-battery-storage').json.timeline, null, 'its stories are spread over none')
  const missing = get(state, '/api/glossary/no-such-entry')
  assert.equal(missing.status, 404)
  assert.deepEqual(missing.json, { error: 'Glossary entry not found' })
})

test("research sources' icons: an invented one for each outlet the research names, else a 404", () => {
  const state = api()
  const icon = get(state, '/api/source-favicons/gridwatch.example.org')
  assert.deepEqual([icon.status, icon.contentType], [200, 'image/svg+xml'])
  assert.match(icon.body, /^<svg /)
  const none = get(state, '/api/source-favicons/example.org')
  assert.deepEqual([none.status, none.json], [404, { error: 'Favicon not found' }])
})

test('one story, its related stories and its cluster; unknown slugs answer as the server does', () => {
  const state = api()
  const [newest, other] = get(state, '/api/stories').json.data
  assert.equal(get(state, `/api/stories/${newest.slug}`).json.id, newest.id)
  const missing = get(state, '/api/stories/no-such-story')
  assert.equal(missing.status, 404)
  assert.deepEqual(missing.json, { error: 'Story not found' })
  const related = get(state, `/api/stories/${newest.slug}/related?limit=2`).json
  assert.ok(related.length <= 2 && related.every(s => s.slug !== newest.slug))
  assert.equal(get(state, `/api/stories/${newest.slug}/cluster`).json.sources.length, 2)
  assert.deepEqual(get(state, `/api/stories/${other.slug}/cluster`).json, { sources: [] })
})

test('issues, child issues and sources', () => {
  const state = api()
  assert.equal(get(state, '/api/issues').json.length, 4)
  const top = get(state, '/api/issues/human-development').json
  assert.equal(top.parent, null)
  assert.equal(top.children.length, 2)
  const child = get(state, '/api/issues/education').json
  assert.equal(child.parent.slug, 'human-development')
  assert.equal(get(state, '/api/issues/unknown').status, 404)
  const sources = get(state, '/api/sources').json
  assert.equal(sources.totalCount, 8)
  assert.ok(Object.keys(sources.byIssue).includes('Planet & Climate'))
})

test('the newsletter archive and issues, with the approved AI label', () => {
  const state = api()
  const archive = get(state, '/api/newsletters?page=1').json
  assert.equal(archive.total, 3)
  assert.ok(archive.data.every(n => n.edition === 'full'))
  assert.equal(get(state, '/api/newsletters?edition=full').json.total, 3)
  assert.equal(get(state, '/api/newsletters?edition=uplifting').json.total, 0, 'no Actually Uplifting issue has gone out')
  assert.equal(get(state, '/api/newsletters?edition=weekly').status, 400)
  const issue = get(state, `/api/newsletters/${archive.data[0].slug}`).json
  assert.equal(issue.edition, 'full')
  assert.equal(issue.aiLabel.lead, 'AI')
  assert.equal(issue.aiLabel.text, product.copy.NEWSLETTER_TOP_LABEL.text, "the server's own wording")
  for (const story of issue.stories) assert.ok(issue.content.includes(`## ${story.headline}\n`), story.headline)
  assert.deepEqual(get(state, '/api/newsletters/fixture-issue-99').json, { error: 'Issue not found' })
  assert.ok(get(state, '/api/newsletters/feed.xml').body.startsWith('<?xml'))
})

test('the podcast, its episodes with transcripts, and media served by the fixture API', () => {
  const state = api()
  const podcast = get(state, '/api/podcast').json
  assert.equal(podcast.episodes.length, 3)
  assert.ok(podcast.episodes.every(e => e.audioUrl.startsWith(`${apiOrigin}/fixture-media/`) && !('transcript' in e)))
  assert.ok(podcast.episodes.every(e => e.edition === 'full' && e.aiLine === product.copy.PODCAST_EPISODE_AI_LINE))
  assert.ok(podcast.show.feedUrl.startsWith(apiOrigin))
  // Actually Uplifting's show is closed in production
  assert.equal(podcast.upliftingShowOpen, false)
  assert.deepEqual(get(state, '/api/podcast?edition=full').json, podcast)
  const uplifting = get(state, '/api/podcast?edition=uplifting')
  assert.deepEqual([uplifting.status, uplifting.json], [404, { error: 'Podcast not found' }])
  assert.equal(get(state, '/api/podcast/uplifting/feed.xml').status, 404)
  assert.equal(get(state, '/api/podcast?edition=weekly').status, 400)
  const episode = get(state, `/api/podcast/episodes/${podcast.episodes[0].id}`).json
  assert.ok(episode.transcript.length > 2)
  assert.deepEqual(get(state, '/api/podcast/episodes/nope').json, { error: 'Episode not found' })
  const audio = get(state, new URL(podcast.episodes[0].audioUrl).pathname)
  assert.equal(audio.contentType, 'audio/wav')
  assert.equal(audio.body.length, podcast.episodes[0].audioBytes)
  assert.equal(silentWav().subarray(0, 4).toString('ascii'), 'RIFF')
  assert.equal(get(state, '/fixture-media/artwork.svg').contentType, 'image/svg+xml')
})

test('the signup answers as the server does, gates included', () => {
  const state = api()
  const { token } = get(state, '/api/subscribe/token').json
  assert.match(token, /^fixture-subscribe-token-/)
  const ok = post(state, '/api/subscribe', { email: 'reader@example.com', formToken: token })
  assert.deepEqual(ok.json, { success: true, message: 'Check your email to confirm your subscription.' })
  assert.equal(state.signups, 1)
  assert.equal(post(state, '/api/subscribe', { email: 'not-an-address', formToken: token }).status, 400)
  assert.equal(post(state, '/api/subscribe', { email: 'bot@example.com', formToken: token, website: 'x' }).json.success, true)
  assert.equal(post(state, '/api/subscribe', { email: 'bot@example.com' }).json.success, true)
  assert.equal(state.signups, 1, 'the honeypot and a missing form token are accepted silently')
  assert.deepEqual(post(state, '/api/subscribe/confirm', { token: 't', email: 'reader@example.com' }).json, { success: true })
})

test('feedback answers as the server does, without storing anything', () => {
  const state = api()
  const { token } = get(state, '/api/feedback/token').json
  const story = state.fixtures.stories[0]
  assert.deepEqual(post(state, '/api/feedback', { category: 'general', message: 'Hello', formToken: token }).json, { success: true })
  assert.deepEqual(post(state, '/api/feedback', { category: 'correction', message: 'Typo', storyId: story.id, formToken: token }).json, { success: true })
  assert.equal(post(state, '/api/feedback', { category: 'correction', message: 'Typo', storyId: 'nope', formToken: token }).status, 400)
  assert.equal(post(state, '/api/feedback', { category: 'rant', message: 'x', formToken: token }).status, 400)
  assert.equal(post(state, '/api/feedback', { category: 'bug', message: '', formToken: token }).status, 400)
  const overview = state.fixtures.overviews.pages[0]
  assert.deepEqual(post(state, '/api/feedback', { category: 'correction', message: 'Wrong date', overviewId: overview.id, formToken: token }).json, { success: true })
  assert.deepEqual(post(state, '/api/feedback', { category: 'correction', message: 'Wrong date', overviewId: 'gone', formToken: token }).json, {
    success: false,
    message: 'This ongoing story is no longer on the site, so the report was not sent.',
  })
  assert.equal(state.feedback, 3)
})

test('unknown routes answer 404 and are marked unhandled', () => {
  const state = api()
  const answer = get(state, '/api/admin/stories')
  assert.equal(answer.status, 404)
  assert.equal(answer.handled, false)
  assert.equal(get(state, '/api/homepage').handled, true)
  assert.equal(post(state, '/api/auth/refresh', undefined).status, 401)
})

test('--fail and --delay apply to matching paths only', () => {
  const state = api({
    failures: [
      { path: '/api/homepage', status: 500 },
      { path: '/api/subscribe/token', status: 503, code: 'SIGNUPS_PAUSED' },
      { path: '/api/stories/*', status: 'drop' },
    ],
    delays: [{ path: '/api/issues*', ms: 1500 }],
  })
  const home = get(state, '/api/homepage')
  assert.equal(home.status, 500)
  assert.equal(home.injected, true)
  assert.deepEqual(get(state, '/api/subscribe/token').json, { error: 'Fixture failure (503)', code: 'SIGNUPS_PAUSED' })
  assert.equal(get(state, '/api/stories/some-slug').drop, true)
  assert.equal(get(state, '/api/stories').status, 200, 'the prefix needs the slash')
  assert.equal(get(state, '/api/issues/education').delayMs, 1500)
  assert.equal(get(state, '/api/sources').delayMs, 0)
  assert.equal(specMatches('/api/stories/*', '/api/stories/x/related'), true)
  assert.equal(specMatches('/api/stories', '/api/stories/x'), false)
})

test('CORS lets in only the site server', () => {
  const site = 'http://127.0.0.1:40003'
  assert.equal(corsHeaders(site, [site])['Access-Control-Allow-Origin'], site)
  assert.deepEqual(corsHeaders('https://example.com', [site]), {})
  assert.deepEqual(corsHeaders(undefined, [site]), {})
})

test('the fixture server listens on 127.0.0.1, answers 503 until its fixtures are in, and logs no bodies', async t => {
  const state = createApiState({ fixtures: null, apiOrigin: null })
  const log = []
  const site = 'http://127.0.0.1:40003'
  const server = await startFixtureServer({ state, allowedOrigins: () => [site], log })
  t.after(() => server.close())
  const origin = `http://127.0.0.1:${server.port}`
  assert.equal((await fetch(`${origin}/api/homepage`)).status, 503)
  state.apiOrigin = origin
  state.fixtures = buildFixtures(now, origin, product)
  const home = await fetch(`${origin}/api/homepage`, { headers: { Origin: site } })
  assert.equal(home.status, 200)
  assert.equal(home.headers.get('access-control-allow-origin'), site)
  assert.equal((await home.json()).issues.length, 4)
  const signup = await fetch(`${origin}/api/subscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'reader@example.com' }),
  })
  assert.equal(signup.status, 200)
  assert.deepEqual(log, [
    { method: 'GET', path: '/api/homepage', status: 200, handled: true, injected: false },
    { method: 'POST', path: '/api/subscribe', status: 200, handled: true, injected: false },
  ])
  assert.ok(!JSON.stringify(log).includes('reader@example.com'), 'no request body is kept')
})
