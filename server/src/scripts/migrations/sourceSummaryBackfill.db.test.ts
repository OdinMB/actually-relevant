import { beforeEach, expect, it } from 'vitest'
import prisma from '../../lib/prisma.js'
import { createFeed, createIssue, createStory, describeDb, useTestDatabase } from '../../test/db/harness.js'
import { backfillSourceSummaries } from './sourceSummaryBackfill.js'

const src = (id: string, origin: string, outlet: string, host: string | null) => ({
  id,
  origin,
  outlet,
  host,
  url: host ? `https://${host}/a` : null,
  title: 'A headline',
  date: null,
  country: null,
  kind: null,
  storyId: null,
  slug: null,
})

const research = {
  paragraphs: [],
  whyThisMatters: [],
  caveats: [],
  quoteSourceId: null,
  sources: [src('S0', 'original', 'Daily Maverick', 'dailymaverick.co.za'), src('S1', 'source', 'DW', 'dw.com'), src('S2', 'source', 'BBC', 'bbc.co.uk')],
}

let feedId: string

describeDb('the source summary backfill (PostgreSQL)', () => {
  useTestDatabase()
  beforeEach(async () => {
    feedId = (await createFeed((await createIssue()).id)).id
  })

  const summaryOf = async (id: string) => await prisma.story.findUniqueOrThrow({ where: { id }, select: { sourceSummary: true, updatedAt: true } })

  it("writes each researched story's summary once, leaving its updatedAt and other stories alone", async () => {
    const researched = await createStory({ feedId, status: 'published' })
    const plain = await createStory({ feedId, status: 'published' })
    await prisma.story.update({ where: { id: researched.id }, data: { research } })
    const before = await summaryOf(researched.id)

    expect(await backfillSourceSummaries(prisma, { dryRun: true })).toEqual({ found: 1, written: 0, unreadable: 0 })
    expect((await summaryOf(researched.id)).sourceSummary).toBeNull()

    expect(await backfillSourceSummaries(prisma, { batchSize: 1 })).toEqual({ found: 1, written: 1, unreadable: 0 })
    const after = await summaryOf(researched.id)
    expect(after.sourceSummary).toEqual({
      count: 2,
      outlets: [
        { name: 'DW', host: 'dw.com', url: 'https://dw.com/a' },
        { name: 'BBC', host: 'bbc.co.uk', url: 'https://bbc.co.uk/a' },
      ],
    })
    expect(after.updatedAt).toEqual(before.updatedAt)
    expect((await summaryOf(plain.id)).sourceSummary).toBeNull()

    expect(await backfillSourceSummaries(prisma)).toEqual({ found: 0, written: 0, unreadable: 0 })
  })

  it('rewrites a summary stored with the first three outlets only, so it names every outlet', async () => {
    const four = { ...research, sources: [...research.sources, src('S3', 'source', 'PBS', 'pbs.org'), src('S4', 'source', 'UNAIDS', 'unaids.org')] }
    const story = await createStory({ feedId, status: 'published' })
    const firstThree = { count: 4, outlets: four.sources.slice(1, 4).map(s => ({ name: s.outlet, host: s.host, url: s.url })) }
    await prisma.story.update({ where: { id: story.id }, data: { research: four, sourceSummary: firstThree } })

    expect(await backfillSourceSummaries(prisma)).toEqual({ found: 1, written: 1, unreadable: 0 })
    const after = (await summaryOf(story.id)).sourceSummary as { count: number; outlets: { name: string }[] }
    expect(after.outlets.map(o => o.name)).toEqual(['DW', 'BBC', 'PBS', 'UNAIDS'])
    expect(await backfillSourceSummaries(prisma)).toEqual({ found: 0, written: 0, unreadable: 0 })
  })

  it('leaves a version it cannot read without a summary', async () => {
    const odd = await createStory({ feedId, status: 'published' })
    await prisma.story.update({ where: { id: odd.id }, data: { research: { paragraphs: [] } } })
    expect(await backfillSourceSummaries(prisma)).toEqual({ found: 1, written: 0, unreadable: 1 })
  })
})
