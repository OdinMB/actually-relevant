import { beforeEach, expect, it, vi } from 'vitest'
import prisma from '../lib/prisma.js'
import { ZERO_USAGE } from '../lib/llmUsage.js'
import { createFeed, createIssue, createStory, describeDb, useTestDatabase } from '../test/db/harness.js'
import type { StructuredCallResult } from '../services/structuredCall.js'
import type { FactCheck, Extraction } from '../schemas/research.js'
import type { EntryDraft, Helps, Merge, Naming } from '../schemas/glossary.js'
import type { GlossaryCalls } from './buildGlossary.js'

vi.mock('../lib/notify.js', () => ({ notify: vi.fn(async () => {}) }))

const { runBuildGlossaryJob } = await import('./buildGlossary.js')
const { forgetGlossarySwitch } = await import('../services/glossarySwitch.js')
const { publicGlossaryHead, publicGlossaryList, publicGlossaryPage, publicGlossarySitemap, publicStoryGlossary } = await import('../services/glossaryPublic.js')
const { adminGlossary, adminGlossaryMatches, removeGlossaryEntry, removeGlossaryMatch } = await import('../services/glossaryAdmin.js')
const { getPublishedStoryBySlug } = await import('../services/publicStories.js')

const DAY = 86_400_000
const NOW = new Date('2026-12-03T02:00:00Z')

const ok = <T>(parsed: T, model = 'scripted-model'): StructuredCallResult<T> => ({ parsed, outcome: 'ok', usage: ZERO_USAGE, costUsd: 0.001, model })

async function switchOn(on: boolean) {
  await prisma.jobRun.upsert({
    where: { jobName: 'build_glossary' },
    create: { jobName: 'build_glossary', cronExpression: '30 1 * * *', enabled: on },
    update: { enabled: on },
  })
  forgetGlossarySwitch(!on)
}

const extraction = (facts: string[]): Extraction => ({
  usable: true,
  relation: 'background',
  kind: 'analysis',
  outlet: 'Outlet',
  country: 'unknown',
  facts: facts.map(f => ({ statement: f, supportingSentence: `${f} (sentence)`, measures: '' })),
  voices: [],
})

const allSupported = (): StructuredCallResult<FactCheck> =>
  ok({ items: [1, 2, 3, 4].map(number => ({ number, supported: true, problem: '', key: false, copiedSentence: '', followsSource: '' })) })

/** Scripted calls: what each story names (by title), the merge's answer, one entry, and the verdicts (by title). */
function scripted(named: Record<string, string[]>, verdicts: Record<string, Helps['entries'][number]['verdict']>) {
  const counts = { naming: 0, merge: 0, write: 0, helps: 0 }
  const calls: GlossaryCalls = {
    naming: async prompt => {
      counts.naming++
      const stories = [...prompt.matchAll(/<STORY id="([^"]+)">\n([^\n]*)/g)].map(m => ({ id: m[1]!, terms: named[m[2]!] ?? [] }))
      return ok<Naming>({ stories })
    },
    merge: async () => {
      counts.merge++
      return ok<Merge>({
        terms: [
          { term: 'El Niño', headword: 'El Niño', household: false },
          { term: 'United Nations', headword: 'United Nations', household: true },
        ],
      })
    },
    entry: {
      search: async () => ({
        results: [
          { url: 'https://noaa.example/enso', title: 'ENSO', date: '2026-10-01', text: 'Text one.' },
          { url: 'https://met.example/el-nino', title: 'El Niño', date: '2026-09-01', text: 'Text two.' },
        ],
      }),
      extract: async (_h, s) => ok(extraction(s.url.includes('noaa') ? ['A warming of the Pacific.', 'It shifts rain.'] : ['It recurs every few years.'])),
      write: async () => {
        counts.write++
        return ok<EntryDraft>(
          {
            headword: 'El Niño',
            aliases: ['El Nino'],
            sentences: [
              { text: 'El Niño is a warming of the central Pacific.', factIds: ['S1F1'] },
              { text: 'It shifts rainfall around the world.', factIds: ['S1F2'] },
              { text: 'It recurs every few years.', factIds: ['S2F1'] },
            ],
          },
          'large-model',
        )
      },
      check: async () => allSupported(),
    },
    helps: async prompt => {
      counts.helps++
      const title = Object.keys(verdicts).find(t => prompt.includes(t))
      return ok<Helps>({ entries: [{ ref: 'G1', verdict: title ? verdicts[title]! : 'passing', why: 'scripted' }] })
    },
  }
  return { calls, counts }
}

