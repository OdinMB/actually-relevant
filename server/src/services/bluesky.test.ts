import { describe, it, expect, vi, beforeEach } from 'vitest'
import { existsSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'
import { config } from '../config.js'

/** The client's static files, served at the site root (config.siteUrl). */
const CLIENT_PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'client', 'public')

const mockPrisma = vi.hoisted(() => ({
  story: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
  },
  blueskyPost: {
    create: vi.fn(),
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    count: vi.fn(),
  },
  $disconnect: vi.fn(),
}))

const mockBlueskyClient = vi.hoisted(() => ({
  createPost: vi.fn(),
  createReply: vi.fn(),
  getPostMetrics: vi.fn(),
  deletePost: vi.fn(),
  isBlueskyConfigured: vi.fn().mockReturnValue(true),
  getAuthorFeed: vi.fn(),
}))

const mockLlm = vi.hoisted(() => ({
  invoke: vi.fn(),
}))

vi.mock('../lib/prisma.js', () => ({ default: mockPrisma }))
vi.mock('../lib/bluesky.js', () => mockBlueskyClient)
vi.mock('./llm.js', () => ({
  getLLMByTier: vi.fn(() => ({
    withStructuredOutput: vi.fn(() => mockLlm),
  })),
  rateLimitDelay: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('../prompts/index.js', () => ({
  buildBlueskyPostPrompt: vi.fn(() => 'post prompt'),
}))
const mockPickBestStoryForSocial = vi.hoisted(() => vi.fn())
vi.mock('./socialMedia.js', () => ({ pickBestStoryForSocial: mockPickBestStoryForSocial }))

// The public ongoing story of each story (none unless a test names one)
const mockOverviewOf = vi.hoisted(() => vi.fn(async () => new Map<string, { slug: string; title: string; stories: number }>()))
vi.mock('./overviewPublic.js', () => ({ overviewOfStories: mockOverviewOf }))

const { BadRequestError } = await import('../utils/errors.js')
const {
  assemblePostText,
  calcMaxBlurbChars,
  generateDraft,
  pickAndDraft,
  updateDraft,
  deletePostRecord,
  publishPost,
  updateMetrics,
  listPosts,
  getFeed,
  invalidateFeedCache,
} = await import('./bluesky.js')

describe('assemblePostText', () => {
  it('assembles metadata line and editorial text', () => {
    const result = assemblePostText({
      blurb: 'A great discovery.',
      issueName: 'Climate',
      emotionTag: 'uplifting',
      publisherName: 'Nature',
    })
    expect(result).toBe('A great discovery.\nClimate | Uplifting | found on Nature | AI-generated')
  })

  it('ends the metadata line with the AI label even when issue and emotion are missing', () => {
    const result = assemblePostText({ blurb: 'Blurb.', issueName: null, emotionTag: null, publisherName: 'Reuters' })
    expect(result.split('\n')[1]).toBe('found on Reuters | AI-generated')
  })

  it('stays within 300 graphemes when the blurb uses its full limit, with the AI label included', () => {
    const parts = {
      issueName: 'Science & Technology',
      emotionTag: 'frustrating',
      publisherName: 'The International Journal of Very Long Publisher Names and Reports',
    }
    const blurb = 'x'.repeat(calcMaxBlurbChars(parts))
    const text = assemblePostText({ blurb, ...parts })
    expect([...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(text)].length).toBeLessThanOrEqual(300)
    expect(text.endsWith(' | AI-generated')).toBe(true)
  })

  it('capitalizes emotion tag', () => {
    const result = assemblePostText({
      blurb: 'Blurb.',
      issueName: 'Climate',
      emotionTag: 'uplifting',
      publisherName: 'Nature',
    })
    expect(result).toContain('Uplifting')
    expect(result).not.toContain('uplifting')
  })

  it('omits issue when null', () => {
    const result = assemblePostText({
      blurb: 'Blurb.',
      issueName: null,
      emotionTag: 'calm',
      publisherName: 'Reuters',
    })
    expect(result).toContain('Calm | found on Reuters')
    expect(result).not.toContain('null')
  })

  it('omits emotion when null', () => {
    const result = assemblePostText({
      blurb: 'Blurb.',
      issueName: 'Science',
      emotionTag: null,
      publisherName: 'Reuters',
    })
    expect(result).toContain('Science | found on Reuters')
  })

  it('puts the hashtags on a line of their own after the metadata line, which keeps the AI label last', () => {
    const result = assemblePostText({ blurb: 'Hook.', issueName: 'Wildlife', emotionTag: null, publisherName: 'Nature', hashtags: ['Climate'] })
    expect(result).toBe('Hook.\nWildlife | found on Nature | AI-generated\n#Climate')
  })

  it('leaves the blurb less room by exactly the hashtag line, so a full post stays within 300 graphemes', () => {
    const parts = { issueName: 'Science & Technology', emotionTag: 'frustrating', publisherName: 'P'.repeat(60) }
    const tagged = { ...parts, hashtags: ['GlobalDevelopment'] }
    expect(calcMaxBlurbChars(tagged)).toBe(calcMaxBlurbChars(parts) - '\n#GlobalDevelopment'.length)
    const text = assemblePostText({ blurb: 'x'.repeat(calcMaxBlurbChars(tagged)), ...tagged })
    expect([...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(text)].length).toBeLessThanOrEqual(300)
  })

  it('places metadata line after editorial text', () => {
    const result = assemblePostText({
      blurb: 'Editorial hook.',
      issueName: 'Science',
      emotionTag: 'calm',
      publisherName: 'Reuters',
    })
    const lines = result.split('\n')
    expect(lines[0]).toBe('Editorial hook.')
    expect(lines[1]).toContain('found on Reuters')
  })
})

describe('generateDraft', () => {
  beforeEach(() => vi.clearAllMocks())

  const mockStory = {
    id: 'story-1',
    title: 'Test Story',
    titleLabel: 'Tech',
    summary: 'A summary',
    relevanceSummary: 'Important because...',
    quote: 'A great quote',
    quoteAttribution: 'Author',
    emotionTag: 'uplifting',
    slug: 'test-story',
    sourceUrl: 'https://example.com/article',
    marketingBlurb: 'Short blurb',
    sourceTitle: 'Original Title',
    feed: { title: 'Example News', displayTitle: 'Example' },
    issue: { name: 'Technology' },
  }

  it('generates a draft post with assembled text', async () => {
    mockPrisma.story.findUnique.mockResolvedValue(mockStory)
    mockPrisma.blueskyPost.findFirst.mockResolvedValue(null)
    mockLlm.invoke.mockResolvedValue({ postText: 'A compelling editorial hook.' })
    mockPrisma.blueskyPost.create.mockResolvedValue({
      id: 'post-1',
      storyId: 'story-1',
      postText: 'A compelling editorial hook.\nTechnology | Uplifting | found on Example',
      status: 'draft',
      story: mockStory,
    })

    const result = await generateDraft('story-1')

    expect(result.status).toBe('draft')
    expect(mockPrisma.blueskyPost.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          storyId: 'story-1',
          postText: 'A compelling editorial hook.\nTechnology | Uplifting | found on Example | AI-generated',
          status: 'draft',
        }),
      }),
    )
  })

  // A topic of the site profile that has hashtags (this site's all have; a fork's may have none)
  const taggedTopic = config.site.topics.find(topic => topic.hashtags?.length)

  it.runIf(taggedTopic !== undefined)("tags the post with its top-level topic's hashtag, a subtopic with its parent's", async () => {
    mockPrisma.story.findUnique.mockResolvedValue({ ...mockStory, issue: { name: 'Biodiversity', slug: 'biodiversity', parent: { slug: taggedTopic!.slug } } })
    mockPrisma.blueskyPost.findFirst.mockResolvedValue(null)
    mockLlm.invoke.mockResolvedValue({ postText: 'Hook.' })
    mockPrisma.blueskyPost.create.mockImplementation(({ data }: any) => Promise.resolve({ id: 'post-1', ...data }))

    await generateDraft('story-1')

    expect((mockPrisma.blueskyPost.create.mock.calls[0][0] as any).data.postText).toBe(
      `Hook.\nBiodiversity | Uplifting | found on Example | AI-generated\n${taggedTopic!.hashtags!.map(tag => `#${tag}`).join(' ')}`,
    )
    expect(mockPrisma.story.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ include: expect.objectContaining({ issue: { include: { parent: true } } }) }),
    )
  })

  it('throws if story not found', async () => {
    mockPrisma.story.findUnique.mockResolvedValue(null)
    await expect(generateDraft('missing')).rejects.toThrow('Story not found')
  })

  it('throws if story has no title', async () => {
    mockPrisma.story.findUnique.mockResolvedValue({ ...mockStory, title: null })
    await expect(generateDraft('story-1')).rejects.toThrow('must be fully analyzed')
  })

  it("names a researched story's outside sources where the blurb keeps its room, and drops them where it would not", async () => {
    const outlets = ['DW', 'BBC', 'PBS'].map(name => ({ name, host: null, url: null }))
    mockPrisma.blueskyPost.findFirst.mockResolvedValue(null)
    mockLlm.invoke.mockResolvedValue({ postText: 'Hook.' })
    mockPrisma.blueskyPost.create.mockImplementation(({ data }: any) => Promise.resolve({ id: 'post-1', ...data }))

    mockPrisma.story.findUnique.mockResolvedValueOnce({ ...mockStory, sourceSummary: { count: 4, outlets } })
    await generateDraft('story-1')
    expect((mockPrisma.blueskyPost.create.mock.calls[0][0] as any).data.postText).toBe(
      'Hook.\nTechnology | Uplifting | found on Example + 4 sources | AI-generated',
    )

    // A publisher name long enough that the count would leave the blurb under its floor
    const longName = 'P'.repeat(100)
    mockPrisma.story.findUnique.mockResolvedValueOnce({ ...mockStory, feed: { title: longName, displayTitle: null }, sourceSummary: { count: 4, outlets } })
    await generateDraft('story-1')
    expect((mockPrisma.blueskyPost.create.mock.calls[1][0] as any).data.postText).toBe(`Hook.\nTechnology | Uplifting | found on ${longName} | AI-generated`)
  })

  it('throws if story already has a Bluesky post', async () => {
    mockPrisma.story.findUnique.mockResolvedValue(mockStory)
    mockPrisma.blueskyPost.findFirst.mockResolvedValue({ id: 'existing-post' })
    await expect(generateDraft('story-1')).rejects.toThrow('already has a Bluesky post')
  })
})

