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
    findUnique: vi.fn(),
    count: vi.fn(),
  },
  newsletter: { findFirst: vi.fn() },
  podcast: { findFirst: vi.fn() },
  contextBox: { findFirst: vi.fn(), findMany: vi.fn() },
  contextFact: { findMany: vi.fn() },
  // No pass wrote cards here, so the context runs' are served
  passBox: { findFirst: vi.fn(), findMany: vi.fn() },
  $queryRaw: vi.fn(),
  $disconnect: vi.fn(),
}))
// A filtered nearest-neighbour query is one $queryRaw here, without its index settings
vi.mock('../../lib/vectors.js', async importOriginal => ({
  ...(await importOriginal<typeof import('../../lib/vectors.js')>()),
  queryNearest: (query: unknown) => mockPrisma.$queryRaw(query),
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
const { aiGeneratedMarker, AI_GENERATED_PODCAST_FIELDS, IPTC_TRAINED_ALGORITHMIC_MEDIA } = await import('../../lib/aiProvenance.js')
const { podcastEpisodeAiLine } = await import('../../lib/aiLabelCopy.js')

/** The marker as JSON serializes it: the route must attach exactly this. */
function expectedMarker(story: Parameters<typeof aiGeneratedMarker>[0]) {
  return JSON.parse(JSON.stringify(aiGeneratedMarker(story)))
}

const publicStory = {
  id: 'story-1',
  sourceUrl: 'https://example.com/article',
  title: 'Published Article',
  datePublished: new Date('2024-01-15'),
  dateCrawled: new Date('2024-01-14'),
  status: 'published',
  relevancePre: 7,
  relevance: 9,
  emotionTag: 'uplifting',
  summary: 'A test summary',
  quote: 'A notable quote',
  marketingBlurb: 'Read this article',
  relevanceReasons: 'Very relevant',
  antifactors: 'None',
  feed: {
    title: 'Test Feed',
    issue: { name: 'AI & Technology', slug: 'ai-technology' },
  },
}

describe('Public Stories API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('GET /api/stories', () => {
    it('returns published stories without auth', async () => {
      mockPrisma.story.findMany.mockResolvedValue([publicStory])
      mockPrisma.story.count.mockResolvedValue(1)

      const res = await request(app).get('/api/stories')
      expect(res.status).toBe(200)
      expect(res.body.data).toHaveLength(1)
      expect(res.body.data[0].title).toBe('Published Article')
      expect(res.body.total).toBe(1)
      expect(res.body.page).toBe(1)
    })

    it('supports issueSlug filter', async () => {
      mockPrisma.story.findMany.mockResolvedValue([])
      mockPrisma.story.count.mockResolvedValue(0)

      const res = await request(app).get('/api/stories?issueSlug=ai-technology')
      expect(res.status).toBe(200)
    })

    it('supports search filter', async () => {
      mockPrisma.story.findMany.mockResolvedValue([publicStory])
      mockPrisma.story.count.mockResolvedValue(1)

      const res = await request(app).get('/api/stories?search=Published')
      expect(res.status).toBe(200)
    })

    it('rejects search queries longer than 200 characters', async () => {
      const longQuery = 'a'.repeat(201)
      const res = await request(app).get(`/api/stories?search=${longQuery}`)
      expect(res.status).toBe(400)
    })

    it('supports pagination', async () => {
      mockPrisma.story.findMany.mockResolvedValue([])
      mockPrisma.story.count.mockResolvedValue(50)

      const res = await request(app).get('/api/stories?page=2&pageSize=10')
      expect(res.status).toBe(200)
      expect(res.body.page).toBe(2)
      expect(res.body.pageSize).toBe(10)
    })

    it("accepts the embeddable widget's request, its ref=widget marker included", async () => {
      // client/public/widget.js runs on other sites, which a 400 here would break; usage counting reads the marker
      mockPrisma.story.findMany.mockResolvedValue([publicStory])
      mockPrisma.story.count.mockResolvedValue(1)

      const res = await request(app).get('/api/stories?pageSize=3&page=1&issueSlug=ai-technology&ref=widget')
      expect(res.status).toBe(200)
      expect(res.body.pageSize).toBe(3)
    })

    it('ignores positivity param (filtering is client-side)', async () => {
      mockPrisma.story.findMany.mockResolvedValue([publicStory])
      mockPrisma.story.count.mockResolvedValue(1)

      const res = await request(app).get('/api/stories?positivity=100')
      // Should still return all stories, positivity is not a server concern
      expect(res.status).toBe(200)
      expect(res.body.data).toHaveLength(1)
    })

    it('does not expose internal AI fields', async () => {
      mockPrisma.story.findMany.mockResolvedValue([publicStory])
      mockPrisma.story.count.mockResolvedValue(1)

      const res = await request(app).get('/api/stories')
      expect(res.status).toBe(200)
      // These internal fields should not be present
      expect(res.body.data[0].relevanceCalculation).toBeUndefined()
      expect(res.body.data[0].sourceContent).toBeUndefined()
    })

    it('marks the AI-generated fields of each listed story', async () => {
      mockPrisma.story.findMany.mockResolvedValue([publicStory])
      mockPrisma.story.count.mockResolvedValue(1)

      const res = await request(app).get('/api/stories')
      expect(res.body.data[0].aiGenerated).toEqual(expectedMarker(publicStory))
    })

    describe('incremental sync filters', () => {
      /** The where clause the listing query ran with. */
      function lastWhere() {
        return mockPrisma.story.findMany.mock.calls.at(-1)![0].where
      }

      it('filters on datePublished and relevance', async () => {
        mockPrisma.story.findMany.mockResolvedValue([publicStory])
        mockPrisma.story.count.mockResolvedValue(1)

        const res = await request(app).get('/api/stories?publishedSince=2026-10-01T00:00:00Z&publishedBefore=2026-10-08T12:00:00%2B02:00&minRelevance=7')
        expect(res.status).toBe(200)
        expect(lastWhere()).toEqual({
          status: 'published',
          AND: [{ datePublished: { gte: new Date('2026-10-01T00:00:00Z'), lt: new Date('2026-10-08T10:00:00Z') } }, { relevance: { gte: 7 } }],
        })
        // count runs on the same filter, so total and pages describe the filtered set
        expect(mockPrisma.story.count.mock.calls.at(-1)![0].where).toEqual(lastWhere())
      })

      it('accepts publishedSince on its own', async () => {
        mockPrisma.story.findMany.mockResolvedValue([])
        mockPrisma.story.count.mockResolvedValue(0)

        const res = await request(app).get('/api/stories?publishedSince=2026-10-01T00:00:00.000Z')
        expect(res.status).toBe(200)
        expect(lastWhere().AND).toEqual([{ datePublished: { gte: new Date('2026-10-01T00:00:00Z') } }])
      })

      it.each([
        ['publishedSince=yesterday', 'publishedSince'],
        ['publishedSince=2026-10-01', 'publishedSince'],
        ['publishedBefore=2026-13-01T00:00:00Z', 'publishedBefore'],
        ['minRelevance=0', 'minRelevance'],
        ['minRelevance=11', 'minRelevance'],
        ['minRelevance=7.5', 'minRelevance'],
        ['minRelevance=high', 'minRelevance'],
      ])('rejects %s with a 400 naming the parameter', async (qs, field) => {
        const res = await request(app).get(`/api/stories?${qs}`)
        expect(res.status).toBe(400)
        expect(res.body.error).toBe('Invalid query parameters')
        expect(res.body.details.fieldErrors[field]).toBeDefined()
        expect(mockPrisma.story.findMany).not.toHaveBeenCalled()
      })

      it('rejects a publishedSince that is not earlier than publishedBefore', async () => {
        const res = await request(app).get('/api/stories?publishedSince=2026-10-08T00:00:00Z&publishedBefore=2026-10-08T00:00:00Z')
        expect(res.status).toBe(400)
        expect(res.body.details.fieldErrors.publishedBefore).toEqual(['publishedSince must be earlier than publishedBefore'])
      })

      it('rejects the filters combined with search, which does not apply them', async () => {
        const res = await request(app).get('/api/stories?search=climate&minRelevance=7')
        expect(res.status).toBe(400)
        expect(res.body.details.fieldErrors.search[0]).toContain('cannot be combined with search')
        expect(mockPrisma.$queryRaw).not.toHaveBeenCalled()
      })
    })

    it('marks the AI-generated fields of search results', async () => {
      mockPrisma.story.findMany.mockResolvedValue([publicStory])

      const res = await request(app).get('/api/stories?search=Published')
      expect(res.status).toBe(200)
      expect(res.body.data[0].aiGenerated).toEqual(expectedMarker(publicStory))
    })
  })

  describe('GET /api/stories/:slug/related', () => {
    it('marks the AI-generated fields of related stories', async () => {
      // Source story, then a candidate pool small enough to skip the LLM re-rank
      mockPrisma.$queryRaw
        .mockResolvedValueOnce([{ id: 'source', title: 'Source', title_label: null }])
        .mockResolvedValueOnce([{ id: 'story-1', title: 'Published Article', title_label: null }])
      // The final fetch also returns the source, proving it is still published
      mockPrisma.story.findMany.mockResolvedValue([{ id: 'source' }, publicStory])

      const res = await request(app).get('/api/stories/source-slug/related')
      expect(res.status).toBe(200)
      expect(res.body).toHaveLength(1)
      expect(res.body[0].aiGenerated).toEqual(expectedMarker(publicStory))
    })

    it.each(['0', '-3', '11', '2.5', 'abc'])('refuses limit=%s', async limit => {
      const res = await request(app).get(`/api/stories/source-slug/related?limit=${limit}`)
      expect(res.status).toBe(400)
    })
  })

  describe('GET /api/stories/:slug/appearances', () => {
    const issueRow = {
      slug: 'week-42-2026',
      title: 'Week 42, 2026',
      publishedAt: new Date('2026-10-17T04:30:00Z'),
      createdAt: new Date('2026-10-17T04:00:00Z'),
      selectedStoryIds: ['story-1', 'story-2'],
    }
    const episodeRow = {
      id: 'podcast-1',
      title: 'W42: Clean air',
      kind: 'weekly',
      episodeSummary: 'Two hosts on clean air.',
      episodeStories: [
        { ref: 1, id: 'story-1', title: 'Published Article', publisher: 'Test Feed', sourceUrl: 'https://example.com/article', slug: 'published-article' },
      ],
      humanEdited: false,
      audioUrl: 'https://audio.example/e.mp3',
      audioBytes: 123,
      durationSec: 372,
      transcriptUrl: 'https://audio.example/e.vtt',
      chaptersUrl: 'https://audio.example/e.chapters.json',
      publishedAt: new Date('2026-10-17T05:00:00Z'),
    }

    it('names the newsletter issue and the podcast episode the published story appeared in, the episode with its AI line and marker', async () => {
      mockPrisma.story.findFirst.mockResolvedValue({ id: 'story-1' })
      mockPrisma.newsletter.findFirst.mockResolvedValue(issueRow)
      mockPrisma.podcast.findFirst.mockResolvedValue(episodeRow)

      const res = await request(app).get('/api/stories/published-article/appearances')
      expect(res.status).toBe(200)
      expect(res.headers['cache-control']).toBe('public, max-age=300')
      expect(mockPrisma.story.findFirst.mock.calls[0]![0].where).toEqual({ slug: 'published-article', status: 'published' })
      expect(res.body.newsletterIssue).toEqual({ slug: 'week-42-2026', title: 'Week 42, 2026', publishedAt: '2026-10-17T04:30:00.000Z', storyCount: 2 })
      expect(res.body.podcastEpisode).toMatchObject({
        id: 'podcast-1',
        title: 'W42: Clean air',
        aiLine: podcastEpisodeAiLine(false, 'weekly'),
        publishedAt: '2026-10-17T05:00:00.000Z',
        durationSec: 372,
        aiGenerated: { fields: [...AI_GENERATED_PODCAST_FIELDS] },
      })
      // The public episode's fields only: the chapters file stays the feed's
      expect(res.body.podcastEpisode.chaptersUrl).toBeUndefined()
    })

    it('answers with neither for a story that appeared in neither', async () => {
      mockPrisma.story.findFirst.mockResolvedValue({ id: 'story-1' })
      mockPrisma.newsletter.findFirst.mockResolvedValue(null)
      mockPrisma.podcast.findFirst.mockResolvedValue(null)

      const res = await request(app).get('/api/stories/published-article/appearances')
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ newsletterIssue: null, podcastEpisode: null })
    })

    it('answers with neither, and looks no further, for a slug with no published story', async () => {
      mockPrisma.story.findFirst.mockResolvedValue(null)

      const res = await request(app).get('/api/stories/not-published/appearances')
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ newsletterIssue: null, podcastEpisode: null })
      expect(mockPrisma.newsletter.findFirst).not.toHaveBeenCalled()
      expect(mockPrisma.podcast.findFirst).not.toHaveBeenCalled()
    })
  })

  // What a story's context holds is storyContextView.db.test.ts's; here, what the route answers
  describe('GET /api/stories/:slug/context', () => {
    const fact = {
      id: 'f1',
      ref: 'S2F1',
      origin: 'search',
      reusedFromId: null,
      sourceUrl: 'https://s2.example/a',
      sourceOutlet: 'Two',
      sourceTitle: 'T',
      sourceDate: new Date('2026-11-12T00:00:00Z'),
      sourceKind: 'official-body',
      supportingSentence: 'Sentence.',
      passage: null,
      supportFound: true,
      statement: 'Statement.',
      value: 2_600_000,
      valueHigh: null,
      unit: 'hectares',
      approx: 'exact',
      provisional: false,
      counted: 'area burned',
      place: '',
      asOf: new Date('2015-01-01T00:00:00Z'),
      asOfPrecision: 'year',
      credited: '',
      creditedKind: null,
      validity: 'fixed',
      verdict: 'supported',
      verdictProblem: null,
      status: 'unreviewed',
      model: 'm',
      promptVersion: 'v',
    }
    const box = {
      id: 'b1',
      runId: 'r1',
      position: 0,
      type: 'compared',
      heading: 'Bigger than 2015',
      teaser: 'Past the 2015 record',
      sentences: [{ text: 'The 2015 fires burned 2.6 million hectares.', factIds: ['S2F1'] }],
      visual: null,
      gap: false,
      asOf: new Date('2015-01-01T00:00:00Z'),
      asOfPrecision: 'year',
      place: null,
      placeByEditor: false,
      status: 'unreviewed',
      model: 'gpt-test',
      promptVersion: 'v',
    }

    it("serves the published story's cards with their sources and the AI marker, cached as the story is", async () => {
      mockPrisma.story.findFirst.mockResolvedValue({ id: 'story-1', sourceUrl: 'https://example.com/article', datePublished: new Date('2026-11-14') })
      // The story's text is read only once a box is served
      mockPrisma.story.findUnique.mockResolvedValue({ summary: 'S.', relevanceReasons: null, antifactors: null, research: null })
      mockPrisma.contextBox.findFirst.mockResolvedValue({ runId: 'r1' })
      mockPrisma.contextBox.findMany.mockResolvedValue([box])
      mockPrisma.contextFact.findMany.mockResolvedValue([fact])

      const res = await request(app).get('/api/stories/published-article/context')
      expect(res.status).toBe(200)
      expect(res.headers['cache-control']).toBe('public, max-age=60')
      expect(mockPrisma.story.findFirst.mock.calls[0]![0].where).toEqual({ slug: 'published-article', status: 'published' })
      expect(res.body.boxes).toEqual([
        {
          id: 'b1',
          type: 'compared',
          heading: 'Bigger than 2015',
          teaser: 'Past the 2015 record',
          place: 'section',
          sentences: [{ text: 'The 2015 fires burned 2.6 million hectares.', citations: [{ sourceId: 'C1', sentence: 'Sentence.' }] }],
          visual: null,
          asOf: '2015',
          sourceIds: ['C1'],
        },
      ])
      expect(res.body.sources).toEqual([
        {
          id: 'C1',
          origin: 'source',
          outlet: 'Two',
          host: 's2.example',
          url: 'https://s2.example/a',
          title: 'T',
          date: '2026-11-12',
          country: null,
          kind: 'official-body',
          storyId: null,
          slug: null,
        },
      ])
      expect(res.body.asOf).toBe('2015')
      expect(res.body.aiGenerated).toEqual({
        fields: ['heading', 'teaser', 'sentences', 'visual'],
        model: 'gpt-test',
        digitalSourceType: IPTC_TRAINED_ALGORITHMIC_MEDIA,
      })
    })

    it('serves no cards for a slug with no published story, and looks no further', async () => {
      mockPrisma.story.findFirst.mockResolvedValue(null)
      const res = await request(app).get('/api/stories/not-published/context')
      expect(res.status).toBe(200)
      expect(res.body).toMatchObject({ boxes: [], sources: [], asOf: null, aiGenerated: { fields: [] } })
      expect(mockPrisma.contextBox.findFirst).not.toHaveBeenCalled()
    })
  })

  // What the timeline holds is overviewPublic.db.test.ts's; here, the route's answer while overviews are off
  describe('GET /api/stories/:slug/timeline', () => {
    it('answers 200 with no timeline while overviews are off, cached as the story is', async () => {
      mockPrisma.story.findUnique.mockResolvedValue({ id: 'story-1' })
      const res = await request(app).get('/api/stories/published-article/timeline')
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ timeline: null })
      expect(res.headers['cache-control']).toBe('public, max-age=60')
    })

    it('answers no timeline for an unknown slug', async () => {
      mockPrisma.story.findUnique.mockResolvedValue(null)
      const res = await request(app).get('/api/stories/no-such-story/timeline')
      expect(res.body).toEqual({ timeline: null })
    })
  })

  describe('GET /api/stories/:id', () => {
    // What the detail select reads for a story that was never researched
    const detailRow = { ...publicStory, research: null, preResearch: null }
    // The story's article versions, one raw read (passRecords.ts): none here; stories.db.test.ts serves real ones
    beforeEach(() => mockPrisma.$queryRaw.mockResolvedValue([]))

    it('returns a single published story, with no Updates', async () => {
      mockPrisma.story.findFirst.mockResolvedValue(detailRow)

      const res = await request(app).get('/api/stories/story-1')
      expect(res.status).toBe(200)
      expect(res.body.title).toBe('Published Article')
      expect(res.body.feed).toBeDefined()
      expect(res.body.updates).toEqual([])
    })

    it('marks the AI-generated fields of the story', async () => {
      mockPrisma.story.findFirst.mockResolvedValue(detailRow)

      const res = await request(app).get('/api/stories/story-1')
      expect(res.body.aiGenerated).toEqual(expectedMarker(publicStory))
    })

    it('returns 404 for non-published story', async () => {
      mockPrisma.story.findFirst.mockResolvedValue(null)

      const res = await request(app).get('/api/stories/not-published')
      expect(res.status).toBe(404)
    })

    describe('the researched version', () => {
      const cited = (text: string, ...sourceIds: string[]) => ({ text, citations: sourceIds.map(sourceId => ({ sourceId, sentence: `From ${sourceId}.` })) })
      const ourStory = (id: string, storyId: string) => ({
        id,
        origin: 'earlier',
        outlet: 'Actually Relevant',
        host: null,
        url: null,
        title: `Earlier ${id}`,
        date: '2026-03-01',
        country: null,
        kind: null,
        storyId,
        slug: `old-${storyId}`,
      })
      const research = {
        paragraphs: [{ sentences: [cited('It happened.', 'S0', 'E1', 'E2')] }],
        whyThisMatters: [cited('It matters.', 'E2')],
        caveats: [cited('A caveat.')],
        quoteSourceId: 'E2',
        sources: [
          {
            id: 'S0',
            origin: 'original',
            outlet: 'Test Feed',
            host: 'example.com',
            url: 'https://example.com/article',
            title: 'Original',
            date: '2026-11-10',
            country: 'Kenya',
            kind: 'news-report',
            storyId: null,
            slug: null,
          },
          ourStory('E1', 'still-published'),
          ourStory('E2', 'since-unpublished'),
        ],
      }

      it('serves it with the flag, dropping earlier stories no longer published and giving the rest their current slug', async () => {
        mockPrisma.story.findFirst.mockResolvedValue({ ...publicStory, research, preResearch: { summary: 'single-source' } })
        mockPrisma.story.findMany.mockResolvedValue([{ id: 'still-published', slug: 'current-slug' }])

        const res = await request(app).get('/api/stories/story-1')

        expect(res.status).toBe(200)
        expect(res.body.researched).toBe(true)
        expect(res.body.research.sources.map((s: { id: string }) => s.id)).toEqual(['S0', 'E1'])
        expect(res.body.research.sources[1].slug).toBe('current-slug')
        expect(res.body.research.paragraphs[0].sentences[0].citations.map((c: { sourceId: string }) => c.sourceId)).toEqual(['S0', 'E1'])
        expect(res.body.research.quoteSourceId).toBeNull()
        expect(res.body).not.toHaveProperty('preResearch')
        // One lookup, by id and among published stories only
        expect(mockPrisma.story.findMany).toHaveBeenCalledTimes(1)
        expect(mockPrisma.story.findMany.mock.calls[0]![0].where).toMatchObject({ id: { in: ['still-published', 'since-unpublished'] }, status: 'published' })
      })

      it('names it in the marker only when it is served', async () => {
        mockPrisma.story.findFirst.mockResolvedValue({ ...publicStory, research, preResearch: {} })
        mockPrisma.story.findMany.mockResolvedValue([])
        const researched = await request(app).get('/api/stories/story-1')
        expect(researched.body.aiGenerated.fields).toEqual([...expectedMarker(publicStory).fields, 'research'])

        mockPrisma.story.findFirst.mockResolvedValue({ ...publicStory, research: null, preResearch: null })
        const plain = await request(app).get('/api/stories/story-1')
        expect(plain.body.aiGenerated).toEqual(expectedMarker(publicStory))
        expect(plain.body).toMatchObject({ research: null, researched: false })
      })

      it('serves a stored version that fails its schema as none, still flagged researched', async () => {
        mockPrisma.story.findFirst.mockResolvedValue({ ...publicStory, research: { paragraphs: 'not a list' }, preResearch: { summary: 'single-source' } })

        const res = await request(app).get('/api/stories/story-1')

        expect(res.status).toBe(200)
        expect(res.body).toMatchObject({ research: null, researched: true })
        expect(res.body.aiGenerated.fields).not.toContain('research')
        expect(mockPrisma.story.findMany).not.toHaveBeenCalled()
      })
    })
  })
})
