import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

/** A vector of the length the `story_embeddings` column holds (`config.embedding.dimensions`). */
const vec = (x: number) => Array<number>(1536).fill(x)

vi.mock('openai', () => {
  const mockCreate = vi.fn()
  const constructorOptions: unknown[] = []
  return {
    default: class OpenAI {
      embeddings = { create: mockCreate }
      constructor(options?: unknown) {
        constructorOptions.push(options)
      }
    },
    __mockCreate: mockCreate,
    __constructorOptions: constructorOptions,
  }
})

vi.mock('../lib/prisma.js', () => ({
  default: {
    $queryRaw: vi.fn(),
    $executeRaw: vi.fn(),
  },
}))

const mockLogger = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
}))
vi.mock('../lib/logger.js', () => ({
  createLogger: () => mockLogger,
}))

const mockFetchStoryForEmbedding = vi.hoisted(() => vi.fn())
const mockFetchStoriesForEmbedding = vi.hoisted(() => vi.fn())
const mockSaveEmbedding = vi.hoisted(() => vi.fn())
vi.mock('../lib/vectors.js', () => ({
  fetchStoryForEmbedding: mockFetchStoryForEmbedding,
  fetchStoriesForEmbedding: mockFetchStoriesForEmbedding,
  saveEmbedding: mockSaveEmbedding,
}))

const {
  buildEmbeddingContent,
  computeContentHash,
  needsEmbeddingUpdate,
  generateEmbedding,
  generateEmbeddingsBatch,
  generateEmbeddingForContent,
  ensureEmbedding,
  ensureEmbeddings,
} = await import('./embedding.js')

// Access the mock through the module
const openaiModule = await import('openai')
const { openAiFetch } = await import('./openaiFetch.js')
const mockCreate = (openaiModule as any).__mockCreate as ReturnType<typeof vi.fn>
const openaiConstructorOptions = (openaiModule as any).__constructorOptions as unknown[]

describe('OpenAI embeddings client retries', () => {
  it("lets the SDK retry, with the chat models' 3 retries", () => {
    expect(openaiConstructorOptions).toEqual([{ maxRetries: 3, fetch: openAiFetch }])
  })

  describe('at another OpenAI-compatible server', () => {
    afterEach(() => {
      vi.unstubAllEnvs()
    })

    /** The options the client is built with when embedding.ts loads under `env`. */
    async function clientOptionsUnder(env: Record<string, string>): Promise<unknown> {
      for (const name of ['OPENAI_BASE_URL', 'OPENAI_API_BASE', 'OPENAI_EMBEDDINGS_BASE_URL', 'OPENAI_EMBEDDINGS_API_KEY']) vi.stubEnv(name, env[name] ?? '')
      vi.resetModules()
      const fresh = await import('openai')
      await import('./embedding.js')
      const { openAiFetch: freshFetch } = await import('./openaiFetch.js')
      const options = (fresh as unknown as { __constructorOptions: Record<string, unknown>[] }).__constructorOptions.at(-1) ?? {}
      expect(options.fetch).toBe(freshFetch)
      return { ...options, fetch: 'openAiFetch' }
    }

    it('builds the client exactly as before when nothing is set', async () => {
      expect(await clientOptionsUnder({})).toStrictEqual({ maxRetries: 3, fetch: 'openAiFetch' })
    })

    it('follows OPENAI_BASE_URL, with the chat key', async () => {
      expect(await clientOptionsUnder({ OPENAI_BASE_URL: 'http://localhost:11434/v1' })).toEqual({
        maxRetries: 3,
        fetch: 'openAiFetch',
        baseURL: 'http://localhost:11434/v1',
      })
    })

    it('prefers a base URL and a key of its own', async () => {
      expect(
        await clientOptionsUnder({
          OPENAI_BASE_URL: 'https://openrouter.ai/api/v1',
          OPENAI_EMBEDDINGS_BASE_URL: 'https://api.openai.com/v1',
          OPENAI_EMBEDDINGS_API_KEY: 'sk-embeddings-test',
        }),
      ).toEqual({ maxRetries: 3, fetch: 'openAiFetch', baseURL: 'https://api.openai.com/v1', apiKey: 'sk-embeddings-test' })
    })
  })

  it('does not retry on top of the SDK: a failed request is made once', async () => {
    vi.clearAllMocks()
    mockCreate.mockRejectedValue(Object.assign(new Error('rate limited'), { status: 429 }))
    await expect(generateEmbedding('text')).rejects.toThrow('rate limited')
    expect(mockCreate).toHaveBeenCalledTimes(1)
  })
})

