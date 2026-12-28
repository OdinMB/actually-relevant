import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Prisma } from '@prisma/client'

const mockPrisma = vi.hoisted(() => ({
  newsletter: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn(), update: vi.fn() },
  story: { findMany: vi.fn() },
}))
vi.mock('../lib/prisma.js', () => ({ default: mockPrisma }))

// Publication dates are the lifecycle's publish move (newsletterLifecycle.db.test.ts)
const { newsletterSlugBase, ensureNewsletterSlug, findFirstIssueWithStory, listPublishedIssues, listNewestIssues } = await import('./newsletterArchive.js')
const { siteProfile } = await import('../lib/siteProfile.js')
/** The uplifting edition's slug prefix: its name as a slug ("actually-uplifting" here). */
const UPLIFTING_PREFIX = newsletterSlugBase(siteProfile.upliftingEditionName)

beforeEach(() => {
  vi.clearAllMocks()
  mockPrisma.newsletter.findFirst.mockResolvedValue(null)
  mockPrisma.newsletter.findMany.mockResolvedValue([])
  mockPrisma.newsletter.count.mockResolvedValue(0)
  mockPrisma.newsletter.update.mockResolvedValue({})
  mockPrisma.story.findMany.mockResolvedValue([])
})

/** A public issue's row as the archive reads it. */
const issueRow = (slug: string, content: string) => ({
  slug,
  title: 'Week 50, 2026',
  edition: 'full',
  publishedAt: new Date('2026-12-12T04:30:00Z'),
  createdAt: new Date('2026-12-12T04:00:00Z'),
  selectedStoryIds: ['s1', 's2'],
  content,
})

describe('listPublishedIssues', () => {
  it('gives each issue the headlines of its three most relevant stories, as the email ranks them, reading the ratings once for the page', async () => {
    mockPrisma.newsletter.findMany.mockResolvedValue([
      issueRow(
        'week-50-2026',
        ['# Planet & Climate {planet-climate}', '', '## Low {story:s1}', '## High {story:s2}', '## Mid {story:s3}', '## Higher {story:s4}'].join('\n'),
      ),
      issueRow('week-49-2026', '## Only one {story:s2}\nPublisher · [original article](https://news.example/2)'),
      issueRow('week-48-2026', 'An issue without story headings.'),
    ])
    mockPrisma.newsletter.count.mockResolvedValue(3)
    mockPrisma.story.findMany.mockResolvedValue([
      { id: 's1', relevance: 3 },
      { id: 's2', relevance: 9 },
      { id: 's3', relevance: 5 },
      { id: 's4', relevance: 7 },
    ])

    const result = await listPublishedIssues(1, 20)

    expect(result.data.map(issue => issue.topHeadlines)).toEqual([['High', 'Higher', 'Mid'], ['Only one'], []])
    expect(mockPrisma.story.findMany).toHaveBeenCalledTimes(1)
    expect(mockPrisma.story.findMany.mock.calls[0]![0].where).toEqual({ id: { in: ['s1', 's2', 's3', 's4'] } })
    // The content is read for the headlines, never handed on
    expect(result.data[1]).toEqual({
      slug: 'week-49-2026',
      title: 'Week 50, 2026',
      edition: 'full',
      publishedAt: '2026-12-12T04:30:00.000Z',
      storyCount: 2,
      topHeadlines: ['Only one'],
    })
  })

  it('reads only public issues, newest first, one page at a time', async () => {
    await listPublishedIssues(2, 10, 'uplifting')
    const query = mockPrisma.newsletter.findMany.mock.calls[0]![0]
    expect(query.where).toEqual({ status: 'published', slug: { not: null }, edition: 'uplifting' })
    expect(query.orderBy).toEqual([{ publishedAt: 'desc' }, { createdAt: 'desc' }])
    expect([query.skip, query.take]).toEqual([10, 10])
    expect(mockPrisma.story.findMany).not.toHaveBeenCalled()
  })
})

describe('listNewestIssues', () => {
  it("lists the newest public issues of both editions without reading their content or their stories' ratings", async () => {
    mockPrisma.newsletter.findMany.mockResolvedValue([issueRow('week-50-2026', '## High {story:s2}')])

    expect(await listNewestIssues(50)).toEqual([
      { slug: 'week-50-2026', title: 'Week 50, 2026', edition: 'full', publishedAt: '2026-12-12T04:30:00.000Z', storyCount: 2 },
    ])
    const query = mockPrisma.newsletter.findMany.mock.calls[0]![0]
    expect(query.where).toEqual({ status: 'published', slug: { not: null } })
    expect(query.orderBy).toEqual([{ publishedAt: 'desc' }, { createdAt: 'desc' }])
    expect(query.take).toBe(50)
    expect(query.select.content).toBeUndefined()
    expect(mockPrisma.story.findMany).not.toHaveBeenCalled()
  })
})

