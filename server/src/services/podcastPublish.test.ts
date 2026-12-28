import { describe, it, expect, vi, beforeEach } from 'vitest'
import { config } from '../config.js'
import { samplePodcast } from '../test/helpers.js'

const mockPrisma = vi.hoisted(() => ({
  $executeRaw: vi.fn(),
  $transaction: vi.fn(),
  podcast: { findUniqueOrThrow: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() },
  oneOffNotePlacement: { updateMany: vi.fn() },
}))
const mockFeed = vi.hoisted(() => ({ invalidateFeedCache: vi.fn() }))

vi.mock('../lib/prisma.js', () => ({ default: mockPrisma }))
vi.mock('./podcastFeed.js', () => mockFeed)
// The real gate (Actually Uplifting closed), which a test can open.
vi.mock('./podcastEdition.js', async importOriginal => {
  const actual = await importOriginal<typeof import('./podcastEdition.js')>()
  return { ...actual, editionClosedReason: vi.fn(actual.editionClosedReason), openEditions: vi.fn(actual.openEditions) }
})

const {
  publishEpisode,
  unpublishEpisode,
  getPublishedEpisodes,
  getPublishedEpisode,
  getFirstPublishedEpisodeWithStory,
  listPublishedEpisodeDates,
  findPublishedEpisodeHead,
  pickAutoPublishCandidate,
  publishBlockedReason,
  publishRefusal,
} = await import('./podcastPublish.js')
const edition = await import('./podcastEdition.js')
const { PodcastRefusedError, wasPublished, standaloneCopyRefusal } = await import('./podcastGuards.js')

const NOW = new Date('2026-10-12T07:00:00Z') // Monday of 2026-W42
const ready = (overrides: Record<string, unknown> = {}) =>
  samplePodcast({ stage: 'ready', audioUrl: 'https://audio.example/e.mp3', audioBytes: 5_000_000, ...overrides })

/** The data of every fenced write but the lease release. */
const writes = () => mockPrisma.podcast.updateMany.mock.calls.map(c => c[0].data).filter(d => !('leaseOwner' in d))

beforeEach(() => {
  vi.clearAllMocks()
  mockPrisma.$executeRaw.mockResolvedValue(1)
  mockPrisma.podcast.updateMany.mockResolvedValue({ count: 1 })
  mockPrisma.oneOffNotePlacement.updateMany.mockResolvedValue({ count: 0 })
  mockPrisma.$transaction.mockImplementation((fn: (tx: typeof mockPrisma) => Promise<unknown>) => fn(mockPrisma))
})

