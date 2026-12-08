import { beforeEach, expect, it, vi } from 'vitest'
import prisma from '../lib/prisma.js'
import { createFeed, createIssue, createStory, describeDb, setEmbedding, useTestDatabase } from '../test/db/harness.js'
import type { PassWrite } from './passWrites.js'
import type { Pool, PoolFact, PoolSource } from './researchPool.js'

// The module is on while its gate is open and its job enabled; research passes' gate is the real one, closed (overviews do not wait for it).
// The stands have a gate of their own, closed unless a test opens it.
const gate = vi.hoisted(() => ({ closed: 'closed for the test' as string | null, stands: 'closed for the test' as string | null }))
vi.mock('./overviewGate.js', () => ({
  get OVERVIEW_EVAL_GATE() {
    return gate.closed
  },
}))
vi.mock('./overviewStandsGate.js', () => ({
  get OVERVIEW_STANDS_GATE() {
    return gate.stands
  },
}))
vi.mock('./embedding.js', () => ({
  generateEmbeddingForContent: vi.fn(),
  generateSearchEmbedding: vi.fn(async () => {
    throw new Error('no embeddings in this test')
  }),
  ensureEmbedding: vi.fn(),
  ensureEmbeddings: vi.fn(),
}))
// The real caches, behind a spy: which ones a change empties
vi.mock('../lib/publicCaches.js', async importOriginal => {
  const actual = await importOriginal<typeof import('../lib/publicCaches.js')>()
  return { ...actual, clearPublicCaches: vi.fn(actual.clearPublicCaches) }
})

const { clearPublicCaches } = await import('../lib/publicCaches.js')
const { editorAction } = await import('./overviewLifecycle.js')
const { publicOverview, publicOverviewHead, publicOverviewList, servedOverview, storyTimeline, withOverview } = await import('./overviewPublic.js')
const { homepageOngoing, servedOverviewList } = await import('./overviewPublicList.js')
const { OVERVIEW_LINK_CACHES, forgetOverviewLinks } = await import('./overviewCaches.js')
const { overviewReport } = await import('./overviewReport.js')
const { forgetOverviewStep } = await import('./overviewQueue.js')
const { PUBLIC_OVERVIEW, isPublicOverview, publicOverviewSql } = await import('./overviewPublicRule.js')
const { reviewDue } = await import('./overviewStatus.js')
const { overviewStates } = await import('./overviewUpkeepInput.js')
const { getHomepageData, getPublishedStories, getPublishedStoryBySlug } = await import('./publicStories.js')
const { getRelatedStories } = await import('./relatedStories.js')
const { storePassResult } = await import('./researchPassLifecycle.js')
const { buildContent } = await import('./newsletter.js')
const { config } = await import('../config.js')

const DAY = 86_400_000
const charter = { in: 'The Ebola outbreak in Ituri.', out: ['Ebola in Uganda'], endEvent: 'The ministry declares it over' }

async function switchOn(on: boolean, stands = false) {
  gate.closed = on ? null : 'closed for the test'
  gate.stands = stands ? null : 'closed for the test'
  // Written past `updateJob`, so the step's flag kept in memory is forgotten here
  forgetOverviewStep()
  await prisma.jobRun.upsert({
    where: { jobName: 'link_overviews' },
    create: { jobName: 'link_overviews', cronExpression: '30 1 * * *', enabled: on },
    update: { enabled: on },
  })
}

let seq = 0
async function stories(n: number, issueSlug?: string) {
  const issue = await createIssue(issueSlug ? { slug: issueSlug } : {})
  const feed = await createFeed(issue.id)
  return Promise.all(
    Array.from({ length: n }, (_, i) =>
      createStory({
        feedId: feed.id,
        issueId: issue.id,
        status: 'published',
        slug: `story-${++seq}`,
        title: `Story ${seq}`,
        summary: `What story ${seq} reports.`,
        emotionTag: 'calm',
        datePublished: new Date(Date.now() - (n - i) * DAY),
      }),
    ),
  )
}

