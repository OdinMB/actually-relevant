import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockPrisma = vi.hoisted(() => ({
  newsletter: { findMany: vi.fn() },
  podcast: { findMany: vi.fn() },
  story: { findMany: vi.fn() },
  blueskyWeeklyPost: { findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
}))
vi.mock('../lib/prisma.js', () => ({ default: mockPrisma }))

const mockBluesky = vi.hoisted(() => ({ createPost: vi.fn(), createPostAtMostOnce: vi.fn(), isBlueskyConfigured: vi.fn(() => true) }))
vi.mock('../lib/bluesky.js', () => mockBluesky)
vi.mock('../lib/logger.js', () => ({ createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))

const { config } = await import('../config.js')
const { postWeeklyItems, dueWeeklyItems } = await import('./blueskyWeekly.js')
const { SOCIAL_POST_AI_SEGMENT } = await import('../lib/aiLabelCopy.js')

const NOW = new Date('2026-12-26T07:30:00Z')

/** An issue's content as the newsletter stores it: one story heading with its marker per story. */
const content = (ids: string[]) => ids.map(id => `## Headline ${id} {story:${id}}\n\nText.`).join('\n\n')

const issue = { id: 'n1', slug: 'week-52-2026', title: 'Week 52, 2026', edition: 'full', content: content(['a', 'b']) }
const episode = { id: 'p1', title: 'Rivers come back', edition: 'full', episodeSummary: 'Two hosts on rivers.' }

beforeEach(() => {
  vi.clearAllMocks()
  config.bluesky.postDelayMs = 0
  config.bluesky.autoPost.enabled = true
  mockPrisma.newsletter.findMany.mockResolvedValue([issue])
  mockPrisma.podcast.findMany.mockResolvedValue([episode])
  mockPrisma.story.findMany.mockResolvedValue([
    { id: 'a', relevance: 5 },
    { id: 'b', relevance: 8 },
  ])
  mockPrisma.blueskyWeeklyPost.findMany.mockResolvedValue([])
  mockPrisma.blueskyWeeklyPost.create.mockImplementation(async ({ data }: { data: object }) => ({ id: 'row', ...data }))
  mockPrisma.blueskyWeeklyPost.update.mockResolvedValue({})
  mockBluesky.createPostAtMostOnce.mockResolvedValue({ uri: 'at://x/post/1', cid: 'cid' })
})

describe('dueWeeklyItems', () => {
  it('reads the issues and episodes published in the lookback window', async () => {
    await dueWeeklyItems(NOW)
    const since = new Date(NOW.getTime() - config.bluesky.weeklyPost.lookbackDays * 24 * 60 * 60 * 1000)
    expect(mockPrisma.newsletter.findMany.mock.calls[0]?.[0]?.where).toMatchObject({ status: 'published', slug: { not: null }, publishedAt: { gte: since } })
    expect(mockPrisma.podcast.findMany.mock.calls[0]?.[0]?.where).toMatchObject({ status: 'published', AND: [{ publishedAt: { gte: since } }] })
  })

  it('leaves out an item that already has a post in any status', async () => {
    mockPrisma.blueskyWeeklyPost.findMany.mockResolvedValue([{ kind: 'newsletter', itemId: 'n1' }])
    const items = await dueWeeklyItems(NOW)
    expect(items.map(i => `${i.kind}:${i.itemId}`)).toEqual(['podcast:p1'])
  })

  it("links an issue's web edition, with its headlines most relevant first and the AI label", async () => {
    const [item] = await dueWeeklyItems(NOW)
    expect(item?.linkCard.uri).toBe(`${config.siteUrl}/newsletter/week-52-2026`)
    expect(item?.text.split('\n').slice(1)).toEqual(['• Headline b', '• Headline a', SOCIAL_POST_AI_SEGMENT])
  })

  it("links an episode's page", async () => {
    const items = await dueWeeklyItems(NOW)
    expect(items[1]?.linkCard.uri).toBe(`${config.siteUrl}/podcast/p1/transcript`)
    expect(items[1]?.linkCard.description).toBe('Two hosts on rivers.')
  })
})

describe('postWeeklyItems', () => {
  it('claims each item before posting, posts it at most once, then records the post', async () => {
    const result = await postWeeklyItems(NOW)

    expect(result).toEqual({ posted: 2, failed: [], unrecorded: [], skipped: null })
    expect(mockPrisma.blueskyWeeklyPost.create).toHaveBeenCalledWith({ data: expect.objectContaining({ kind: 'newsletter', itemId: 'n1', status: 'draft' }) })
    // Never the retrying createPost: a timeout after an accepted post would post it twice
    expect(mockBluesky.createPost).not.toHaveBeenCalled()
    expect(mockBluesky.createPostAtMostOnce).toHaveBeenCalledTimes(2)
    expect(mockPrisma.blueskyWeeklyPost.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'published', postUri: 'at://x/post/1', postCid: 'cid' }) }),
    )
    expect(mockPrisma.blueskyWeeklyPost.create.mock.invocationCallOrder[0]).toBeLessThan(mockBluesky.createPostAtMostOnce.mock.invocationCallOrder[0] ?? 0)
  })

  it('posts nothing for an item another run claimed first', async () => {
    mockPrisma.blueskyWeeklyPost.create.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }))
    const result = await postWeeklyItems(NOW)
    expect(result.posted).toBe(1)
    expect(mockBluesky.createPostAtMostOnce).toHaveBeenCalledTimes(1)
  })

  it('marks a failed post failed, keeps it from being tried again, and goes on with the next item', async () => {
    mockBluesky.createPostAtMostOnce.mockRejectedValueOnce(new Error('rate limited'))
    const result = await postWeeklyItems(NOW)
    expect(result).toEqual({ posted: 1, failed: ['newsletter week-52-2026: rate limited'], unrecorded: [], skipped: null })
    expect(mockPrisma.blueskyWeeklyPost.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'failed', error: 'rate limited' } }))
  })

  it('counts a post whose record could not be written as posted but unrecorded, never as failed', async () => {
    mockPrisma.blueskyWeeklyPost.update.mockRejectedValueOnce(new Error('connection lost'))
    const result = await postWeeklyItems(NOW)

    expect(result).toEqual({ posted: 2, failed: [], unrecorded: ['newsletter week-52-2026: at://x/post/1 (cid cid)'], skipped: null })
    expect(mockPrisma.blueskyWeeklyPost.update).not.toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'failed' }) }))
  })

  it('reads and posts nothing while Bluesky is not connected', async () => {
    mockBluesky.isBlueskyConfigured.mockReturnValueOnce(false)
    expect(await postWeeklyItems(NOW)).toEqual({ posted: 0, failed: [], unrecorded: [], skipped: 'Bluesky is not connected' })
    expect(mockPrisma.newsletter.findMany).not.toHaveBeenCalled()
  })

  it('reads and posts nothing while BLUESKY_AUTO_POST_ENABLED is off, the kill switch it shares with the story posts', async () => {
    config.bluesky.autoPost.enabled = false
    expect(await postWeeklyItems(NOW)).toEqual({ posted: 0, failed: [], unrecorded: [], skipped: 'BLUESKY_AUTO_POST_ENABLED is off' })
    expect(mockPrisma.newsletter.findMany).not.toHaveBeenCalled()
    expect(mockBluesky.createPostAtMostOnce).not.toHaveBeenCalled()
  })
})
