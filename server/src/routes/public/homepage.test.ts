import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import { TEST_API_KEY } from '../../test/helpers.js'

vi.mock('express-rate-limit', () => ({
  default: () => (_req: any, _res: any, next: any) => next(),
}))

const mockPrisma = vi.hoisted(() => ({
  story: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
  },
  issue: {
    findMany: vi.fn(),
  },
  $disconnect: vi.fn(),
}))

vi.mock('../../lib/prisma.js', () => ({ default: mockPrisma }))
// Overviews switched off here, whatever the constant says: their own tests open them
vi.mock('../../services/overviewGate.js', () => ({ OVERVIEW_EVAL_GATE: 'off in these tests' }))
vi.mock('../../services/crawler.js', () => ({
  crawlFeed: vi.fn(),
  crawlAllDueFeeds: vi.fn(),
  crawlUrl: vi.fn(),
}))

process.env.PUBLIC_API_KEY = TEST_API_KEY

const { default: app } = await import('../../app.js')
const { aiGeneratedMarker } = await import('../../lib/aiProvenance.js')
const { clearPublicCaches } = await import('../../lib/publicCaches.js')

const mockIssue = {
  id: 'issue-1',
  name: 'Human Development',
  slug: 'human-development',
  description: 'Test description',
  intro: 'Test intro',
  evaluationIntro: 'Test eval intro',
  evaluationCriteria: JSON.stringify(['criterion 1']),
  makeADifference: JSON.stringify([{ label: 'Link', url: 'https://example.com' }]),
  parentId: null,
  feeds: [{ title: 'Feed 1', displayTitle: 'Feed Display', active: true }],
  children: [],
}

const mockStory = {
  id: 'story-1',
  slug: 'test-story',
  sourceUrl: 'https://example.com/article',
  sourceTitle: 'Example Article',
  title: 'Test Story',
  titleLabel: null,
  dateCrawled: new Date('2024-01-14'),
  datePublished: new Date('2024-01-15'),
  status: 'published',
  relevancePre: 7,
  relevance: 9,
  emotionTag: 'uplifting',
  summary: 'A test summary',
  quote: 'A notable quote',
  quoteAttribution: 'Author',
  marketingBlurb: 'Read this article',
  relevanceReasons: 'Very relevant',
  relevanceSummary: 'Summary',
  antifactors: 'None',
  issue: { name: 'Human Development', slug: 'human-development' },
  feed: {
    id: 'feed-1',
    title: 'Test Feed',
    displayTitle: 'Display Title',
    issue: { name: 'Human Development', slug: 'human-development' },
  },
}

describe('Homepage API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // Each test builds the data from its own mocks (the admin "Clear cache" path)
    clearPublicCaches()
  })

  describe('GET /api/homepage', () => {
    it('returns combined homepage data without auth', async () => {
      mockPrisma.issue.findMany.mockResolvedValue([mockIssue])
      mockPrisma.story.findMany.mockResolvedValue([mockStory])

      const res = await request(app).get('/api/homepage')
      expect(res.status).toBe(200)
      expect(res.body).toHaveProperty('issues')
      expect(res.body).toHaveProperty('storiesByIssue')
      expect(res.body).not.toHaveProperty('heroPositive')
      expect(res.body).not.toHaveProperty('heroNegative')
      // The sections' ongoing stories: none while overviews are off
      expect(res.body.ongoing).toEqual([])
    })

    it('returns issues list', async () => {
      mockPrisma.issue.findMany.mockResolvedValue([mockIssue])
      mockPrisma.story.findMany.mockResolvedValue([mockStory])

      const res = await request(app).get('/api/homepage')
      expect(res.status).toBe(200)
      expect(res.body.issues).toHaveLength(1)
      expect(res.body.issues[0].slug).toBe('human-development')
    })

    it('returns stories grouped by issue slug with uplifting/calm/negative buckets', async () => {
      mockPrisma.issue.findMany.mockResolvedValue([mockIssue])
      mockPrisma.story.findMany.mockResolvedValue([mockStory])

      const res = await request(app).get('/api/homepage')
      expect(res.status).toBe(200)
      expect(res.body.storiesByIssue).toBeDefined()
      expect(typeof res.body.storiesByIssue).toBe('object')

      // Each issue entry should have uplifting, calm, and negative arrays
      for (const slug of Object.keys(res.body.storiesByIssue)) {
        const entry = res.body.storiesByIssue[slug]
        expect(entry).toHaveProperty('uplifting')
        expect(entry).toHaveProperty('calm')
        expect(entry).toHaveProperty('negative')
        expect(Array.isArray(entry.uplifting)).toBe(true)
        expect(Array.isArray(entry.calm)).toBe(true)
        expect(Array.isArray(entry.negative)).toBe(true)
      }
    })

    it('marks the AI-generated fields of every story in every bucket', async () => {
      mockPrisma.issue.findMany.mockResolvedValue([mockIssue])
      mockPrisma.story.findMany.mockResolvedValue([mockStory])

      const res = await request(app).get('/api/homepage')
      const expected = JSON.parse(JSON.stringify(aiGeneratedMarker(mockStory)))
      const buckets = Object.values(res.body.storiesByIssue) as Record<string, { aiGenerated?: unknown }[]>[]
      const stories = buckets.flatMap(b => [...b.uplifting, ...b.calm, ...b.negative])

      expect(stories.length).toBeGreaterThan(0)
      for (const story of stories) {
        expect(story.aiGenerated).toEqual(expected)
      }
    })

    it('handles empty data gracefully', async () => {
      mockPrisma.issue.findMany.mockResolvedValue([])
      mockPrisma.story.findMany.mockResolvedValue([])

      const res = await request(app).get('/api/homepage')
      expect(res.status).toBe(200)
      expect(res.body.issues).toEqual([])
    })

    it('answers a second visitor from the warm copy without touching the database', async () => {
      mockPrisma.issue.findMany.mockResolvedValue([mockIssue])
      mockPrisma.story.findMany.mockResolvedValue([mockStory])

      await request(app).get('/api/homepage')
      const loads = mockPrisma.story.findMany.mock.calls.length
      const res = await request(app).get('/api/homepage')

      expect(res.status).toBe(200)
      expect(res.body.issues).toHaveLength(1)
      expect(mockPrisma.story.findMany).toHaveBeenCalledTimes(loads)
    })

    it('answers 500 when the first load fails', async () => {
      mockPrisma.issue.findMany.mockRejectedValue(new Error('db down'))
      mockPrisma.story.findMany.mockResolvedValue([])

      const res = await request(app).get('/api/homepage')
      expect(res.status).toBe(500)
    })

    it('sets cache headers', async () => {
      mockPrisma.issue.findMany.mockResolvedValue([mockIssue])
      mockPrisma.story.findMany.mockResolvedValue([mockStory])

      const res = await request(app).get('/api/homepage')
      expect(res.headers['cache-control']).toBe('public, max-age=60')
    })
  })
})
