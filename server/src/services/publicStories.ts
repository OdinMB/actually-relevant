/**
 * Public reads of published stories: the paginated listing (search delegates to storySearch.ts),
 * the story page by slug, cluster redirects and "also covered by" sources, and the homepage buckets.
 * Every story served carries its `overview` field (`withOverview`, `.context/overviews.md`).
 */
import prisma from '../lib/prisma.js'
import { Prisma, EmotionTag } from '@prisma/client'
import { paginate } from '../lib/paginate.js'
import { storyInIssueWhere } from '../lib/issueFilter.js'
import { createLogger } from '../lib/logger.js'
import { overviewOfStories, withPublicFields, type StoryOverviewField } from './overviewPublic.js'
import { withSources, type StorySources } from './storySources.js'
import { coveredByEntry } from './glossaryKeys.js'
import { servedStoryGlossaryNames } from './glossaryPublic.js'
import { publicVersions } from './passRecords.js'
import { publicUpdates, updatesEarlierStoryIds, updatesForReaders, type PublicUpdate } from './publicUpdates.js'
import { earlierStoryIds, forReaders, researchedStorySchema, withoutTerms, type ResearchedStory } from './researchedStory.js'
import { PUBLIC_STORY_SELECT } from './storySelect.js'
import { hybridSearch } from './storySearch.js'

const log = createLogger('public-stories')