describe('buildEmbeddingContent', () => {
  it('builds content with all fields present', () => {
    const story = {
      id: '1',
      title: 'AI Breakthrough',
      titleLabel: 'Technology',
      summary: 'Researchers achieve major milestone',
      embeddingContentHash: null,
    }

    const content = buildEmbeddingContent(story)
    expect(content).toBe('Technology: AI Breakthrough\nResearchers achieve major milestone')
  })

  it('uses title alone when titleLabel is null', () => {
    const story = {
      id: '1',
      title: 'Climate Report',
      titleLabel: null,
      summary: 'New data published',
      embeddingContentHash: null,
    }

    const content = buildEmbeddingContent(story)
    expect(content).toBe('Climate Report\nNew data published')
  })

  it('handles missing title gracefully', () => {
    const story = {
      id: '1',
      title: null,
      titleLabel: 'Health',
      summary: 'Some summary',
      embeddingContentHash: null,
    }

    const content = buildEmbeddingContent(story)
    expect(content).toBe('Some summary')
  })

  it('handles missing summary', () => {
    const story = {
      id: '1',
      title: 'Just a Title',
      titleLabel: 'Science',
      summary: null,
      embeddingContentHash: null,
    }

    const content = buildEmbeddingContent(story)
    expect(content).toBe('Science: Just a Title')
  })

  it('handles all fields null', () => {
    const story = {
      id: '1',
      title: null,
      titleLabel: null,
      summary: null,
      embeddingContentHash: null,
    }

    const content = buildEmbeddingContent(story)
    expect(content).toBe('')
  })
})

describe('computeContentHash', () => {
  it('produces deterministic hex hash', () => {
    const hash1 = computeContentHash('hello world')
    const hash2 = computeContentHash('hello world')
    expect(hash1).toBe(hash2)
    expect(hash1).toHaveLength(64) // SHA-256 hex
  })

  it('produces different hashes for different content', () => {
    const hash1 = computeContentHash('content A')
    const hash2 = computeContentHash('content B')
    expect(hash1).not.toBe(hash2)
  })
})

describe('needsEmbeddingUpdate', () => {
  it('returns true when hash is null (no existing embedding)', () => {
    expect(needsEmbeddingUpdate({ embeddingContentHash: null }, 'abc123')).toBe(true)
  })

  it('returns true when hashes differ', () => {
    expect(needsEmbeddingUpdate({ embeddingContentHash: 'old' }, 'new')).toBe(true)
  })

  it('returns false when hashes match', () => {
    expect(needsEmbeddingUpdate({ embeddingContentHash: 'same' }, 'same')).toBe(false)
  })
})

describe('generateEmbedding', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns embedding vector from OpenAI', async () => {
    const mockEmbedding = vec(0.1)
    mockCreate.mockResolvedValue({
      data: [{ embedding: mockEmbedding, index: 0 }],
    })

    const result = await generateEmbedding('test text')
    expect(result).toEqual(mockEmbedding)
    expect(mockCreate).toHaveBeenCalledWith({
      model: 'text-embedding-3-small',
      input: 'test text',
      dimensions: 1536,
    })
  })

  it("refuses a vector of another length than the column's, naming EMBEDDING_MODEL", async () => {
    mockCreate.mockResolvedValue({ data: [{ embedding: Array<number>(768).fill(0.1), index: 0 }] })
    await expect(generateEmbedding('test text')).rejects.toThrow(/768 dimensions.*1536.*EMBEDDING_MODEL/s)
  })
})

describe('generateEmbeddingsBatch', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns embeddings in correct order', async () => {
    mockCreate.mockResolvedValue({
      data: [
        { embedding: vec(0.3), index: 2 },
        { embedding: vec(0.1), index: 0 },
        { embedding: vec(0.2), index: 1 },
      ],
    })

    const result = await generateEmbeddingsBatch(['a', 'b', 'c'])
    expect(result).toEqual([vec(0.1), vec(0.2), vec(0.3)])
  })

  it('refuses a batch with any vector of another length', async () => {
    mockCreate.mockResolvedValue({
      data: [
        { embedding: vec(0.1), index: 0 },
        { embedding: Array<number>(1024).fill(0.1), index: 1 },
      ],
    })
    await expect(generateEmbeddingsBatch(['a', 'b'])).rejects.toThrow(/1024 dimensions/)
  })
})

