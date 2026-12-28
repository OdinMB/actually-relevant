import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'

vi.mock('express-rate-limit', () => ({
  default: () => (_req: any, _res: any, next: any) => next(),
}))

const mockPrisma = vi.hoisted(() => ({
  story: {
    findMany: vi.fn(),
  },
  podcast: {
    findMany: vi.fn(),
  },
  newsletter: {
    findMany: vi.fn(),
  },
  $disconnect: vi.fn(),
}))

vi.mock('../../lib/prisma.js', () => ({ default: mockPrisma }))
// The real gate (Actually Uplifting is closed by default), wrapped so a test can open the show.
vi.mock('../../services/podcastEdition.js', async importOriginal => {
  const actual = await importOriginal<typeof import('../../services/podcastEdition.js')>()
  return { ...actual, isEditionOpen: vi.fn(actual.isEditionOpen) }
})
// The real list (empty while overviews are switched off, as the gate held closed here keeps them), wrapped so a test can list some
vi.mock('../../services/overviewGate.js', () => ({ OVERVIEW_EVAL_GATE: 'off in these tests' }))
vi.mock('../../services/overviewPublic.js', async importOriginal => {
  const actual = await importOriginal<typeof import('../../services/overviewPublic.js')>()
  return { ...actual, publicOverviewList: vi.fn(actual.publicOverviewList) }
})
// The glossary's list, empty unless a test shows entries (its switch is read in glossaryPublic.db.test.ts)
vi.mock('../../services/glossaryPublic.js', () => ({ publicGlossarySitemap: vi.fn(async () => []) }))
vi.mock('../../services/crawler.js', () => ({
  crawlFeed: vi.fn(),
  crawlAllDueFeeds: vi.fn(),
  crawlUrl: vi.fn(),
}))

const { default: app } = await import('../../app.js')
const { sitemapCache } = await import('./sitemap.js')
const { isEditionOpen } = await import('../../services/podcastEdition.js')
const { publicOverviewList } = await import('../../services/overviewPublic.js')
const { publicGlossarySitemap } = await import('../../services/glossaryPublic.js')

const publishedStories = [
  { slug: 'ai-breakthrough-2024', datePublished: new Date('2024-06-15') },
  { slug: 'climate-summit-results', datePublished: new Date('2024-06-14') },
  { slug: 'space-mission-launch', datePublished: new Date('2024-06-13') },
]

