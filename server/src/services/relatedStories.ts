/**
 * Related stories on the public story page: the cosine-nearest published stories, re-ranked by a
 * small-tier model and cached per slug (`.context/embeddings.md`). The model call on the public
 * request path is deliberate (ADR-0043).
 */
import { Prisma } from '@prisma/client'
import prisma from '../lib/prisma.js'
import { queryNearest } from '../lib/vectors.js'
import { HumanMessage } from '@langchain/core/messages'
import { createLogger } from '../lib/logger.js'
import { config } from '../config.js'
import { getLLMByTier, rateLimitDelay } from './llm.js'
import { buildRelatedStoriesPrompt } from '../prompts/related-stories.js'
import { relatedStoriesResultSchema } from '../schemas/llm.js'
import { TTLCache, cached } from '../lib/cache.js'
import { registerPublicCache } from '../lib/publicCaches.js'
import { PUBLIC_STORY_SELECT } from './storySelect.js'
import { withPublicFields } from './overviewPublic.js'
import { relatedCandidate, relatedNeedsRanking, relatedSource, type RelatedRow } from './promptInputs.js'

const log = createLogger('story')

/**
 * A source story's LLM-ranked related story ids (`displayCount` of them, best first), and the rest of
 * the cosine candidates in cosine order (`backups`), which fill a slot a ranked story leaves.
 */
interface RelatedEntry {
  sourceId: string
  ids: string[]
  backups: string[]
}

// Per source slug. Every read re-checks that the source and each related story are still published,
// so the cache never serves an unpublished story; unpublishing also drops the story's own entry.
const MAX_RELATED_CACHE_SIZE = 500
const relatedCache = new TTLCache<RelatedEntry | null>(config.relatedStories.cacheHours * 60 * 60 * 1000, { maxEntries: MAX_RELATED_CACHE_SIZE })
// Clearing it re-ranks each story's related list (one small-tier call) on its next view
registerPublicCache('related-stories', relatedCache)

/** Drop the cached related lists of these stories, which left `published` or were deleted. */
export function forgetRelatedStories(storyIds: string[]): void {
  if (storyIds.length === 0) return
  const gone = new Set(storyIds)
  relatedCache.invalidateWhere(entry => entry !== null && gone.has(entry.sourceId))
}

/**
 * Related stories for a published story: the cosine-nearest published stories, re-ranked by a
 * small-tier model and cached per slug (`.context/embeddings.md`). Concurrent misses for a slug share
 * one computation (one LLM call). Of the cached ids only the published ones are returned, and none in
 * the source's own ongoing story (its timeline already lists them); a slot either leaves goes to the
 * next backup, in cosine order, that passes the same rules. Membership is read fresh on every request.
 */
export async function getRelatedStories(slug: string, limit: number = config.relatedStories.displayCount) {
  const entry = await cached(
    relatedCache,
    slug,
    () => rankRelatedStories(slug),
    e => e !== null && e.ids.length > 0,
  )
  if (!entry || entry.ids.length === 0) return []

  // One query checks the source is still published and fetches the published related stories and backups
  const rows = await prisma.story.findMany({
    where: { id: { in: [entry.sourceId, ...entry.ids, ...entry.backups] }, status: 'published' },
    select: PUBLIC_STORY_SELECT,
  })
  const storyMap = new Map(rows.map(s => [s.id, s]))
  const sourceRow = storyMap.get(entry.sourceId)
  if (!sourceRow) {
    relatedCache.invalidate(slug)
    return []
  }
  // The ids are cached, the stories and their `overview` field read fresh
  const [source, ...candidates] = await withPublicFields([sourceRow, ...[...entry.ids, ...entry.backups].flatMap(id => storyMap.get(id) ?? [])])
  const own = source?.overview?.slug
  return candidates.filter(s => !own || s.overview?.slug !== own).slice(0, Math.min(limit, entry.ids.length))
}

/** Steps 2-5 of getRelatedStories: null when no published story with an embedding has this slug. */
async function rankRelatedStories(slug: string): Promise<RelatedEntry | null> {
  const displayCount = config.relatedStories.displayCount

  // 2. Find the source story and verify it has an embedding
  const rows = await prisma.$queryRaw<RelatedRow[]>`
    SELECT s.id, s.title, s.title_label FROM stories s
    WHERE s.slug = ${slug} AND s.status = 'published'
      AND EXISTS (SELECT 1 FROM story_embeddings e WHERE e.story_id = s.id)
    LIMIT 1
  `
  const [source] = rows
  if (!source) return null
  const candidateCount = displayCount * config.relatedStories.candidateMultiplier

  // 3. Get a larger candidate pool via cosine distance
  const candidates = await queryNearest<RelatedRow>(Prisma.sql`
    SELECT s.id, s.title, s.title_label
    FROM story_embeddings e
    JOIN stories s ON s.id = e.story_id
    WHERE e.story_id != ${source.id}
      AND s.status = 'published'
    ORDER BY e.embedding <=> (SELECT embedding FROM story_embeddings WHERE story_id = ${source.id})
    LIMIT ${candidateCount}
  `)
  if (candidates.length === 0) return { sourceId: source.id, ids: [], backups: [] }

  // 4. If we have fewer candidates than needed, skip LLM and return all
  let selectedIds: string[]
  if (!relatedNeedsRanking(candidates.length)) {
    selectedIds = candidates.map(c => c.id)
  } else {
    // 5. LLM re-ranking
    try {
      const prompt = buildRelatedStoriesPrompt(relatedSource(source), candidates.map(relatedCandidate), displayCount)

      await rateLimitDelay()
      const llm = getLLMByTier(config.relatedStories.modelTier)
      const structuredLlm = llm.withStructuredOutput(relatedStoriesResultSchema)
      const response = await structuredLlm.invoke([new HumanMessage(prompt)])

      // Validate returned IDs against candidate pool
      const candidateIdSet = new Set(candidates.map(c => c.id))
      const validIds = response.selectedIds.filter(id => candidateIdSet.has(id))

      if (validIds.length > 0) {
        selectedIds = validIds.slice(0, displayCount)
        log.info({ slug, candidateCount: candidates.length, selectedCount: selectedIds.length }, 'LLM re-ranked related stories')
      } else {
        // LLM returned no valid IDs — fall back to cosine order
        log.warn({ slug }, 'LLM returned no valid IDs for related stories, falling back to cosine')
        selectedIds = candidates.slice(0, displayCount).map(c => c.id)
      }
    } catch (err) {
      // LLM failed — fall back to cosine order
      log.warn({ err, slug }, 'LLM re-ranking failed for related stories, falling back to cosine')
      selectedIds = candidates.slice(0, displayCount).map(c => c.id)
    }
  }

  const selected = new Set(selectedIds)
  return { sourceId: source.id, ids: selectedIds, backups: candidates.map(c => c.id).filter(id => !selected.has(id)) }
}