describe('newsletterSlugBase', () => {
  it('turns the title into a URL segment and keeps clear of the archive page', () => {
    expect(newsletterSlugBase('Week 42, 2026')).toBe('week-42-2026')
    expect(newsletterSlugBase('  Spring — Special!  ')).toBe('spring-special')
    expect(newsletterSlugBase('Archive')).toBe('archive-issue')
    expect(newsletterSlugBase('???')).toBe('issue')
  })

  it("prefixes an Actually Uplifting issue's slug, so it never takes the full issue's of the same week", () => {
    expect(newsletterSlugBase('Week 45, 2026', 'uplifting')).toBe(`${UPLIFTING_PREFIX}-week-45-2026`)
    expect(newsletterSlugBase('???', 'uplifting')).toBe(`${UPLIFTING_PREFIX}-issue`)
    expect(newsletterSlugBase('Week 45, 2026', 'full')).toBe('week-45-2026')
  })
})

describe('ensureNewsletterSlug', () => {
  it('keeps an existing slug', async () => {
    expect(await ensureNewsletterSlug({ id: 'n1', title: 'Renamed', edition: 'full', slug: 'week-42-2026' })).toBe('week-42-2026')
    expect(mockPrisma.newsletter.update).not.toHaveBeenCalled()
  })

  it("takes the next free suffix when the title's slug is taken", async () => {
    mockPrisma.newsletter.findFirst.mockResolvedValueOnce({ id: 'other' }).mockResolvedValueOnce(null)
    expect(await ensureNewsletterSlug({ id: 'n1', title: 'Week 42, 2026', edition: 'full', slug: null })).toBe('week-42-2026-2')
    expect(mockPrisma.newsletter.update).toHaveBeenCalledWith({ where: { id: 'n1' }, data: { slug: 'week-42-2026-2' } })
  })

  it('moves on when another write takes the slug first', async () => {
    mockPrisma.newsletter.update
      .mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError('taken', { code: 'P2002', clientVersion: 'test' }))
      .mockResolvedValueOnce({})
    expect(await ensureNewsletterSlug({ id: 'n1', title: 'Week 42, 2026', edition: 'full' })).toBe('week-42-2026-2')
  })

  it("assigns an Actually Uplifting issue its edition's slug, beside the full issue of the same week", async () => {
    // The full issue holds week-45-2026; the uplifting issue never asks for it
    mockPrisma.newsletter.findFirst.mockImplementation(async ({ where }: { where: { slug: string } }) =>
      where.slug === 'week-45-2026' ? { id: 'full' } : null,
    )
    expect(await ensureNewsletterSlug({ id: 'n2', title: 'Week 45, 2026', edition: 'uplifting' })).toBe(`${UPLIFTING_PREFIX}-week-45-2026`)
    expect(mockPrisma.newsletter.update).toHaveBeenCalledWith({ where: { id: 'n2' }, data: { slug: `${UPLIFTING_PREFIX}-week-45-2026` } })
  })
})

describe('findFirstIssueWithStory', () => {
  it('looks among the public issues for one with the story on its shortlist or under a story heading of its content, earliest first', async () => {
    await findFirstIssueWithStory('story-1')
    const query = mockPrisma.newsletter.findFirst.mock.calls[0]![0]
    expect(query.where).toEqual({
      status: 'published',
      slug: { not: null },
      OR: [{ selectedStoryIds: { has: 'story-1' } }, { content: { contains: '{story:story-1}' } }],
    })
    expect(query.orderBy).toEqual([{ publishedAt: 'asc' }, { createdAt: 'asc' }])
  })

  it('answers with the issue as the archive lists it', async () => {
    mockPrisma.newsletter.findFirst.mockResolvedValueOnce({
      slug: 'week-42-2026',
      title: 'Week 42, 2026',
      edition: 'full',
      publishedAt: new Date('2026-10-17T04:30:00Z'),
      createdAt: new Date('2026-10-17T04:00:00Z'),
      selectedStoryIds: ['story-1', 'story-2', 'story-3'],
    })
    expect(await findFirstIssueWithStory('story-1')).toEqual({
      slug: 'week-42-2026',
      title: 'Week 42, 2026',
      edition: 'full',
      publishedAt: '2026-10-17T04:30:00.000Z',
      storyCount: 3,
    })
  })

  it('is null when no public issue carried the story', async () => {
    expect(await findFirstIssueWithStory('story-1')).toBeNull()
  })
})