describe('publishEpisode', () => {
  it('uses up the one-off note the episode carries, for good, in the transaction of the publish write', async () => {
    const tx = {
      podcast: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      oneOffNotePlacement: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    }
    mockPrisma.$transaction.mockImplementationOnce((fn: (client: typeof tx) => Promise<unknown>) => fn(tx))
    mockPrisma.podcast.findUniqueOrThrow.mockResolvedValueOnce(ready())
    await publishEpisode('podcast-1', NOW)
    expect(tx.podcast.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'published', publishedAt: NOW, unpublishedAt: null } }))
    expect(tx.oneOffNotePlacement.updateMany).toHaveBeenCalledWith({ where: { podcastId: 'podcast-1', usedAt: null }, data: { usedAt: NOW } })
    expect(mockPrisma.oneOffNotePlacement.updateMany).not.toHaveBeenCalled()
  })

  it('uses up no note when the lease was lost before the publish write', async () => {
    mockPrisma.podcast.findUniqueOrThrow.mockResolvedValueOnce(ready())
    mockPrisma.podcast.updateMany.mockResolvedValueOnce({ count: 0 })
    await expect(publishEpisode('podcast-1', NOW)).rejects.toThrow()
    expect(mockPrisma.oneOffNotePlacement.updateMany).not.toHaveBeenCalled()
    expect(mockFeed.invalidateFeedCache).not.toHaveBeenCalled()
  })

  it('uses up no note when publishing is refused', async () => {
    mockPrisma.podcast.findUniqueOrThrow.mockResolvedValueOnce(ready({ stage: 'voiced' }))
    await expect(publishEpisode('podcast-1', NOW)).rejects.toBeInstanceOf(PodcastRefusedError)
    expect(mockPrisma.oneOffNotePlacement.updateMany).not.toHaveBeenCalled()
  })

  it('refuses an episode that is not ready, and saves nothing', async () => {
    mockPrisma.podcast.findUniqueOrThrow.mockResolvedValueOnce(ready({ stage: 'voiced' }))
    await expect(publishEpisode('podcast-1', NOW)).rejects.toBeInstanceOf(PodcastRefusedError)
    expect(writes()).toHaveLength(0)
    expect(mockFeed.invalidateFeedCache).not.toHaveBeenCalled()
  })

  it('publishes a ready standalone episode now that its wording is confirmed', async () => {
    mockPrisma.podcast.findUniqueOrThrow.mockResolvedValueOnce(ready({ kind: 'standalone', weekKey: null }))
    await publishEpisode('podcast-1', NOW)
    expect(writes()).toEqual([{ status: 'published', publishedAt: NOW, unpublishedAt: null }])
    expect(mockFeed.invalidateFeedCache).toHaveBeenCalledOnce()
  })

  it('refuses a dry-run episode', async () => {
    mockPrisma.podcast.findUniqueOrThrow.mockResolvedValueOnce(ready({ dryRun: true }))
    await expect(publishEpisode('podcast-1', NOW)).rejects.toThrow(/dry-run/)
    expect(writes()).toHaveLength(0)
  })

  it('publishes an episode edited by a person', async () => {
    mockPrisma.podcast.findUniqueOrThrow.mockResolvedValueOnce(ready({ humanEdited: true }))
    await publishEpisode('podcast-1', NOW)
    expect(writes()).toEqual([{ status: 'published', publishedAt: NOW, unpublishedAt: null }])
    expect(mockFeed.invalidateFeedCache).toHaveBeenCalledOnce()
  })

  it('refuses an episode in progress (the lease is held elsewhere)', async () => {
    mockPrisma.$executeRaw.mockResolvedValueOnce(0)
    await expect(publishEpisode('podcast-1', NOW)).rejects.toBeInstanceOf(PodcastRefusedError)
  })

  it('publishes a ready episode, sets the first publication date, clears a takedown and rebuilds the feed', async () => {
    mockPrisma.podcast.findUniqueOrThrow.mockResolvedValueOnce(ready({ unpublishedAt: new Date('2026-10-01') }))
    await publishEpisode('podcast-1', NOW)
    expect(writes()).toEqual([{ status: 'published', publishedAt: NOW, unpublishedAt: null }])
    expect(mockFeed.invalidateFeedCache).toHaveBeenCalledOnce()
  })

  it('keeps the first publication date when republishing', async () => {
    const first = new Date('2026-10-05T08:00:00Z')
    mockPrisma.podcast.findUniqueOrThrow.mockResolvedValueOnce(ready({ publishedAt: first, unpublishedAt: new Date('2026-10-06') }))
    await publishEpisode('podcast-1', NOW)
    expect(writes()[0].publishedAt).toBe(first)
  })
})