describe('pickAndDraft', () => {
  beforeEach(() => vi.clearAllMocks())

  it('picks with the shared picker for Bluesky, which skips stories already posted there', async () => {
    mockPickBestStoryForSocial.mockRejectedValueOnce(new BadRequestError('All selected stories already have a Bluesky post'))

    await expect(pickAndDraft(['story-1', 'story-2'])).rejects.toThrow('already have a Bluesky post')

    expect(mockPickBestStoryForSocial).toHaveBeenCalledWith(['story-1', 'story-2'], 'bluesky')
    expect(mockPrisma.blueskyPost.create).not.toHaveBeenCalled()
  })
})

describe('updateDraft', () => {
  beforeEach(() => vi.clearAllMocks())

  it('updates draft text', async () => {
    mockPrisma.blueskyPost.findUnique.mockResolvedValue({ id: 'post-1', status: 'draft' })
    mockPrisma.blueskyPost.update.mockResolvedValue({ id: 'post-1', postText: 'Updated text', status: 'draft' })

    const result = await updateDraft('post-1', 'Updated text')
    expect(result.postText).toBe('Updated text')
  })

  it('throws when post not found', async () => {
    mockPrisma.blueskyPost.findUnique.mockResolvedValue(null)
    await expect(updateDraft('missing', 'text')).rejects.toThrow('Post not found')
  })

  it('throws when post is not a draft', async () => {
    mockPrisma.blueskyPost.findUnique.mockResolvedValue({ id: 'post-1', status: 'published' })
    await expect(updateDraft('post-1', 'text')).rejects.toThrow('Can only edit draft posts')
  })
})

