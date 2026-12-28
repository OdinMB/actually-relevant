import { it, expect } from 'vitest'
import prisma from '../../lib/prisma.js'
import { describeDb, useTestDatabase } from '../../test/db/harness.js'
import { parseKit } from './kit.js'
import { readSeedSnapshot, seedKit } from './seedKit.js'
import { JOB_ROWS } from '../jobRows.js'

const issue = (slug: string, extra: Record<string, unknown> = {}) => ({
  slug,
  name: `Name ${slug}`,
  description: `About ${slug}`,
  promptFactors: 'factors',
  promptRatings: 'ratings',
  ...extra,
})

const kit = parseKit(
  {
    format: 'actually-relevant/kit',
    version: 1,
    name: 'Test',
    description: 'A test kit',
    issues: [issue('climate', { minPreRating: 3, children: [issue('energy')] })],
  },
  {
    format: 'actually-relevant/feed-changeset',
    version: 1,
    changes: [
      { action: 'create', feed: { title: 'Top', rssUrl: 'https://example.org/top', issue: 'climate' }, reason: 'r' },
      { action: 'create', feed: { title: 'Sub', rssUrl: 'https://example.org/sub', issue: 'energy', contentSource: 'rss' }, reason: 'r' },
    ],
  },
)

describeDb('seeding a starter kit (PostgreSQL)', () => {
  useTestDatabase()

  it('writes the issues under their parents, the feeds under their issues, and every job row', async () => {
    await seedKit(prisma, kit)

    const climate = await prisma.issue.findUniqueOrThrow({ where: { slug: 'climate' } })
    const energy = await prisma.issue.findUniqueOrThrow({ where: { slug: 'energy' } })
    expect(climate).toMatchObject({ parentId: null, minPreRating: 3, evaluationCriteria: '[]' })
    expect(energy).toMatchObject({ parentId: climate.id, minPreRating: null })

    const feeds = await prisma.feed.findMany({ orderBy: { title: 'asc' } })
    expect(feeds.map(f => [f.title, f.issueId, f.contentSource, f.active])).toEqual([
      ['Sub', energy.id, 'rss', true],
      ['Top', climate.id, 'page', true],
    ])
    expect(await prisma.jobRun.count()).toBe(JOB_ROWS.length)
  })

  it('a second run restores the kit issues, keeps edited feeds and jobs, and deletes nothing', async () => {
    await seedKit(prisma, kit)
    await prisma.issue.update({ where: { slug: 'climate' }, data: { name: 'Renamed' } })
    await prisma.feed.update({ where: { rssUrl: 'https://example.org/top' }, data: { active: false, title: 'Edited' } })
    await prisma.jobRun.update({ where: { jobName: 'crawl_feeds' }, data: { enabled: true } })
    const other = await prisma.issue.create({ data: { name: 'Mine', slug: 'mine' } })

    await seedKit(prisma, kit)

    expect(await prisma.issue.findUniqueOrThrow({ where: { slug: 'climate' } })).toMatchObject({ name: 'Name climate' })
    expect(await prisma.feed.count()).toBe(2)
    expect(await prisma.feed.findUniqueOrThrow({ where: { rssUrl: 'https://example.org/top' } })).toMatchObject({ active: false, title: 'Edited' })
    expect(await prisma.jobRun.findUniqueOrThrow({ where: { jobName: 'crawl_feeds' } })).toMatchObject({ enabled: true })
    expect(await prisma.issue.findUnique({ where: { id: other.id } })).not.toBeNull()
  })

  it('snapshots what the plan needs', async () => {
    await seedKit(prisma, kit)

    const snapshot = await readSeedSnapshot(prisma)
    expect(snapshot.issueSlugs.sort()).toEqual(['climate', 'energy'])
    expect(snapshot.feedUrls.sort()).toEqual(['https://example.org/sub', 'https://example.org/top'])
    expect(snapshot.storyCount).toBe(0)
  })
})