describe('GET /api/sitemap.xml', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sitemapCache.clear()
    mockPrisma.podcast.findMany.mockResolvedValue([])
    mockPrisma.newsletter.findMany.mockResolvedValue([])
  })

  it('lists no ongoing story while overviews are switched off', async () => {
    mockPrisma.story.findMany.mockResolvedValue([])
    const res = await request(app).get('/api/sitemap.xml')
    expect(res.text).not.toContain('/ongoing')
  })

  it('lists the /ongoing index and each public ongoing story while overviews are switched on', async () => {
    mockPrisma.story.findMany.mockResolvedValue([])
    vi.mocked(publicOverviewList).mockResolvedValueOnce({
      on: true,
      overviews: [
        { slug: 'ebola-in-ituri', lastChange: new Date('2026-11-18T10:00:00Z') } as Awaited<ReturnType<typeof publicOverviewList>>['overviews'][number],
      ],
    })

    const res = await request(app).get('/api/sitemap.xml')

    expect(res.text).toContain('<loc>https://actuallyrelevant.news/ongoing</loc>')
    expect(res.text).toContain(
      '<loc>https://actuallyrelevant.news/ongoing/ebola-in-ituri</loc>\n    <lastmod>2026-11-18</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.6</priority>',
    )
  })

  it('lists no glossary page while no entry is shown', async () => {
    mockPrisma.story.findMany.mockResolvedValue([])
    const res = await request(app).get('/api/sitemap.xml')
    expect(res.text).not.toContain('/glossary')
  })

  it('lists the /glossary index and each shown entry, dated by its check', async () => {
    mockPrisma.story.findMany.mockResolvedValue([])
    vi.mocked(publicGlossarySitemap).mockResolvedValueOnce([{ slug: 'ebola', checkedAt: new Date('2026-12-01T10:00:00Z') }])

    const res = await request(app).get('/api/sitemap.xml')

    expect(res.text).toContain('<loc>https://actuallyrelevant.news/glossary</loc>')
    expect(res.text).toContain(
      '<loc>https://actuallyrelevant.news/glossary/ebola</loc>\n    <lastmod>2026-12-01</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.5</priority>',
    )
  })

  it('lists the newsletter page and the web edition of each published newsletter issue', async () => {
    mockPrisma.story.findMany.mockResolvedValue([])
    mockPrisma.newsletter.findMany.mockResolvedValue([
      { slug: 'week-42-2026', publishedAt: new Date('2026-10-18T09:00:00Z'), createdAt: new Date('2026-10-17T04:00:00Z') },
    ])

    const res = await request(app).get('/api/sitemap.xml')

    expect(res.text).toContain('<loc>https://actuallyrelevant.news/newsletter</loc>')
    expect(res.text).not.toContain('/newsletter/archive')
    expect(res.text).toContain('<loc>https://actuallyrelevant.news/newsletter/week-42-2026</loc>')
    expect(res.text).toContain('<lastmod>2026-10-18</lastmod>')
    expect(mockPrisma.newsletter.findMany.mock.calls[0][0].where).toMatchObject({ status: 'published', slug: { not: null } })
  })

  it('lists the static pages from shared/routes.json: /about and /uplifting in, /saved, /search, /feedback and /thank-you out, /widgets at 0.4', async () => {
    mockPrisma.story.findMany.mockResolvedValue([])

    const res = await request(app).get('/api/sitemap.xml')

    expect(res.text).toContain('<loc>https://actuallyrelevant.news/about</loc>')
    expect(res.text).toContain('<loc>https://actuallyrelevant.news/uplifting</loc>')
    expect(res.text).not.toContain('/saved')
    for (const path of ['/search', '/feedback', '/thank-you']) {
      expect(res.text).not.toContain(`<loc>https://actuallyrelevant.news${path}</loc>`)
    }
    expect(res.text).toMatch(/<loc>https:\/\/actuallyrelevant\.news\/widgets<\/loc>\s*<changefreq>monthly<\/changefreq>\s*<priority>0\.4<\/priority>/)
  })

  it('lists the transcript page of each published podcast episode', async () => {
    mockPrisma.story.findMany.mockResolvedValue([])
    mockPrisma.podcast.findMany.mockResolvedValue([{ id: 'ep-1', publishedAt: new Date('2026-10-12T07:30:00Z') }])

    const res = await request(app).get('/api/sitemap.xml')

    expect(res.text).toContain('<loc>https://actuallyrelevant.news/podcast/ep-1/transcript</loc>')
    expect(res.text).toContain('<lastmod>2026-10-12</lastmod>')
    expect(mockPrisma.podcast.findMany.mock.calls[0][0].where).toMatchObject({ status: 'published', dryRun: false })
  })

  it("lists Actually Uplifting's show page only while the show is open", async () => {
    mockPrisma.story.findMany.mockResolvedValue([])
    const closed = await request(app).get('/api/sitemap.xml')
    expect(closed.text).not.toContain('/podcast/uplifting')

    sitemapCache.clear()
    vi.mocked(isEditionOpen).mockImplementation(edition => edition === 'uplifting' || edition === 'full')
    const open = await request(app).get('/api/sitemap.xml')
    vi.mocked(isEditionOpen).mockReset()
    expect(open.text).toMatch(
      /<loc>https:\/\/actuallyrelevant\.news\/podcast\/uplifting<\/loc>\s*<changefreq>weekly<\/changefreq>\s*<priority>0\.7<\/priority>/,
    )
  })

  it('returns valid XML with correct content type', async () => {
    mockPrisma.story.findMany.mockResolvedValue(publishedStories)

    const res = await request(app).get('/api/sitemap.xml')

    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toMatch(/application\/xml/)
    expect(res.text).toContain('<?xml version="1.0" encoding="UTF-8"?>')
    expect(res.text).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')
  })

  it('includes story URLs with lastmod', async () => {
    mockPrisma.story.findMany.mockResolvedValue(publishedStories)

    const res = await request(app).get('/api/sitemap.xml')

    expect(res.text).toContain('<loc>https://actuallyrelevant.news/stories/ai-breakthrough-2024</loc>')
    expect(res.text).toContain('<loc>https://actuallyrelevant.news/stories/climate-summit-results</loc>')
    expect(res.text).toContain('<loc>https://actuallyrelevant.news/stories/space-mission-launch</loc>')
    expect(res.text).toContain('<lastmod>2024-06-15</lastmod>')
  })

  it('sets Cache-Control header', async () => {
    mockPrisma.story.findMany.mockResolvedValue([])

    const res = await request(app).get('/api/sitemap.xml')

    expect(res.headers['cache-control']).toMatch(/public/)
    expect(res.headers['cache-control']).toMatch(/max-age=3600/)
  })

  it('queries only published stories with slugs', async () => {
    mockPrisma.story.findMany.mockResolvedValue([])

    await request(app).get('/api/sitemap.xml')

    expect(mockPrisma.story.findMany).toHaveBeenCalledWith({
      where: { status: 'published', slug: { not: null } },
      select: { slug: true, datePublished: true },
      orderBy: { datePublished: 'desc' },
    })
  })

  it('uses cached response on second request', async () => {
    mockPrisma.story.findMany.mockResolvedValue(publishedStories)

    // First request — hits DB
    const res1 = await request(app).get('/api/sitemap.xml')
    expect(res1.status).toBe(200)

    // Second request — should use cache
    const res2 = await request(app).get('/api/sitemap.xml')
    expect(res2.status).toBe(200)
    expect(res2.text).toBe(res1.text)

    // DB was only called once
    expect(mockPrisma.story.findMany).toHaveBeenCalledTimes(1)
  })

  it('returns 500 on database error', async () => {
    mockPrisma.story.findMany.mockRejectedValue(new Error('DB connection failed'))

    const res = await request(app).get('/api/sitemap.xml')

    expect(res.status).toBe(500)
    expect(res.body.error).toBe('Failed to generate sitemap')
  })
})