describe('deletePostRecord', () => {
  beforeEach(() => vi.clearAllMocks())

  it('deletes a draft post without calling Bluesky API', async () => {
    mockPrisma.blueskyPost.findUnique.mockResolvedValue({ id: 'post-1', status: 'draft', postUri: null })
    await deletePostRecord('post-1')
    expect(mockPrisma.blueskyPost.delete).toHaveBeenCalledWith({ where: { id: 'post-1' } })
    expect(mockBlueskyClient.deletePost).not.toHaveBeenCalled()
  })

  it('deletes a published post and removes from Bluesky', async () => {
    mockPrisma.blueskyPost.findUnique.mockResolvedValue({ id: 'post-1', status: 'published', postUri: 'at://did/post/1' })
    mockBlueskyClient.deletePost.mockResolvedValue(undefined)
    await deletePostRecord('post-1')
    expect(mockBlueskyClient.deletePost).toHaveBeenCalledWith('at://did/post/1')
    expect(mockPrisma.blueskyPost.delete).toHaveBeenCalledWith({ where: { id: 'post-1' } })
  })

  it('still deletes DB record if Bluesky API fails', async () => {
    mockPrisma.blueskyPost.findUnique.mockResolvedValue({ id: 'post-1', status: 'published', postUri: 'at://did/post/1' })
    mockBlueskyClient.deletePost.mockRejectedValue(new Error('Not found'))
    await deletePostRecord('post-1')
    expect(mockPrisma.blueskyPost.delete).toHaveBeenCalledWith({ where: { id: 'post-1' } })
  })

  it('throws when post not found', async () => {
    mockPrisma.blueskyPost.findUnique.mockResolvedValue(null)
    await expect(deletePostRecord('missing')).rejects.toThrow('Post not found')
  })
})