async function overview(storyIds: string[], over: Partial<{ scope: 'single' | 'forming' | 'ongoing'; hidden: boolean; slug: string | null }> = {}) {
  const o = await prisma.overview.create({
    data: {
      title: 'Ebola in Ituri',
      slug: `ebola-${++seq}`,
      charter,
      charterModel: 'gpt-6.1-sol',
      charterPromptVersion: 'v',
      foundedAt: new Date(Date.now() - 30 * DAY),
      lastEntryAt: new Date(Date.now() - DAY),
      scope: 'ongoing',
      ...over,
    },
  })
  for (const [i, storyId] of storyIds.entries())
    await prisma.overviewEntry.create({
      data: { overviewId: o.id, storyId, role: i === 0 ? 'turning_point' : 'routine', roleKind: i === 0 ? 'response' : null, joinedBy: 'pipeline' },
    })
  return o
}

const source = (ref: string): PoolSource => ({
  id: null,
  ref,
  origin: 'search',
  earlierStoryId: null,
  url: `https://${ref.toLowerCase()}.example/report`,
  outlet: `Outlet ${ref}`,
  title: `Title ${ref}`,
  date: '2026-11-12',
  kind: 'news-report',
  country: 'DR Congo',
  relation: 'same-development',
  favicon: null,
  usedRawContent: false,
  voices: [],
  optOutChecked: true,
  firstPassId: null,
})

const structured = {
  value: 212,
  valueHigh: null,
  unit: 'people',
  approx: 'exact' as const,
  provisional: false,
  counted: 'deaths',
  place: 'Ituri',
  asOf: new Date(Date.now() - 2 * DAY).toISOString().slice(0, 10),
  credited: 'WHO',
  creditedKind: 'official' as const,
  validity: 'slow' as const,
  by: { model: 'test-small', promptVersion: 'str00001' },
}

/** A first pass's pool for the story: sources S1 and S2, one supported structured fact each, by row id. */
async function pool(storyId: string): Promise<Map<string, string>> {
  const pass = await prisma.researchPass.create({ data: { storyId, number: 1, trigger: 'pipeline', kind: 'first', costUsd: 0.4 }, select: { id: true } })
  const fact = (ref: string): PoolFact => ({
    id: null,
    ref,
    sourceRef: ref.replace(/F\d+$/, ''),
    reusedFromId: null,
    supportingSentence: `Sentence of ${ref}.`,
    passage: null,
    supportFound: true,
    statement: `Statement of ${ref}.`,
    measures: '',
    slot: null,
    structured,
    extractedBy: { model: 'test-small', promptVersion: 'ext00001' },
    verdict: 'supported',
    verdictProblem: null,
    checkedBy: { model: 'm', promptVersion: 'v', passId: pass.id },
    status: 'unreviewed',
    firstPassId: null,
    drop: null,
  })
  const p: Pool = { sources: [source('S1'), source('S2')], facts: [fact('S1F1'), fact('S2F1')], searches: [], dropped: [] }
  const write: PassWrite = {
    storyId,
    passId: pass.id,
    pool: p,
    changed: [],
    version: null,
    boxes: [],
    boxFacts: new Map(),
    writer: null,
    pass: { status: 'completed', outcome: 'written', verdict: 'keep', modelUsd: 0.1, credits: 4, costUsd: 0.132, record: { steps: 1 }, error: null },
    now: new Date(),
  }
  await prisma.$transaction(tx => storePassResult(tx, write))
  const rows = await prisma.poolFact.findMany({ where: { storyId }, select: { id: true, ref: true } })
  return new Map(rows.map(r => [r.ref, r.id]))
}