describe('generateEmbeddingForContent', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns embedding and hash when content has changed', async () => {
    mockCreate.mockResolvedValue({
      data: [{ embedding: vec(0.2), index: 0 }],
    })

    const result = await generateEmbeddingForContent({
      title: 'Test Title',
      titleLabel: 'Topic',
      summary: 'A summary',
      embeddingContentHash: null, // no existing hash = force generation
    })

    expect(result).not.toBeNull()
    expect(result!.embedding).toEqual(vec(0.2))
    expect(result!.hash).toHaveLength(64) // SHA-256
    expect(mockCreate).toHaveBeenCalled()
  })

  it('returns null when content has not changed (hash matches)', async () => {
    // Pre-compute the hash for "Topic: Test Title\nA summary"
    const content = 'Topic: Test Title\nA summary'
    const hash = computeContentHash(content)

    const result = await generateEmbeddingForContent({
      title: 'Test Title',
      titleLabel: 'Topic',
      summary: 'A summary',
      embeddingContentHash: hash,
    })

    expect(result).toBeNull()
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it('returns null when all content fields are empty', async () => {
    const result = await generateEmbeddingForContent({
      title: null,
      titleLabel: null,
      summary: null,
      embeddingContentHash: null,
    })

    expect(result).toBeNull()
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it('throws when OpenAI call fails', async () => {
    mockCreate.mockRejectedValue(new Error('OpenAI API error'))

    await expect(
      generateEmbeddingForContent({
        title: 'Test',
        titleLabel: null,
        summary: 'Summary',
        embeddingContentHash: null,
      }),
    ).rejects.toThrow('OpenAI API error')
  })
})

describe('ensureEmbedding', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('generates and saves embedding when missing', async () => {
    mockFetchStoryForEmbedding.mockResolvedValue({
      id: 'story-1',
      title: 'Test',
      titleLabel: null,
      summary: 'Summary',
      embeddingContentHash: null,
      status: 'selected',
    })
    mockCreate.mockResolvedValue({
      data: [{ embedding: vec(0.2), index: 0 }],
    })
    mockSaveEmbedding.mockResolvedValue(undefined)

    await ensureEmbedding('story-1')

    expect(mockFetchStoryForEmbedding).toHaveBeenCalledWith('story-1')
    expect(mockCreate).toHaveBeenCalled()
    expect(mockSaveEmbedding).toHaveBeenCalledWith('story-1', vec(0.2), expect.any(String))
  })

  it('skips when embedding is already current', async () => {
    const content = 'Test\nSummary'
    const hash = computeContentHash(content)
    mockFetchStoryForEmbedding.mockResolvedValue({
      id: 'story-1',
      title: 'Test',
      titleLabel: null,
      summary: 'Summary',
      embeddingContentHash: hash,
      status: 'analyzed',
    })

    await ensureEmbedding('story-1')

    expect(mockCreate).not.toHaveBeenCalled()
    expect(mockSaveEmbedding).not.toHaveBeenCalled()
  })

  it('does nothing when story not found', async () => {
    mockFetchStoryForEmbedding.mockResolvedValue(null)

    await ensureEmbedding('nonexistent')

    expect(mockCreate).not.toHaveBeenCalled()
    expect(mockSaveEmbedding).not.toHaveBeenCalled()
  })

  it('does nothing when content is empty', async () => {
    mockFetchStoryForEmbedding.mockResolvedValue({
      id: 'story-1',
      title: null,
      titleLabel: null,
      summary: null,
      embeddingContentHash: null,
      status: 'selected',
    })

    await ensureEmbedding('story-1')

    expect(mockCreate).not.toHaveBeenCalled()
    expect(mockSaveEmbedding).not.toHaveBeenCalled()
  })

  it('logs warning and does not throw on OpenAI failure', async () => {
    mockFetchStoryForEmbedding.mockResolvedValue({
      id: 'story-1',
      title: 'Test',
      titleLabel: null,
      summary: 'Summary',
      embeddingContentHash: null,
      status: 'selected',
    })
    mockCreate.mockRejectedValue(new Error('OpenAI API error'))

    await ensureEmbedding('story-1')

    expect(mockLogger.warn).toHaveBeenCalledWith(expect.objectContaining({ storyId: 'story-1' }), expect.stringContaining('failed to ensure embedding'))
    expect(mockSaveEmbedding).not.toHaveBeenCalled()
  })
})

describe('ensureEmbeddings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('generates and saves embeddings for stories missing them', async () => {
    mockFetchStoriesForEmbedding.mockResolvedValue([{ id: 'story-1', title: 'Story 1', titleLabel: null, summary: 'Summary 1', embeddingContentHash: null }])
    mockCreate.mockResolvedValue({
      data: [{ embedding: vec(0.5), index: 0 }],
    })
    mockSaveEmbedding.mockResolvedValue(undefined)

    await ensureEmbeddings(['story-1'])

    expect(mockFetchStoriesForEmbedding).toHaveBeenCalledWith(['story-1'])
    expect(mockSaveEmbedding).toHaveBeenCalledWith('story-1', vec(0.5), expect.any(String))
  })

  it('logs warning when some embeddings fail', async () => {
    mockFetchStoriesForEmbedding.mockResolvedValue([{ id: 'story-1', title: 'S1', titleLabel: null, summary: 'Sum1', embeddingContentHash: null }])
    mockCreate.mockRejectedValue(new Error('API error'))

    await ensureEmbeddings(['story-1'])

    expect(mockLogger.warn).toHaveBeenCalledWith(expect.objectContaining({ failedCount: 1 }), expect.stringContaining('failed during ensure'))
  })

  it('does not warn when all succeed', async () => {
    mockFetchStoriesForEmbedding.mockResolvedValue([{ id: 'story-1', title: 'S1', titleLabel: null, summary: 'Sum1', embeddingContentHash: null }])
    mockCreate.mockResolvedValue({
      data: [{ embedding: vec(0.1), index: 0 }],
    })
    mockSaveEmbedding.mockResolvedValue(undefined)

    await ensureEmbeddings(['story-1'])

    expect(mockLogger.warn).not.toHaveBeenCalled()
  })

  it('handles empty array', async () => {
    await ensureEmbeddings([])

    expect(mockFetchStoriesForEmbedding).not.toHaveBeenCalled()
  })
})