describe('publishPost', () => {
  beforeEach(() => vi.clearAllMocks())

  it('publishes a draft to Bluesky', async () => {
    const mockPost = {
      id: 'post-1',
      status: 'draft',
      postText: 'Great post',
      story: {
        slug: 'test-story',
        title: 'Test',
        sourceTitle: 'Original',
        sourceUrl: 'https://example.com',
        marketingBlurb: 'Blurb',
        summary: 'Summary',
        feed: { title: 'Feed', displayTitle: 'Feed Name' },
      },
    }
    mockPrisma.blueskyPost.findUnique.mockResolvedValue(mockPost)
    mockBlueskyClient.createPost.mockResolvedValue({ uri: 'at://did/post/1', cid: 'cid123' })
    mockPrisma.blueskyPost.update.mockResolvedValue({
      ...mockPost,
      status: 'published',
      postUri: 'at://did/post/1',
      postCid: 'cid123',
    })

    const result = await publishPost('post-1')
    expect(result.status).toBe('published')
    expect(mockBlueskyClient.createPost).toHaveBeenCalled()
  })

  describe('timeline reply', () => {
    const post = {
      id: 'post-1',
      status: 'draft',
      postText: 'Great post',
      story: {
        id: 'story-1',
        slug: 's',
        title: 'T',
        sourceTitle: 'O',
        sourceUrl: 'https://example.com',
        summary: 'S',
        feed: { title: 'F', displayTitle: null },
      },
    }
    beforeEach(() => {
      mockPrisma.blueskyPost.findUnique.mockResolvedValue(post)
      mockBlueskyClient.createPost.mockResolvedValue({ uri: 'at://did/post/1', cid: 'cid123' })
      mockPrisma.blueskyPost.update.mockResolvedValue({ ...post, status: 'published' })
    })

    it("replies in the post's thread with the timeline of the story's ongoing story, no AI title in it", async () => {
      mockOverviewOf.mockResolvedValueOnce(new Map([['story-1', { slug: 'ebola', title: 'Ebola in Ituri', stories: 3 }]]))
      mockBlueskyClient.createReply.mockResolvedValue({ uri: 'at://did/post/2', cid: 'cid2' })
      await publishPost('post-1')
      expect(mockBlueskyClient.createReply).toHaveBeenCalledWith(`Part of an ongoing story. See the timeline: ${config.siteUrl}/ongoing/ebola`, {
        uri: 'at://did/post/1',
        cid: 'cid123',
      })
    })

    it('posts no reply for a story in none, and a failed reply leaves the post published', async () => {
      await publishPost('post-1')
      expect(mockBlueskyClient.createReply).not.toHaveBeenCalled()

      mockOverviewOf.mockResolvedValueOnce(new Map([['story-1', { slug: 'ebola', title: 'Ebola', stories: 3 }]]))
      mockBlueskyClient.createReply.mockRejectedValueOnce(new Error('rate limited'))
      expect((await publishPost('post-1')).status).toBe('published')
      expect(mockPrisma.blueskyPost.update).not.toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'failed' }) }))
    })
  })

  it("points the link-card thumbnail at the story's own preview image", async () => {
    mockPrisma.blueskyPost.findUnique.mockResolvedValue({
      id: 'post-1',
      status: 'draft',
      postText: 'Great post',
      story: {
        slug: 'test-story',
        title: 'Test',
        sourceTitle: 'Original',
        sourceUrl: 'https://example.com',
        marketingBlurb: 'Blurb',
        summary: 'Summary',
        feed: { title: 'Feed', displayTitle: 'Feed Name' },
      },
    })
    mockBlueskyClient.createPost.mockResolvedValue({ uri: 'at://did/post/1', cid: 'cid123' })
    mockPrisma.blueskyPost.update.mockResolvedValue({ id: 'post-1', status: 'published' })

    await publishPost('post-1')

    const linkCard = mockBlueskyClient.createPost.mock.calls[0][1] as { thumbUrl?: string }
    expect(linkCard.thumbUrl).toBe(`${config.apiUrl}/api/stories/test-story/og.png`)
  })

  it('falls back to an image the client actually ships for a story without a slug', async () => {
    mockPrisma.blueskyPost.findUnique.mockResolvedValue({
      id: 'post-1',
      status: 'draft',
      postText: 'Great post',
      story: {
        slug: null,
        title: 'Test',
        sourceTitle: 'Original',
        sourceUrl: 'https://example.com',
        marketingBlurb: 'Blurb',
        summary: 'Summary',
        feed: { title: 'Feed', displayTitle: 'Feed Name' },
      },
    })
    mockBlueskyClient.createPost.mockResolvedValue({ uri: 'at://did/post/1', cid: 'cid123' })
    mockPrisma.blueskyPost.update.mockResolvedValue({ id: 'post-1', status: 'published' })

    await publishPost('post-1')

    const linkCard = mockBlueskyClient.createPost.mock.calls[0][1] as { thumbUrl?: string }
    expect(linkCard.thumbUrl?.startsWith(config.siteUrl)).toBe(true)
    const servedPath = linkCard.thumbUrl!.slice(config.siteUrl.length)
    expect(existsSync(join(CLIENT_PUBLIC_DIR, servedPath))).toBe(true)
  })

  it('marks as failed on API error', async () => {
    const mockPost = {
      id: 'post-1',
      status: 'draft',
      postText: 'Great post',
      story: {
        slug: 'test-story',
        title: 'Test',
        sourceTitle: 'Original',
        sourceUrl: 'https://example.com',
        marketingBlurb: 'Blurb',
        summary: 'Summary',
        feed: { title: 'Feed', displayTitle: 'Feed Name' },
      },
    }
    mockPrisma.blueskyPost.findUnique.mockResolvedValue(mockPost)
    mockBlueskyClient.createPost.mockRejectedValue(new Error('API error'))
    mockPrisma.blueskyPost.update.mockResolvedValue({ ...mockPost, status: 'failed', error: 'API error' })

    await expect(publishPost('post-1')).rejects.toThrow('API error')
    expect(mockPrisma.blueskyPost.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'failed', error: 'API error' }),
      }),
    )
  })
})

