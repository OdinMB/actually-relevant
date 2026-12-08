import { beforeEach, describe, expect, it, vi } from 'vitest'

// What each read returns against real rows is buildGlossary.db.test.ts's; here, what the caches keep
const mockPrisma = vi.hoisted(() => ({
  glossaryEntry: { findFirst: vi.fn(), findMany: vi.fn() },
  glossaryMatch: { groupBy: vi.fn(), findMany: vi.fn() },
  overviewEntry: { findMany: vi.fn() },
}))
vi.mock('../lib/prisma.js', () => ({ default: mockPrisma }))
vi.mock('./glossarySwitch.js', async importOriginal => ({ ...(await importOriginal<typeof import('./glossarySwitch.js')>()), glossaryOn: async () => true }))
vi.mock('./overviewQueue.js', () => ({ overviewStepOn: async () => true }))

const { servedGlossaryPage, servedStoryGlossary } = await import('./glossaryPublic.js')
const { forgetOverviewLinks } = await import('./overviewCaches.js')
const { clearPublicCaches } = await import('../lib/publicCaches.js')

const ENTRY = {
  id: 'entry-1',
  slug: 'peat',
  headword: 'Peat',
  sentences: [{ text: 'Peat is partly decayed plant matter.', sourceIds: ['S1'] }],
  sources: [{ id: 'S1', url: 'https://example.org/peat', title: 'Peat' }],
  checkedAt: new Date('2026-12-01T00:00:00Z'),
  writerModel: 'writer-model',
  aliases: [],
}
const STORY_IDS = ['story-1', 'story-2', 'story-3']
const ONGOING = { slug: 'peat-fires', title: 'Peat fires', lastEntryAt: new Date('2026-12-01T00:00:00Z') }

/** The entry is shown beside three stories, each a member of a public ongoing story while `linked`. */
function rows(linked: boolean) {
  mockPrisma.glossaryEntry.findFirst.mockResolvedValue(ENTRY)
  mockPrisma.glossaryEntry.findMany.mockResolvedValue([ENTRY])
  mockPrisma.glossaryMatch.groupBy.mockResolvedValue([{ entryId: ENTRY.id, _count: { _all: STORY_IDS.length } }])
  mockPrisma.glossaryMatch.findMany.mockImplementation(async (args: { select: Record<string, unknown> }) =>
    args.select.story
      ? STORY_IDS.map((id, i) => ({ story: { slug: id, title: `Story ${i}`, sourceTitle: 'Source', titleLabel: null, datePublished: new Date() } }))
      : STORY_IDS.map(storyId => ({ entryId: ENTRY.id, storyId })),
  )
  mockPrisma.overviewEntry.findMany.mockResolvedValue(linked ? STORY_IDS.map(storyId => ({ storyId, overview: ONGOING })) : [])
}

describe('the glossary caches and ongoing-story links', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearPublicCaches()
  })

  it('drops the link from a cached entry page and story entries once a write takes the ongoing story away', async () => {
    rows(true)
    const link = { slug: ONGOING.slug, title: ONGOING.title }
    expect((await servedGlossaryPage('peat'))?.timeline).toEqual(link)
    expect((await servedStoryGlossary('story-1')).entries[0]?.timeline).toEqual(link)

    // The overview is hidden: until its write empties the caches, both are served as cached
    rows(false)
    expect((await servedGlossaryPage('peat'))?.timeline).toEqual(link)
    expect((await servedStoryGlossary('story-1')).entries[0]?.timeline).toEqual(link)

    forgetOverviewLinks()
    expect((await servedGlossaryPage('peat'))?.timeline).toBeNull()
    expect((await servedStoryGlossary('story-1')).entries[0]?.timeline).toBeNull()
  })
})