let seq = 0
async function publishedStories(specs: { title: string; summary: string; daysAgo: number }[]) {
  const issue = await createIssue()
  const feed = await createFeed(issue.id)
  return Promise.all(
    specs.map(s =>
      createStory({
        feedId: feed.id,
        issueId: issue.id,
        status: 'published',
        slug: `story-${++seq}`,
        title: s.title,
        summary: s.summary,
        datePublished: new Date(NOW.getTime() - s.daysAgo * DAY),
      }),
    ),
  )
}

describeDb('the glossary job and what readers get (PostgreSQL)', () => {
  useTestDatabase()
  beforeEach(() => forgetGlossarySwitch(false))

  it('names, groups, writes and places entries with no person in the loop, and shows them only while switched on', async () => {
    const [a, b, c, d] = await publishedStories([
      { title: 'Drought in Peru', summary: 'El Niño dried the coast, the United Nations says.', daysAgo: 40 },
      { title: 'Floods in Kenya', summary: 'El Nino rains flooded the valley.', daysAgo: 30 },
      { title: 'Coffee prices', summary: 'El Niño cut the harvest.', daysAgo: 20 },
      { title: 'Rain story', summary: 'Officials spoke of El Niño in passing; the United Nations sent aid.', daysAgo: 1 },
    ])
    const { calls, counts } = scripted(
      {
        'Drought in Peru': ['El Niño', 'United Nations'],
        'Floods in Kenya': ['El Nino', 'United Nations'],
        'Coffee prices': ['El Niño'],
        'Rain story': ['United Nations'],
      },
      { 'Drought in Peru': 'helps', 'Floods in Kenya': 'helps', 'Coffee prices': 'helps', 'Rain story': 'passing' },
    )

    // Off: a run by hand does nothing, and readers see nothing
    await switchOn(false)
    expect((await runBuildGlossaryJob(NOW, calls)).named).toBe(0)
    expect(counts).toEqual({ naming: 0, merge: 0, write: 0, helps: 0 })
    expect(await prisma.glossaryStoryTerms.count()).toBe(0)

    await switchOn(true)
    const tally = await runBuildGlossaryJob(NOW, calls)
    expect(tally).toMatchObject({ named: 4, written: 1, tooFew: 0, placed: 4, helps: 3, sentencesDrafted: 3, sentencesDropped: 0 })

    // The household name got a term but no entry; El Niño and El Nino are one key, one term, one entry
    const terms = await prisma.glossaryTerm.findMany({ select: { headword: true, household: true, entry: { select: { status: true, slug: true } } } })
    expect(terms.sort((x, y) => x.headword.localeCompare(y.headword))).toEqual([
      { headword: 'El Niño', household: false, entry: { status: 'active', slug: 'el-nino' } },
      { headword: 'United Nations', household: true, entry: null },
    ])

    // Beside the three stories it helps, not beside the one that mentions it in passing (found by its text, named nowhere)
    expect((await publicStoryGlossary(a!.slug!)).entries.map(e => e.headword)).toEqual(['El Niño'])
    expect((await publicStoryGlossary(d!.slug!)).entries).toEqual([])
    const [entry] = (await publicStoryGlossary(b!.slug!)).entries
    expect(entry).toMatchObject({
      slug: 'el-nino',
      stories: 3,
      timeline: null,
      sentences: [{ sourceIds: ['S1'] }, { sourceIds: ['S1'] }, { sourceIds: ['S2'] }],
    })
    expect(entry!.sources.map(s => s.url)).toEqual(['https://noaa.example/enso', 'https://met.example/el-nino'])

    expect(await publicGlossaryList()).toEqual({ on: true, entries: [{ slug: 'el-nino', headword: 'El Niño', stories: 3 }] })
    const page = await publicGlossaryPage('el-nino')
    expect(page!.storyList.map(s => s.slug)).toEqual([c!.slug, b!.slug, a!.slug])
    expect(page!.aiGenerated).toMatchObject({ fields: ['headword', 'sentences', 'storyList'], models: ['large-model'] })
    expect(await publicGlossarySitemap()).toEqual([{ slug: 'el-nino', checkedAt: NOW }])
    expect(await publicGlossaryHead('el-nino')).toEqual({ headword: 'El Niño', first: 'El Niño is a warming of the central Pacific.' })

    // A researched story's Background leaves out a term item the entry beside it explains; the entry shows instead
    const item = (subject: string, kind: 'term' | 'precedent') => ({ subject, kind, text: `${subject}.`, citations: [] })
    await prisma.story.update({
      where: { id: a!.id },
      data: {
        research: {
          paragraphs: [{ sentences: [{ text: 'P.', citations: [] }] }],
          whyThisMatters: [],
          caveats: [],
          quoteSourceId: null,
          sources: [],
          background: [item('The El Nino pattern', 'term'), item('El Niño in 2015', 'precedent'), item('Trade winds', 'term')],
        },
      },
    })
    expect((await getPublishedStoryBySlug(a!.slug!))!.research!.background!.map(b => b.subject)).toEqual(['El Niño in 2015', 'Trade winds'])

    // A second run finds nothing new: no call is made again
    const before = { ...counts }
    await runBuildGlossaryJob(new Date(NOW.getTime() + DAY), calls)
    expect(counts).toEqual(before)

    // The admin sees every judged pair; an editor's removal of one match takes the entry off that story only
    const admin = await adminGlossary()
    expect(admin.entries).toMatchObject([{ headword: 'El Niño', status: 'active', helps: 3, judged: 4 }])
    const matches = await adminGlossaryMatches(admin.entries[0]!.id)
    await removeGlossaryMatch(matches.find(m => m.storyId === a!.id)!.id, 'editor-1')
    expect((await publicStoryGlossary(a!.slug!)).entries).toEqual([])
    expect((await publicGlossaryList()).entries[0]!.stories).toBe(2)

    // Switched off, nothing is shown
    await switchOn(false)
    expect(await publicGlossaryList()).toEqual({ on: false, entries: [] })
    expect(await publicGlossaryPage('el-nino')).toBeNull()
    expect((await publicStoryGlossary(b!.slug!)).entries).toEqual([])
    expect(await publicGlossarySitemap()).toEqual([])

    // Back on, an editor removes the entry: gone everywhere, never written again
    await switchOn(true)
    await removeGlossaryEntry(admin.entries[0]!.id, 'editor-1')
    expect(await publicGlossaryPage('el-nino')).toBeNull()
    expect(await publicGlossaryList()).toEqual({ on: true, entries: [] })
    await runBuildGlossaryJob(new Date(NOW.getTime() + 2 * DAY), calls)
    expect(counts.write).toBe(before.write)
  })

  it('keeps an entry with fewer than two sentences passing the check out of sight, and never writes it again', async () => {
    await publishedStories([
      { title: 'One', summary: 'Kessler syndrome.', daysAgo: 3 },
      { title: 'Two', summary: 'Kessler syndrome.', daysAgo: 2 },
      { title: 'Three', summary: 'Kessler syndrome.', daysAgo: 1 },
    ])
    const { calls, counts } = scripted({ One: ['Kessler syndrome'], Two: ['Kessler syndrome'], Three: ['Kessler syndrome'] }, {})
    calls.merge = async () => ok<Merge>({ terms: [{ term: 'Kessler syndrome', headword: 'Kessler syndrome', household: false }] })
    // The check finds two of the three sentences unsupported
    calls.entry.check = async () =>
      ok({
        items: [1, 2, 3, 4].map(number => ({
          number,
          supported: number === 1,
          problem: number === 1 ? '' : 'not stated',
          key: false,
          copiedSentence: '',
          followsSource: '',
        })),
      })
    await switchOn(true)
    const tally = await runBuildGlossaryJob(NOW, calls)
    expect(tally).toMatchObject({ written: 0, tooFew: 1, helps: 0 })
    expect(await prisma.glossaryEntry.findFirst({ select: { status: true, slug: true } })).toEqual({ status: 'too_few', slug: null })
    expect(await publicGlossaryList()).toEqual({ on: true, entries: [] })
    await runBuildGlossaryJob(new Date(NOW.getTime() + DAY), calls)
    expect(counts.write).toBe(1)
  })

  it('leaves the items whose calls failed for the next run, which picks them up', async () => {
    await publishedStories([
      { title: 'One', summary: 'Kessler syndrome.', daysAgo: 3 },
      { title: 'Two', summary: 'Kessler syndrome.', daysAgo: 2 },
      { title: 'Three', summary: 'Kessler syndrome.', daysAgo: 1 },
    ])
    const { calls } = scripted({ One: ['Kessler syndrome'], Two: ['Kessler syndrome'], Three: ['Kessler syndrome'] }, {})
    calls.merge = async () => ok<Merge>({ terms: [{ term: 'Kessler syndrome', headword: 'Kessler syndrome', household: false }] })
    const naming = calls.naming
    const search = calls.entry.search
    calls.naming = async () => ({ parsed: null, outcome: 'error', usage: ZERO_USAGE, costUsd: 0, model: 'm' })
    calls.entry.search = async () => {
      throw new Error('search down')
    }
    await switchOn(true)
    expect(await runBuildGlossaryJob(NOW, calls)).toMatchObject({ named: 0, namingFailed: 1 })
    expect(await prisma.glossaryStoryTerms.count()).toBe(0)

    calls.naming = naming
    expect(await runBuildGlossaryJob(NOW, calls)).toMatchObject({ named: 3, entriesFailed: 1, written: 0 })
    expect(await prisma.glossaryEntry.count()).toBe(0)

    calls.entry.search = search
    expect(await runBuildGlossaryJob(NOW, calls)).toMatchObject({ written: 1 })
  })

  it('retires an entry that rarely helps where it matches', async () => {
    const stories = await publishedStories(Array.from({ length: 12 }, (_, i) => ({ title: `Story ${i}`, summary: 'Text.', daysAgo: i + 1 })))
    const term = await prisma.glossaryTerm.create({ data: { headword: 'Austerity' } })
    const entry = await prisma.glossaryEntry.create({
      data: {
        termId: term.id,
        slug: 'austerity',
        headword: 'Austerity',
        sentences: [{ text: 'One.', sourceIds: ['S1'] }],
        status: 'active',
        writerModel: 'm',
        checkModel: 'm',
        promptVersion: 'v',
        checkedAt: NOW,
        createdAt: new Date(NOW.getTime() - 30 * DAY),
      },
    })
    for (const [i, s] of stories.entries()) {
      await prisma.glossaryStoryTerms.create({ data: { storyId: s.id, terms: [], keys: [], model: 'm', namedAt: NOW, placedAt: NOW } })
      await prisma.glossaryMatch.create({
        data: { entryId: entry.id, storyId: s.id, verdict: i < 2 ? 'helps' : 'passing', via: 'text', model: 'm', judgedAt: NOW },
      })
    }
    const { calls, counts } = scripted({}, {})
    await switchOn(true)
    expect((await runBuildGlossaryJob(NOW, calls)).retired).toBe(1)
    expect((await prisma.glossaryEntry.findUnique({ where: { id: entry.id } }))!.status).toBe('retired')
    expect(await publicGlossaryPage('austerity')).toBeNull()
    expect(counts).toEqual({ naming: 0, merge: 0, write: 0, helps: 0 })
  })
})