describe('updateMetrics', () => {
  beforeEach(() => vi.clearAllMocks())

  it('updates metrics for published posts', async () => {
    mockPrisma.blueskyPost.findMany.mockResolvedValue([
      { id: 'post-1', postUri: 'at://did/post/1' },
      { id: 'post-2', postUri: 'at://did/post/2' },
    ])
    mockBlueskyClient.getPostMetrics
      .mockResolvedValueOnce({ likeCount: 5, repostCount: 2, replyCount: 1, quoteCount: 0 })
      .mockResolvedValueOnce({ likeCount: 10, repostCount: 3, replyCount: 2, quoteCount: 1 })
    mockPrisma.blueskyPost.update.mockResolvedValue({})

    await updateMetrics()

    expect(mockPrisma.blueskyPost.update).toHaveBeenCalledTimes(2)
    expect(mockPrisma.blueskyPost.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'post-1' },
        data: expect.objectContaining({ likeCount: 5, repostCount: 2 }),
      }),
    )
  })

  it('continues on individual post failure', async () => {
    mockPrisma.blueskyPost.findMany.mockResolvedValue([
      { id: 'post-1', postUri: 'at://did/post/1' },
      { id: 'post-2', postUri: 'at://did/post/2' },
    ])
    mockBlueskyClient.getPostMetrics
      .mockRejectedValueOnce(new Error('Not found'))
      .mockResolvedValueOnce({ likeCount: 10, repostCount: 3, replyCount: 2, quoteCount: 1 })
    mockPrisma.blueskyPost.update.mockResolvedValue({})

    await updateMetrics()

    // Only the second post should have been updated
    expect(mockPrisma.blueskyPost.update).toHaveBeenCalledTimes(1)
  })
})