describe('publishBlockedReason', () => {
  it('is null for a ready, voiced draft at rest, so the admin offers Publish', () => {
    expect(publishBlockedReason(ready(), false)).toBeNull()
  })

  it('is null for an episode generated before the review modes and the publish columns existed', () => {
    // A Phase 2 row after the later migrations: automated mode, never edited, a draft never published.
    const phase2 = ready({
      mode: 'automated',
      humanEdited: false,
      status: 'draft',
      publishedAt: null,
      unpublishedAt: null,
      readyAt: new Date('2026-10-06T10:00:00Z'),
    })
    expect(publishBlockedReason(phase2, false)).toBeNull()
  })

  it('names the run while a process holds the episode', () => {
    expect(publishBlockedReason(ready(), true)).toMatch(/run is working/)
  })

  it('gives the same refusal the publish action would', () => {
    expect(publishBlockedReason(ready({ stage: 'voiced' }), false)).toMatch(/still at the Audio step/)
    expect(publishBlockedReason(ready({ dryRun: true }), false)).toMatch(/dry-run/)
    expect(publishBlockedReason(ready({ audioUrl: null }), false)).toMatch(/no uploaded audio/)
  })

  it('names the step a person sees on the episode page, never the internal stage', () => {
    expect(publishBlockedReason(ready({ stage: 'created' }), false)).toMatch(/still at the Stories step/)
    expect(publishBlockedReason(ready({ stage: 'selected' }), false)).toMatch(/still at the Script step/)
    expect(publishBlockedReason(ready({ stage: 'scripted' }), false)).toMatch(/still at the Audio step/)
    expect(publishBlockedReason(ready({ stage: 'legacy' }), false)).toMatch(/legacy/)
    for (const stage of ['created', 'selected', 'scripted', 'voiced'] as const) {
      expect(publishBlockedReason(ready({ stage }), false)).not.toMatch(new RegExp(`\\b${stage}\\b`))
    }
  })

  it('offers Publish for a ready standalone episode now that its wording is confirmed', () => {
    expect(publishBlockedReason(ready({ kind: 'standalone', weekKey: null }), false)).toBeNull()
  })

  it('would refuse a standalone episode, and never a weekly one, if its wording were unconfirmed', () => {
    expect(standaloneCopyRefusal('standalone', false)).toMatch(/standalone episode .* owner's confirmation/)
    expect(standaloneCopyRefusal('standalone', true)).toBeNull()
    expect(standaloneCopyRefusal('weekly', false)).toBeNull()
  })

  it('is null for a listed episode, which can always be unpublished', () => {
    expect(publishBlockedReason(ready({ status: 'published', dryRun: true }), true)).toBeNull()
  })
})

describe('unpublishEpisode', () => {
  it('takes a published episode down without a lease or a stage check, and rebuilds the feed', async () => {
    expect(await unpublishEpisode('podcast-1', NOW)).toBe(true)
    expect(mockPrisma.podcast.updateMany).toHaveBeenCalledWith({
      where: { id: 'podcast-1', status: 'published' },
      data: { status: 'draft', unpublishedAt: NOW },
    })
    expect(mockPrisma.$executeRaw).not.toHaveBeenCalled()
    expect(mockFeed.invalidateFeedCache).toHaveBeenCalledOnce()
  })

  it('is a no-op for an episode that is not published, and false for an unknown one', async () => {
    mockPrisma.podcast.updateMany.mockResolvedValue({ count: 0 })
    mockPrisma.podcast.findUnique.mockResolvedValueOnce({ id: 'podcast-1' })
    expect(await unpublishEpisode('podcast-1', NOW)).toBe(true)
    mockPrisma.podcast.findUnique.mockResolvedValueOnce(null)
    expect(await unpublishEpisode('unknown', NOW)).toBe(false)
  })

  it('leaves the episode "ever published", so it can no longer be regenerated or deleted', () => {
    expect(wasPublished({ stage: 'ready', status: 'draft', publishedAt: new Date('2026-10-05') })).toBe(true)
    expect(wasPublished({ stage: 'ready', status: 'draft', publishedAt: null })).toBe(false)
    expect(wasPublished({ stage: 'legacy', status: 'published', publishedAt: null })).toBe(false)
  })
})

describe("what 'published' means for the public: open shows only", () => {
  /** Every public read of published episodes, with the where clause it sends. */
  const publicReads: [string, () => Promise<unknown>, () => { where: unknown }][] = [
    ['the feed and /podcast list', () => getPublishedEpisodes('full'), () => mockPrisma.podcast.findMany.mock.calls.at(-1)![0]],
    ['a transcript page', () => getPublishedEpisode('podcast-1'), () => mockPrisma.podcast.findFirst.mock.calls.at(-1)![0]],
    ["a story's appearances card", () => getFirstPublishedEpisodeWithStory('story-1'), () => mockPrisma.podcast.findFirst.mock.calls.at(-1)![0]],
    ["a transcript page's link preview", () => findPublishedEpisodeHead('podcast-1'), () => mockPrisma.podcast.findFirst.mock.calls.at(-1)![0]],
    ['the sitemap', () => listPublishedEpisodeDates(), () => mockPrisma.podcast.findMany.mock.calls.at(-1)![0]],
  ]

  beforeEach(() => {
    mockPrisma.podcast.findMany.mockResolvedValue([])
    mockPrisma.podcast.findFirst.mockResolvedValue(null)
  })

  it.each(publicReads)('%s leaves out Actually Uplifting episodes while the show is closed', async (_label, read, query) => {
    await read()
    expect(query().where).toMatchObject({ edition: { in: ['full'] } })
  })

  it.each(publicReads)('%s includes them once it is open', async (_label, read, query) => {
    vi.mocked(edition.openEditions).mockReturnValueOnce(['full', 'uplifting'])
    await read()
    expect(query().where).toMatchObject({ edition: { in: ['full', 'uplifting'] } })
  })
})

describe('getPublishedEpisodes', () => {
  it("lists only one show's published, ready, live episodes with audio, newest first", async () => {
    mockPrisma.podcast.findMany.mockResolvedValueOnce([])
    await getPublishedEpisodes('full')
    const query = mockPrisma.podcast.findMany.mock.calls[0][0]
    expect(query.where).toMatchObject({ status: 'published', stage: 'ready', dryRun: false, publishedAt: { not: null }, audioUrl: { not: null } })
    expect(query.where.AND).toContainEqual({ edition: 'full' })
    expect(query.orderBy).toEqual({ publishedAt: 'desc' })
  })

  it('maps rows to the public shape with the frozen story snapshot', async () => {
    const publishedAt = new Date('2026-10-12T08:00:00Z')
    const stories = [{ ref: 1, id: 's1', title: 'T', publisher: 'P', sourceUrl: 'https://x.example/1', slug: 't', issue: 'I' }]
    mockPrisma.podcast.findMany.mockResolvedValueOnce([
      {
        id: 'podcast-1',
        title: 'W42: T',
        kind: 'weekly',
        edition: 'full',
        episodeSummary: 'S.',
        episodeStories: stories,
        humanEdited: true,
        audioUrl: 'https://audio.example/e.mp3',
        audioBytes: 123,
        durationSec: 360,
        transcriptUrl: null,
        chaptersUrl: 'https://audio.example/e.chapters.json',
        publishedAt,
        notePlacement: null,
      },
    ])
    expect(await getPublishedEpisodes('full')).toEqual([
      {
        id: 'podcast-1',
        title: 'W42: T',
        kind: 'weekly',
        edition: 'full',
        summary: 'S.',
        stories,
        humanEdited: true,
        audioUrl: 'https://audio.example/e.mp3',
        audioBytes: 123,
        durationSec: 360,
        transcriptUrl: null,
        chaptersUrl: 'https://audio.example/e.chapters.json',
        publishedAt,
        note: null,
      },
    ])
    expect(mockPrisma.podcast.findMany.mock.calls.at(-1)![0].select).toMatchObject({ chaptersUrl: true })
  })

  it("gives an episode's one-off note as readers get it", async () => {
    mockPrisma.podcast.findMany.mockResolvedValueOnce([
      {
        ...ready({ publishedAt: NOW, episodeStories: [], episodeSummary: 'S.' }),
        notePlacement: { note: { body: 'One.\n\nTwo https://example.org', signedBy: 'The editor' } },
      },
    ])
    const [episode] = await getPublishedEpisodes('full')
    expect(episode!.note).toEqual({
      signedBy: 'The editor',
      paragraphs: [[{ text: 'One.' }], [{ text: 'Two ' }, { text: 'https://example.org', href: 'https://example.org' }]],
    })
  })
})

describe('getPublishedEpisode', () => {
  it('finds the episode only among the published, ready, live episodes with audio', async () => {
    mockPrisma.podcast.findFirst.mockResolvedValueOnce(null)
    expect(await getPublishedEpisode('podcast-1')).toBeNull()
    const query = mockPrisma.podcast.findFirst.mock.calls[0][0]
    expect(query.where).toMatchObject({
      id: 'podcast-1',
      status: 'published',
      stage: 'ready',
      dryRun: false,
      publishedAt: { not: null },
      audioUrl: { not: null },
    })
  })

  it('returns the published episode with its stored dialogue', async () => {
    const publishedAt = new Date('2026-10-12T08:00:00Z')
    const dialogue = { episodeTitle: 'T', episodeSummary: 'S.', segments: [] }
    mockPrisma.podcast.findFirst.mockResolvedValueOnce({
      id: 'podcast-1',
      title: 'W42: T',
      kind: 'weekly',
      episodeSummary: 'S.',
      episodeStories: [],
      humanEdited: false,
      audioUrl: 'https://audio.example/e.mp3',
      audioBytes: 123,
      durationSec: 360,
      transcriptUrl: null,
      publishedAt,
      dialogue,
    })
    expect(await getPublishedEpisode('podcast-1')).toMatchObject({ id: 'podcast-1', summary: 'S.', publishedAt, dialogue })
  })
})

describe('getFirstPublishedEpisodeWithStory', () => {
  it('looks for the story among the published, ready, live episodes with audio, earliest first', async () => {
    mockPrisma.podcast.findFirst.mockResolvedValueOnce(null)
    expect(await getFirstPublishedEpisodeWithStory('story-1')).toBeNull()
    const query = mockPrisma.podcast.findFirst.mock.calls[0][0]
    expect(query.where).toMatchObject({
      storyIds: { has: 'story-1' },
      status: 'published',
      stage: 'ready',
      dryRun: false,
      publishedAt: { not: null },
      audioUrl: { not: null },
      audioBytes: { not: null },
    })
    expect(query.orderBy).toEqual({ publishedAt: 'asc' })
  })

  it('returns the episode as the feed and the public JSON read it', async () => {
    const publishedAt = new Date('2026-10-17T05:00:00Z')
    const stories = [{ ref: 1, id: 'story-1', title: 'T', publisher: 'P', sourceUrl: 'https://x.example/1', slug: 't', issue: 'I' }]
    mockPrisma.podcast.findFirst.mockResolvedValueOnce({
      id: 'podcast-1',
      title: 'W42: T',
      kind: 'weekly',
      episodeSummary: 'S.',
      episodeStories: stories,
      humanEdited: false,
      audioUrl: 'https://audio.example/e.mp3',
      audioBytes: 123,
      durationSec: 360,
      transcriptUrl: null,
      chaptersUrl: null,
      publishedAt,
    })
    expect(await getFirstPublishedEpisodeWithStory('story-1')).toMatchObject({ id: 'podcast-1', title: 'W42: T', stories, publishedAt })
  })
})

describe('pickAutoPublishCandidate', () => {
  it('asks for the newest never-published, never-unpublished, live ready episode of this or last ISO week, ready since the evening before', async () => {
    const saturdayMorning = new Date('2026-10-17T05:00:00Z') // 07:00 in Berlin, 2026-W42
    mockPrisma.podcast.findFirst.mockResolvedValueOnce(null)
    expect(await pickAutoPublishCandidate(saturdayMorning, 'full')).toBeNull()
    const query = mockPrisma.podcast.findFirst.mock.calls[0][0]
    expect(query.where).toMatchObject({
      edition: 'full',
      kind: 'weekly',
      stage: 'ready',
      dryRun: false,
      status: { not: 'published' },
      publishedAt: null,
      unpublishedAt: null,
      readyAt: { lte: new Date('2026-10-16T21:00:00Z') }, // 8 hours earlier: Friday 23:00 in Berlin
      weekKey: { in: ['2026-W42', '2026-W41'] },
    })
    expect(query.orderBy).toEqual({ readyAt: 'desc' })
  })

  it("takes only the Actually Uplifting show's episode for its job", async () => {
    mockPrisma.podcast.findFirst.mockResolvedValueOnce(null)
    await pickAutoPublishCandidate(new Date('2026-10-17T05:00:00Z'), 'uplifting')
    expect(mockPrisma.podcast.findFirst.mock.calls[0][0].where).toMatchObject({ edition: 'uplifting', kind: 'weekly' })
  })
})

describe('publishRefusal for a closed show', () => {
  it('refuses a ready Actually Uplifting episode while the show is closed, and lists it once open', () => {
    const episode = ready({ edition: 'uplifting', weekKey: '2026-W42' })
    expect(publishRefusal(episode)).toContain(`${config.site.upliftingEditionName} is switched off`)
    vi.mocked(edition.editionClosedReason).mockReturnValueOnce(null)
    expect(publishRefusal(episode)).toBeNull()
    expect(publishRefusal(ready())).toBeNull()
  })

  it('publishes nothing of a closed show', async () => {
    mockPrisma.podcast.findUniqueOrThrow.mockResolvedValueOnce(ready({ edition: 'uplifting', weekKey: '2026-W42' }))
    await expect(publishEpisode('podcast-1', NOW)).rejects.toBeInstanceOf(PodcastRefusedError)
    expect(writes()).toHaveLength(0)
  })
})
