import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockPrisma = vi.hoisted(() => ({
  story: { findMany: vi.fn(), count: vi.fn() },
}))

vi.mock('../lib/prisma.js', () => ({ default: mockPrisma }))
// The overview field runs on PostgreSQL in overviewPublic.db.test.ts
vi.mock('./overviewPublic.js', () => ({ overviewOfStories: vi.fn(), withPublicFields: vi.fn(async (stories: unknown[]) => stories) }))

const { getPublishedStories } = await import('./publicStories.js')

describe('getPublishedStories', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockPrisma.story.findMany.mockResolvedValue([])
    mockPrisma.story.count.mockResolvedValue(0)
  })

  it('orders newest first and ends on the id, so the order is total and pages never skip or repeat a story', async () => {
    await getPublishedStories({ page: 2, pageSize: 100, minRelevance: 7 })

    const call = mockPrisma.story.findMany.mock.calls[0]![0]
    expect(call.orderBy).toEqual([{ datePublished: 'desc' }, { dateCrawled: 'desc' }, { id: 'desc' }])
    expect(call).toMatchObject({ skip: 100, take: 100 })
  })
})