describe('listPosts', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns paginated posts', async () => {
    const posts = [{ id: 'post-1' }, { id: 'post-2' }]
    mockPrisma.blueskyPost.findMany.mockResolvedValue(posts)
    mockPrisma.blueskyPost.count.mockResolvedValue(10)

    const result = await listPosts({ page: 1, limit: 20 })
    expect(result.posts).toHaveLength(2)
    expect(result.total).toBe(10)
    expect(result.page).toBe(1)
  })

  it('filters by status', async () => {
    mockPrisma.blueskyPost.findMany.mockResolvedValue([])
    mockPrisma.blueskyPost.count.mockResolvedValue(0)

    await listPosts({ status: 'published' })

    expect(mockPrisma.blueskyPost.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: 'published' },
      }),
    )
  })
})

describe('getFeed', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    invalidateFeedCache()
  })

  it('returns empty when not configured', async () => {
    mockBlueskyClient.isBlueskyConfigured.mockReturnValue(false)

    const result = await getFeed({})
    expect(result.feed).toHaveLength(0)
    expect(result.dbOnlyPosts).toHaveLength(0)
  })

  it('merges API feed with DB tracked posts', async () => {
    mockBlueskyClient.isBlueskyConfigured.mockReturnValue(true)
    mockBlueskyClient.getAuthorFeed.mockResolvedValue({
      items: [
        {
          uri: 'at://did/post/1',
          cid: 'cid1',
          text: 'Tracked post',
          createdAt: '2025-01-01T00:00:00Z',
          indexedAt: '2025-01-01T00:00:00Z',
          likeCount: 5,
          repostCount: 1,
          replyCount: 0,
          quoteCount: 0,
          isRepost: false,
        },
        {
          uri: 'at://did/post/2',
          cid: 'cid2',
          text: 'Untracked post',
          createdAt: '2025-01-02T00:00:00Z',
          indexedAt: '2025-01-02T00:00:00Z',
          likeCount: 3,
          repostCount: 0,
          replyCount: 1,
          quoteCount: 0,
          isRepost: false,
        },
      ],
      cursor: 'next-cursor',
    })

    // One post is tracked in DB
    mockPrisma.blueskyPost.findMany
      .mockResolvedValueOnce([
        { id: 'db-1', postUri: 'at://did/post/1', status: 'published', story: { title: 'My Story', slug: 'my-story', issue: { name: 'Climate' } } },
      ])
      // Draft/failed query
      .mockResolvedValueOnce([])

    const result = await getFeed({})

    expect(result.feed).toHaveLength(2)
    expect(result.feed[0].trackedPostId).toBe('db-1')
    expect(result.feed[0].storyTitle).toBe('My Story')
    expect(result.feed[1].trackedPostId).toBeNull()
    expect(result.cursor).toBe('next-cursor')
  })

  it('includes draft/failed posts on first page', async () => {
    mockBlueskyClient.isBlueskyConfigured.mockReturnValue(true)
    mockBlueskyClient.getAuthorFeed.mockResolvedValue({ items: [], cursor: undefined })

    // Cross-reference query (empty)
    mockPrisma.blueskyPost.findMany
      // Draft/failed query
      .mockResolvedValueOnce([
        {
          id: 'draft-1',
          postText: 'Draft post',
          status: 'draft',
          error: null,
          createdAt: new Date(),
          story: { title: 'Draft Story', slug: 'draft-story', issue: { name: 'Tech' } },
        },
      ])

    const result = await getFeed({})

    expect(result.dbOnlyPosts).toHaveLength(1)
    expect(result.dbOnlyPosts[0].status).toBe('draft')
    expect(result.dbOnlyPosts[0].storyTitle).toBe('Draft Story')
  })

  it('skips draft/failed when cursor is provided', async () => {
    mockBlueskyClient.isBlueskyConfigured.mockReturnValue(true)
    mockBlueskyClient.getAuthorFeed.mockResolvedValue({ items: [], cursor: undefined })

    // No cross-reference needed (empty items)

    const result = await getFeed({ cursor: 'some-cursor' })

    expect(result.dbOnlyPosts).toHaveLength(0)
    // Only one findMany call (for cross-reference, not draft/failed)
  })
})