describeDb('public overviews (PostgreSQL)', () => {
  useTestDatabase()
  beforeEach(() => vi.mocked(clearPublicCaches).mockClear())

  it('serves nothing while the module is off: no field, no page, no list, no preview', async () => {
    await switchOn(false)
    const [a, b, c] = await stories(3)
    const o = await overview([a!.id, b!.id, c!.id])
    expect((await withOverview([a!])).map(s => s.overview)).toEqual([null])
    expect(await publicOverview(o.slug!)).toBeNull()
    expect(await publicOverviewHead(o.slug!)).toBeNull()
    expect(await publicOverviewList()).toEqual({ on: false, overviews: [] })
    expect(await overviewReport(o.id)).toBeNull()

    // On, but the gates closed again: still nothing
    await switchOn(true)
    gate.closed = 'closed again'
    expect((await withOverview([a!]))[0]!.overview).toBeNull()
  })

  it('sets the field only for a story in an ongoing overview that is not hidden, on every public story path', async () => {
    await switchOn(true)
    const [a, b, c, d, e, f, g] = await stories(7, 'planet-climate')
    const pub = await overview([a!.id, b!.id, c!.id])
    await overview([d!.id, e!.id], { scope: 'forming', slug: null })
    await overview([f!.id], { scope: 'single', slug: null })
    await overview([g!.id], { hidden: true })
    const link = { slug: pub.slug, title: 'Ebola in Ituri', stories: 3, activity: { earlier: 0, stories: expect.any(Array) } }

    const linked = await withOverview([a!, d!, f!, g!])
    expect(linked.map(s => s.overview)).toEqual([link, null, null, null])

    const list = await getPublishedStories({ pageSize: 25 })
    expect(new Map(list.data.map(s => [s.id, s.overview]))).toEqual(new Map([a, b, c, d, e, f, g].map(s => [s!.id, [a, b, c].includes(s) ? link : null])))
    const searched = await getPublishedStories({ search: 'Story' })
    expect(searched.data.find(s => s.id === a!.id)?.overview).toEqual(link)
    expect((await getPublishedStoryBySlug(a!.slug!))?.overview).toEqual(link)
    expect((await getPublishedStoryBySlug(d!.slug!))?.overview).toBeNull()
    const home = await getHomepageData(['planet-climate'])
    expect(home.storiesByIssue['planet-climate']!.calm.find(s => s.id === b!.id)?.overview).toEqual(link)

    await setEmbedding(d!.id, 0)
    await setEmbedding(a!.id, 1)
    expect((await getRelatedStories(d!.slug!)).find(s => s.id === a!.id)?.overview).toEqual(link)
  })

  it("serves a story's compact timeline from its overview's page: the first story, the latest turns, this story", async () => {
    await switchOn(false)
    const [a, b, c, d, e] = await stories(5)
    const o = await overview([a!.id, b!.id, c!.id, d!.id, e!.id])
    expect(await storyTimeline(d!.slug!)).toBeNull()

    await switchOn(true)
    const t = await storyTimeline(d!.slug!)
    expect(t).toMatchObject({ overview: { slug: o.slug, title: 'Ebola in Ituri', stories: 5 }, hidden: 1, later: 1 })
    // a is the turning point that began it; with a newer story, c, routine, fills the one recent row
    expect(t!.rows.map(r => [r.slug, r.began, r.current])).toEqual([
      [a!.slug, true, false],
      [c!.slug, false, false],
      [d!.slug, false, true],
    ])
    // The latest story, e, spelled out after this one
    expect(t!.after.map(r => [r.slug, r.skipped])).toEqual([[e!.slug, 0]])
    expect(t!.rows[0]).toMatchObject({ title: a!.title, role: 'turning_point', roleKind: 'response' })
    expect(await storyTimeline('no-such-story')).toBeNull()
    const [alone] = await stories(1)
    expect(await storyTimeline(alone!.slug!)).toBeNull()
  })

  it("links a newsletter story's line to its ongoing story's timeline only while it is public", async () => {
    await switchOn(false)
    const [a, b] = await stories(2)
    const o = await overview([a!.id, b!.id])
    const link = `[ongoing story timeline](${config.siteUrl}/ongoing/${o.slug})`
    expect(await buildContent({ selectedStoryIds: [a!.id] })).not.toContain('ongoing story timeline')
    await switchOn(true)
    // A researched story's sources line follows, as its own paragraph (the cards' count: the original and its outside sources)
    const outlets = ['DW', 'BBC', 'PBS'].map(name => ({ name, host: `${name.toLowerCase()}.example`, url: null }))
    await prisma.story.update({ where: { id: a!.id }, data: { sourceSummary: { count: 3, outlets } } })
    const content = await buildContent({ selectedStoryIds: [a!.id] })
    const lines = content.split('\n')
    const meta = lines.findIndex(l => l.includes('[original article]'))
    expect(lines[meta]).toMatch(new RegExp(`· ${link.replace(/[[\]().?/]/g, '\\$&')}$`))
    expect(lines.slice(meta + 1, meta + 3)).toEqual(['', expect.stringMatching(/^Based on 4 sources: .+, DW, BBC \+1$/)])
  })

  it("lists the homepage sections' open ongoing stories, each in its issue's section or its parent's, with its newest story's tone", async () => {
    await switchOn(false)
    const [a, b] = await stories(2, 'planet-climate')
    const climate = await overview([a!.id, b!.id])
    expect(await homepageOngoing(['planet-climate'])).toEqual([])

    await switchOn(true)
    const parent = await prisma.issue.findUniqueOrThrow({ where: { slug: 'planet-climate' } })
    await prisma.overview.update({ where: { id: climate.id }, data: { issueId: parent.id } })
    const [c] = await stories(1, 'oceans')
    await prisma.issue.update({ where: { slug: 'oceans' }, data: { parentId: parent.id } })
    await prisma.story.update({ where: { id: c!.id }, data: { emotionTag: 'scary' } })
    const oceans = await overview([c!.id])
    await prisma.overview.update({ where: { id: oceans.id }, data: { issueId: (await prisma.issue.findUniqueOrThrow({ where: { slug: 'oceans' } })).id } })
    const [d] = await stories(1, 'elsewhere')
    const quiet = await overview([d!.id], { slug: `quiet-${seq}` })
    await prisma.overview.update({ where: { id: quiet.id }, data: { status: 'quiet' } })
    clearPublicCaches(OVERVIEW_LINK_CACHES)
    vi.mocked(clearPublicCaches).mockClear()

    const listed = await homepageOngoing(['planet-climate', 'human-development'])
    expect(listed.map(o => [o.slug, o.section, o.stories, o.latestTone]).sort()).toEqual(
      [
        [climate.slug, 'planet-climate', 2, 'calm'],
        [oceans.slug, 'planet-climate', 1, 'negative'],
      ].sort(),
    )
    // Each with its activity and its newest story
    const ofClimate = listed.find(o => o.slug === climate.slug)!
    expect(ofClimate.latest).toEqual({ slug: b!.slug, title: b!.title, datePublished: b!.datePublished })
    expect(ofClimate.activity.stories.map(s => s.datePublished)).toEqual([a!.datePublished, b!.datePublished])
  })

  it('lists every open ongoing story of a section for the homepage, not only the first six', async () => {
    await switchOn(true)
    forgetOverviewLinks()
    const made = []
    for (const [i, s] of (await stories(8, 'planet-climate')).entries()) made.push(await overview([s.id], { slug: `climate-${i}` }))
    const climate = await prisma.issue.findUniqueOrThrow({ where: { slug: 'planet-climate' } })
    await prisma.overview.updateMany({ where: { id: { in: made.map(o => o.id) } }, data: { issueId: climate.id } })
    expect(await homepageOngoing(['planet-climate'])).toHaveLength(8)
  })

  it('serves the page: header, timeline newest first with summaries, roles and Updates, and the stands as served now with their sources', async () => {
    await switchOn(true, true)
    const [a, b, c] = await stories(3)
    const o = await overview([a!.id, b!.id, c!.id])
    const facts = await pool(c!.id)
    await prisma.articleVersion.create({
      data: {
        storyId: c!.id,
        number: 2,
        kind: 'update',
        status: 'current',
        research: { paragraphs: [], whyThisMatters: [], caveats: [], quoteSourceId: null, sources: [] },
        changes: [],
        note: { text: 'Officials revised the count.', citations: [] },
      },
    })
    await prisma.overviewStands.create({
      data: {
        overviewId: o.id,
        number: 1,
        sentences: [
          { text: 'Deaths reached 212.', facts: [facts.get('S1F1'), facts.get('S2F1')] },
          { text: 'A fact gone since.', facts: ['no-such-fact'] },
        ],
        doing: [{ text: 'Vaccination goes on.', facts: [facts.get('S2F1')] }],
        asOf: new Date(),
        model: 'gpt-6-luna',
        promptVersion: 'v',
      },
    })

    const page = await publicOverview(o.slug!)
    expect(page).toMatchObject({ id: o.id, slug: o.slug, title: 'Ebola in Ituri', status: 'open', stories: 3, closedReason: null })
    expect(page!.entries.map(e => e.slug)).toEqual([c!.slug, b!.slug, a!.slug])
    expect(page!.entries.map(e => e.summary)).toEqual([c!.summary, b!.summary, a!.summary])
    expect(page!.entries[2]).toMatchObject({ role: 'turning_point', roleKind: 'response' })
    expect(page!.entries[0]!.updates).toEqual([{ date: expect.any(String), note: 'Officials revised the count.' }])
    expect(page!.stands!.sentences).toEqual([
      {
        text: 'Deaths reached 212.',
        citations: [
          { sourceId: 'S1', sentence: 'Sentence of S1F1.' },
          { sourceId: 'S2', sentence: 'Sentence of S2F1.' },
        ],
      },
    ])
    expect(page!.stands!.doing).toEqual([{ text: 'Vaccination goes on.', citations: [{ sourceId: 'S2', sentence: 'Sentence of S2F1.' }] }])
    expect(page!.sources.map(s => [s.id, s.outlet, s.host, s.via])).toEqual([
      ['S1', 'Outlet S1', 's1.example', { slug: c!.slug, title: c!.title }],
      ['S2', 'Outlet S2', 's2.example', { slug: c!.slug, title: c!.title }],
    ])
    expect(page!.aiGenerated).toMatchObject({ fields: ['title', 'stands', 'entries'], models: ['gpt-6.1-sol', 'gpt-6-luna'] })

    // An unpublished member leaves the page before the job runs, with the lines only its facts cite
    await prisma.story.update({ where: { id: c!.id }, data: { status: 'rejected' } })
    const after = await publicOverview(o.slug!)
    expect(after!.entries.map(e => e.slug)).toEqual([b!.slug, a!.slug])
    expect(after!.stands).toBeNull()
    expect(after!.aiGenerated.fields).toEqual(['title', 'entries'])
    // Its current stands still counts toward the last change, served or not, on the page as in the list
    const listed = (await publicOverviewList()).overviews.find(x => x.slug === o.slug)
    expect(after!.lastChange).toEqual(listed!.lastChange)
  })

  it('serves no stands while their gate is closed: no lines, no sources, no stands marker, and their writing no change on the page, the list or the preview', async () => {
    await switchOn(true)
    const [a, b, c] = await stories(3)
    const o = await overview([a!.id, b!.id, c!.id])
    const facts = await pool(c!.id)
    // A current version written after the last story, which would be served and would be the last change
    await prisma.overviewStands.create({
      data: {
        overviewId: o.id,
        number: 1,
        sentences: [{ text: 'Deaths reached 212.', facts: [facts.get('S1F1')] }],
        doing: [{ text: 'Vaccination goes on.', facts: [facts.get('S2F1')] }],
        asOf: new Date(),
        writtenAt: new Date(),
        model: 'gpt-6-luna',
        promptVersion: 'v',
      },
    })
    const lastStory = o.lastEntryAt!

    const page = await publicOverview(o.slug!)
    expect(page).toMatchObject({ stands: null, sources: [], lastChange: lastStory })
    expect(page!.aiGenerated).toMatchObject({ fields: ['title', 'entries'], models: ['gpt-6.1-sol'] })
    expect((await publicOverviewHead(o.slug!))!.lastChange).toEqual(lastStory)
    expect((await publicOverviewList()).overviews.find(x => x.slug === o.slug)!.lastChange).toEqual(lastStory)

    // The same rows with the gate open: served, marked and counted
    gate.stands = null
    const open = await publicOverview(o.slug!)
    expect(open!.stands!.sentences.map(s => s.text)).toEqual(['Deaths reached 212.'])
    expect(open!.aiGenerated.fields).toEqual(['title', 'stands', 'entries'])
    expect(open!.lastChange.getTime()).toBeGreaterThan(lastStory.getTime())
    expect((await publicOverviewHead(o.slug!))!.lastChange).toEqual(open!.lastChange)
    expect((await publicOverviewList()).overviews.find(x => x.slug === o.slug)!.lastChange).toEqual(open!.lastChange)
  })

  it('answers no page for an overview that is not public, and lists the public ones most recently changed first', async () => {
    await switchOn(true)
    const [a, b, c, d, e, f] = await stories(6)
    const older = await overview([a!.id, b!.id], { slug: 'older' })
    await prisma.overview.update({ where: { id: older.id }, data: { lastEntryAt: new Date(Date.now() - 10 * DAY) } })
    const newer = await overview([c!.id, d!.id], { slug: 'newer' })
    const forming = await overview([e!.id, f!.id], { scope: 'forming', slug: 'forming' })
    expect(await publicOverview(forming.slug!)).toBeNull()
    await prisma.overview.update({ where: { id: newer.id }, data: { hidden: true } })
    expect(await publicOverview('newer')).toBeNull()
    await prisma.overview.update({ where: { id: newer.id }, data: { hidden: false } })

    const list = await publicOverviewList()
    expect(list.on).toBe(true)
    expect(list.overviews.map(o => [o.slug, o.stories])).toEqual([
      ['newer', 2],
      ['older', 2],
    ])
  })

  it('counts in the list and the header only the stories the page shows, which have a page', async () => {
    await switchOn(true)
    const [a, b, c] = await stories(3)
    const [noPage] = await stories(1)
    await prisma.story.update({ where: { id: noPage!.id }, data: { slug: null } })
    const o = await overview([a!.id, b!.id, c!.id, noPage!.id], { slug: 'counted' })

    const page = await publicOverview(o.slug!)
    expect(page!.entries).toHaveLength(3)
    expect(page!.stories).toBe(3)
    expect((await publicOverviewHead(o.slug!))!.stories).toBe(3)
    expect((await publicOverviewList()).overviews.find(x => x.slug === 'counted')!.stories).toBe(3)
    // The story's field gives the same count, and its activity the same stories
    const field = (await withOverview([a!]))[0]!.overview!
    expect(field).toMatchObject({ slug: 'counted', title: 'Ebola in Ituri', stories: 3 })
    expect(field.activity.earlier + field.activity.stories.length).toBe(field.stories)
  })

  it("serves a story's field with its overview's activity: the window's stories oldest first with their turning points, the older ones counted", async () => {
    await switchOn(true)
    const [a, b, c] = await stories(3)
    // a, the turning point that began it, is older than the window
    await prisma.story.update({ where: { id: a!.id }, data: { datePublished: new Date(Date.now() - (config.overviews.activityDays + 5) * DAY) } })
    await overview([a!.id, b!.id, c!.id])
    const field = (await withOverview([c!]))[0]!.overview!
    expect(field.stories).toBe(3)
    expect(field.activity).toEqual({
      earlier: 1,
      stories: [
        { datePublished: b!.datePublished, turningPoint: false },
        { datePublished: c!.datePublished, turningPoint: false },
      ],
    })
  })

  it('serves the list with each overview’s section, activity, newest stories, latest tone and summary, and runs none of that for the plain list', async () => {
    await switchOn(true)
    forgetOverviewLinks()
    const [a, b, c, d, e, f, g] = await stories(7, 'planet-climate')
    const parent = await prisma.issue.findUniqueOrThrow({ where: { slug: 'planet-climate' } })
    const sub = await createIssue({ slug: 'oceans', parentId: parent.id })
    const o = await overview([a!.id, b!.id, c!.id, d!.id, e!.id, f!.id, g!.id], { slug: 'oceans-heat' })
    await prisma.overview.update({ where: { id: o.id }, data: { issueId: sub.id } })
    await prisma.story.update({ where: { id: g!.id }, data: { emotionTag: 'scary' } })

    const entries = vi.spyOn(prisma.overviewEntry, 'findMany')
    const reads = vi.spyOn(prisma.story, 'findMany')
    const plain = await publicOverviewList()
    expect(entries).not.toHaveBeenCalled()
    expect(reads).not.toHaveBeenCalled()
    expect(plain.overviews[0]).toMatchObject({
      slug: 'oceans-heat',
      area: { name: sub.name, slug: 'oceans' },
      section: { name: parent.name, slug: 'planet-climate' },
    })
    expect(plain.overviews[0]).not.toHaveProperty('activity')
    entries.mockRestore()
    reads.mockRestore()

    const [served] = (await servedOverviewList()).overviews
    expect(served).toMatchObject({ slug: 'oceans-heat', section: { slug: 'planet-climate' }, latestTone: 'negative', latestSummary: g!.summary })
    expect(served!.activity.earlier).toBe(0)
    expect(served!.activity.stories.map(s => s.turningPoint)).toEqual([true, false, false, false, false, false, false])
    expect(served!.recent.map(r => r.slug)).toEqual([g, f, e, d, c, b].map(s => s!.slug))
    expect(served!.recent[0]).toEqual({ slug: g!.slug, title: g!.title, datePublished: g!.datePublished, roleKind: null })
  })

  it('filters the served list by an issue, the area or its section, before the limit applies', async () => {
    await switchOn(true)
    forgetOverviewLinks()
    const [a, b] = await stories(2, 'planet-climate')
    const parent = await prisma.issue.findUniqueOrThrow({ where: { slug: 'planet-climate' } })
    const [c, d] = await stories(2, 'oceans')
    const sub = await prisma.issue.update({ where: { slug: 'oceans' }, data: { parentId: parent.id } })
    const [e, f] = await stories(2, 'human-development')
    const climate = await overview([a!.id, b!.id], { slug: 'climate' })
    await prisma.overview.update({ where: { id: climate.id }, data: { issueId: parent.id, lastEntryAt: new Date(Date.now() - 5 * DAY) } })
    const oceans = await overview([c!.id, d!.id], { slug: 'oceans' })
    await prisma.overview.update({ where: { id: oceans.id }, data: { issueId: sub.id, lastEntryAt: new Date(Date.now() - 3 * DAY) } })
    const people = await overview([e!.id, f!.id], { slug: 'people' })
    await prisma.overview.update({
      where: { id: people.id },
      data: { issueId: (await prisma.issue.findUniqueOrThrow({ where: { slug: 'human-development' } })).id },
    })

    const slugs = async (limit?: number, issue?: string) => (await servedOverviewList(limit, issue)).overviews.map(o => o.slug)
    expect(await slugs()).toEqual(['people', 'oceans', 'climate'])
    expect(await slugs(undefined, 'planet-climate')).toEqual(['oceans', 'climate'])
    expect(await slugs(undefined, 'oceans')).toEqual(['oceans'])
    // The limit counts the issue's own, not the whole list's
    expect(await slugs(1, 'planet-climate')).toEqual(['oceans'])
    expect(await slugs(undefined, 'no-such-issue')).toEqual([])
  })

  it('serves the list from memory until a link-removing write or the switch-off empties it; limit 0 answers only whether it is on', async () => {
    await switchOn(true)
    forgetOverviewLinks()
    const [a, b, c, d, e, f] = await stories(6)
    const first = await overview([a!.id, b!.id, c!.id], { slug: 'first' })
    expect((await servedOverviewList()).overviews.map(o => o.slug)).toEqual(['first'])

    // A newly public overview waits for the list to expire
    await overview([d!.id, e!.id, f!.id], { slug: 'second' })
    expect((await servedOverviewList()).overviews.map(o => o.slug)).toEqual(['first'])
    expect(await servedOverviewList(0)).toEqual({ on: true, overviews: [] })

    // Hiding one takes its link away: the list is read again at once
    await editorAction({ kind: 'hide', overviewId: first.id, hidden: true }, 'editor-1')
    expect((await servedOverviewList()).overviews.map(o => o.slug)).toEqual(['second'])

    // Switching the step off (updateJob empties the same caches, routes/admin/jobs.test.ts)
    await prisma.jobRun.update({ where: { jobName: 'link_overviews' }, data: { enabled: false } })
    forgetOverviewStep()
    forgetOverviewLinks()
    expect(await servedOverviewList()).toEqual({ on: false, overviews: [] })
  })

  it('serves a page from memory until a link-removing write empties it, and keeps no missing page', async () => {
    await switchOn(true)
    forgetOverviewLinks()
    const [a, b, c] = await stories(3)
    expect(await servedOverview('kept')).toBeNull()
    const o = await overview([a!.id, b!.id, c!.id], { slug: 'kept' })
    // Not kept while missing: found as soon as it is public
    expect((await servedOverview('kept'))!.entries).toHaveLength(3)
    await prisma.story.update({ where: { id: c!.id }, data: { titleLabel: 'Changed meanwhile' } })
    expect((await servedOverview('kept'))!.entries.map(e => e.titleLabel)).not.toContain('Changed meanwhile')
    const entry = await prisma.overviewEntry.findFirstOrThrow({ where: { storyId: a!.id } })
    await editorAction({ kind: 'detach', overviewId: o.id, entryId: entry.id }, 'editor-1')
    expect((await servedOverview('kept'))!.entries).toHaveLength(2)
  })

  it('holds one answer to what is public in code, in the Prisma filter and in SQL', async () => {
    const cases = [
      { scope: 'ongoing', hidden: false, slug: 'p1' },
      { scope: 'ongoing', hidden: true, slug: 'p2' },
      { scope: 'ongoing', hidden: false, slug: null },
      { scope: 'forming', hidden: false, slug: 'p4' },
      { scope: 'single', hidden: false, slug: null },
    ] as const
    const made = []
    for (const c of cases) made.push(await overview([], c))
    const byCode = made.filter(o => isPublicOverview(o)).map(o => o.id)
    const byPrisma = (await prisma.overview.findMany({ where: PUBLIC_OVERVIEW, select: { id: true } })).map(o => o.id)
    const bySql = (await prisma.$queryRaw<{ id: string }[]>`SELECT o.id FROM overviews o WHERE ${publicOverviewSql('o')}`).map(o => o.id)
    expect(byCode).toHaveLength(1)
    expect(byPrisma.sort()).toEqual(byCode.sort())
    expect(bySql.sort()).toEqual(byCode.sort())
  })

  it('names only caches that exist: forgetting the links empties every one of them', async () => {
    await Promise.all([
      import('./homepage.js'),
      import('./linkPreview.js'),
      import('../routes/public/sitemap.js'),
      import('../routes/public/feed.js'),
      import('./glossaryPublic.js'),
    ])
    const cleared = clearPublicCaches(OVERVIEW_LINK_CACHES).map(c => c.name)
    expect(cleared.sort()).toEqual([...OVERVIEW_LINK_CACHES].sort())
  })

  it('queues one review for a reader’s reports within 7 days, which the job then owes', async () => {
    await switchOn(true)
    const [a, b, c] = await stories(3)
    const o = await overview([a!.id, b!.id, c!.id])
    await prisma.overview.update({ where: { id: o.id }, data: { reviewedAt: new Date(Date.now() - 2 * DAY), entriesAtLastReview: 3 } })
    const report = async (queuesReview: boolean, createdAt = new Date()) =>
      prisma.feedback.create({ data: { category: 'correction', message: 'x', ipHash: 'h', overviewId: o.id, queuesReview, createdAt } })

    expect(await overviewReport(o.id)).toEqual({ queuesReview: true })
    await report(true)
    expect(await overviewReport(o.id)).toEqual({ queuesReview: false })
    await report(false)
    const [state] = await overviewStates(prisma, new Date())
    expect(reviewDue(state!, { now: new Date() })).toBe('report')

    // A review after it answers it; 7 days after the queued one, a report queues again
    await prisma.overview.update({ where: { id: o.id }, data: { reviewedAt: new Date() } })
    const [reviewed] = await overviewStates(prisma, new Date())
    expect(reviewDue(reviewed!, { now: new Date() })).toBeNull()
    await prisma.feedback.updateMany({ where: { overviewId: o.id }, data: { createdAt: new Date(Date.now() - 8 * DAY) } })
    expect(await overviewReport(o.id)).toEqual({ queuesReview: true })

    const hidden = await overview([], { hidden: true })
    expect(await overviewReport(hidden.id)).toBeNull()
  })

  it('empties the caches that hold links when an editor hides a public overview or detaches its story, not when it unhides', async () => {
    await switchOn(true)
    const [a, b, c] = await stories(3)
    const o = await overview([a!.id, b!.id, c!.id])
    await editorAction({ kind: 'hide', overviewId: o.id, hidden: true }, 'editor-1')
    expect(vi.mocked(clearPublicCaches)).toHaveBeenCalledWith(OVERVIEW_LINK_CACHES)
    vi.mocked(clearPublicCaches).mockClear()
    await editorAction({ kind: 'hide', overviewId: o.id, hidden: false }, 'editor-1')
    expect(vi.mocked(clearPublicCaches)).not.toHaveBeenCalled()
    const entry = await prisma.overviewEntry.findFirstOrThrow({ where: { storyId: a!.id } })
    await editorAction({ kind: 'detach', overviewId: o.id, entryId: entry.id }, 'editor-1')
    expect(vi.mocked(clearPublicCaches)).toHaveBeenCalledWith(OVERVIEW_LINK_CACHES)
    expect((await withOverview([a!]))[0]!.overview).toBeNull()
  })
})