export async function getPublishedStories(options: {
  page?: number
  pageSize?: number
  issueSlug?: string
  search?: string
  emotionTags?: string[]
  /** Inclusive lower bound on datePublished. Not applied to search. */
  publishedSince?: Date
  /** Exclusive upper bound on datePublished. Not applied to search. */
  publishedBefore?: Date
  /** Minimum relevance rating (1-10). Not applied to search. */
  minRelevance?: number
}) {
  const page = options.page || 1
  const pageSize = options.pageSize || 25

  // Use hybrid search when search query is provided (the sync filters above do not apply)
  if (options.search) {
    return hybridSearch({
      query: options.search,
      issueSlug: options.issueSlug,
      page,
      pageSize,
    })
  }

  // Non-search: standard paginated query
  const conditions: Prisma.StoryWhereInput[] = []
  if (options.issueSlug) {
    conditions.push(storyInIssueWhere(options.issueSlug))
  }
  if (options.emotionTags?.length) {
    conditions.push({ emotionTag: { in: options.emotionTags as EmotionTag[] } })
  }
  if (options.publishedSince || options.publishedBefore) {
    conditions.push({
      datePublished: {
        ...(options.publishedSince && { gte: options.publishedSince }),
        ...(options.publishedBefore && { lt: options.publishedBefore }),
      },
    })
  }
  if (options.minRelevance !== undefined) {
    conditions.push({ relevance: { gte: options.minRelevance } })
  }

  // The id makes the order total, so paging never skips or repeats a story whose timestamps equal another's
  const orderBy: Prisma.StoryOrderByWithRelationInput[] = [{ datePublished: 'desc' }, { dateCrawled: 'desc' }, { id: 'desc' }]

  const where: Prisma.StoryWhereInput = {
    status: 'published',
    ...(conditions.length > 0 && { AND: conditions }),
  }

  return paginate({
    findMany: async () =>
      withPublicFields(
        await prisma.story.findMany({
          where,
          select: PUBLIC_STORY_SELECT,
          orderBy,
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
      ),
    count: () => prisma.story.count({ where }),
    page,
    pageSize,
  })
}

/**
 * The story page's story: the public fields, plus `researched` (the text fields carry a researched
 * version: its single-source snapshot is set), `research`, the cited version as readers get it now
 * (`.context/story-research.md`, "Reader format"), and `updates`, the Updates its research passes
 * recorded with the earlier text, newest first (`.context/research-passes.md`, "The public updates
 * field"). A stored version that fails its schema is served as null with a warning; the flag still
 * holds, so the page keeps the researched label. Both leave out earlier stories no longer published.
 */
export async function getPublishedStoryBySlug(slug: string) {
  const row = await prisma.story.findFirst({
    where: { slug, status: 'published' },
    select: { ...PUBLIC_STORY_SELECT, research: true, preResearch: true },
  })
  if (!row) return null
  const { research, preResearch, ...rest } = row
  const [story] = await withPublicFields([rest])
  const served = await researchForReaders(rest.id, research)
  return { ...story!, ...served, research: served.research && (await besideGlossary(served.research, slug)), researched: preResearch !== null }
}

/**
 * The Background without a term item that a glossary entry shown beside the story explains
 * (`coveredByEntry`): the entry shows instead. The entries are read only when such an item exists.
 */
async function besideGlossary(research: ResearchedStory, slug: string): Promise<ResearchedStory> {
  if (!research.background?.some(b => b.kind === 'term')) return research
  const names = await servedStoryGlossaryNames(slug)
  if (names.length === 0) return research
  return withoutTerms(research, subject => names.some(n => coveredByEntry(subject, n)))
}

/** The stored version, checked against its schema, and the Updates, both without earlier stories no longer published. */
async function researchForReaders(storyId: string, stored: Prisma.JsonValue | null): Promise<{ research: ResearchedStory | null; updates: PublicUpdate[] }> {
  const parsed = stored === null ? null : researchedStorySchema.safeParse(stored)
  if (parsed && !parsed.success) {
    log.warn({ storyId, issues: parsed.error.issues.length }, 'stored researched version does not match its schema; served without it')
  }
  const research = parsed?.success ? parsed.data : null
  const updates = publicUpdates(await publicVersions(prisma, storyId))
  const earlierIds = [...new Set([...(research ? earlierStoryIds(research) : []), ...updatesEarlierStoryIds(updates)])]
  const published =
    earlierIds.length === 0
      ? []
      : await prisma.story.findMany({ where: { id: { in: earlierIds }, status: 'published', slug: { not: null } }, select: { id: true, slug: true } })
  const slugs = new Map(published.map(s => [s.id, s.slug!]))
  return { research: research && forReaders(research, slugs), updates: updatesForReaders(updates, slugs) }
}

/**
 * If a story with this slug is a non-primary cluster member (e.g. rejected after clustering),
 * return the primary story's slug for redirect purposes.
 */
export async function getClusterRedirectSlug(slug: string): Promise<string | null> {
  const story = await prisma.story.findFirst({
    where: { slug, clusterId: { not: null } },
    select: {
      id: true,
      cluster: {
        select: {
          primaryStoryId: true,
          primaryStory: { select: { slug: true, status: true } },
        },
      },
    },
  })

  if (!story?.cluster?.primaryStory) return null
  // Only redirect if this story is NOT the primary and the primary is published
  if (story.id === story.cluster.primaryStoryId) return null
  if (story.cluster.primaryStory.status !== 'published') return null
  if (!story.cluster.primaryStory.slug) return null

  return story.cluster.primaryStory.slug
}

export async function getClusterMembers(slug: string): Promise<{
  sources: { feedTitle: string; sourceUrl: string }[]
} | null> {
  const story = await prisma.story.findFirst({
    where: { slug, status: 'published' },
    select: { id: true, clusterId: true },
  })

  if (!story?.clusterId) return null

  const clusterStories = await prisma.story.findMany({
    where: {
      clusterId: story.clusterId,
      id: { not: story.id },
      title: { not: null },
      summary: { not: null },
      status: { in: ['analyzed', 'selected', 'published', 'rejected'] },
    },
    select: {
      sourceUrl: true,
      feed: { select: { displayTitle: true, title: true } },
    },
    orderBy: { dateCrawled: 'asc' },
  })

  if (clusterStories.length === 0) return null

  return {
    sources: clusterStories.map(s => ({
      feedTitle: s.feed.displayTitle || s.feed.title,
      sourceUrl: s.sourceUrl,
    })),
  }
}

const NEGATIVE_EMOTIONS: EmotionTag[] = [EmotionTag.frustrating, EmotionTag.scary]

type PublicStoryRow = Prisma.StoryGetPayload<{ select: typeof PUBLIC_STORY_SELECT }>
type HomepageStory = Omit<PublicStoryRow, 'sourceSummary'> & { sources: StorySources | null; overview: StoryOverviewField | null }

/**
 * Get all data needed for the homepage.
 * Returns stories grouped by issue slug in three emotion buckets:
 * uplifting, calm, and negative (frustrating + scary).
 * Hero is picked client-side from these buckets — no separate queries needed.
 */
export async function getHomepageData(issueSlugs: string[], storiesPerIssue = 7) {
  const orderBy: Prisma.StoryOrderByWithRelationInput[] = [{ datePublished: 'desc' }, { dateCrawled: 'desc' }]

  // Fetch three emotion buckets per issue for client-side mixing.
  // Three buckets allow the client to show uplifting-only at 100% positivity
  // while combining uplifting+calm as "positive" for all other settings.
  const storiesPromises = issueSlugs.map(async slug => {
    const baseWhere: Prisma.StoryWhereInput = { status: 'published', ...storyInIssueWhere(slug) }

    const [uplifting, calm, negative] = await Promise.all([
      prisma.story.findMany({
        where: { ...baseWhere, emotionTag: EmotionTag.uplifting },
        select: PUBLIC_STORY_SELECT,
        orderBy,
        take: storiesPerIssue,
      }),
      prisma.story.findMany({
        where: { ...baseWhere, emotionTag: EmotionTag.calm },
        select: PUBLIC_STORY_SELECT,
        orderBy,
        take: storiesPerIssue,
      }),
      prisma.story.findMany({
        where: { ...baseWhere, emotionTag: { in: NEGATIVE_EMOTIONS } },
        select: PUBLIC_STORY_SELECT,
        orderBy,
        take: storiesPerIssue,
      }),
    ])

    return { slug, uplifting, calm, negative }
  })

  const issueResults = await Promise.all(storiesPromises)
  // One read for the `overview` field of every story on the page
  const links = await overviewOfStories(issueResults.flatMap(r => [...r.uplifting, ...r.calm, ...r.negative].map(s => s.id)))
  const linked = (stories: PublicStoryRow[]): HomepageStory[] => withSources(stories).map(s => ({ ...s, overview: links.get(s.id) ?? null }))

  const storiesByIssue: Record<string, { uplifting: HomepageStory[]; calm: HomepageStory[]; negative: HomepageStory[] }> = {}
  for (const { slug, uplifting, calm, negative } of issueResults) {
    storiesByIssue[slug] = { uplifting: linked(uplifting), calm: linked(calm), negative: linked(negative) }
  }

  return { storiesByIssue }
}
