/**
 * What readers get of the glossary (`.context/glossary.md`, "Public"), SELECT only. An entry is shown
 * while the glossary is switched on (`glossaryOn`: its job enabled), it is `active`, and it is shown
 * beside at least one published story: a match the strict call judged "helps" that no editor removed
 * (`SHOWN_MATCH`). While it is off every read answers as if no entry existed. Here: the entries beside
 * one story (`servedStoryGlossary`), the `/glossary` index (`servedGlossaryList`), an entry's page
 * (`servedGlossaryPage`), and the lists the sitemap and link previews read. Each entry links the
 * public ongoing story whose timeline holds the most of its stories, when one holds enough.
 */
import type { Prisma } from '@prisma/client'
import { config } from '../config.js'
import { glossaryAiMarker, type AiGeneratedGlossaryMarker } from '../lib/aiProvenance.js'
import { cached, TTLCache } from '../lib/cache.js'
import prisma from '../lib/prisma.js'
import { registerPublicCache } from '../lib/publicCaches.js'
import { SITE_LANGUAGE } from '../lib/siteLanguage.js'
import type { StoredSource } from './glossaryEntry.js'
import { timelineFor } from './glossaryKeys.js'
import { glossaryOn } from './glossarySwitch.js'
import { PUBLIC_OVERVIEW, SHOWN_ENTRY } from './overviewPublicRule.js'
import { overviewStepOn } from './overviewQueue.js'

/** A match readers see: judged "helps", not removed, of a published story with a page. */
export const SHOWN_MATCH = {
  verdict: 'helps',
  removedAt: null,
  story: { status: 'published', slug: { not: null }, datePublished: { not: null } },
} satisfies Prisma.GlossaryMatchWhereInput

/** An entry readers see once the glossary is on: active, with its slug, beside at least one story. */
export const SHOWN_ENTRY_WHERE = {
  status: 'active',
  slug: { not: null },
  matches: { some: SHOWN_MATCH },
} satisfies Prisma.GlossaryEntryWhereInput

export interface PublicGlossaryEntry {
  slug: string
  headword: string
  sentences: { text: string; sourceIds: string[] }[]
  sources: StoredSource[]
  checkedAt: Date
  stories: number
  timeline: { slug: string; title: string } | null
}

export interface PublicGlossaryPage extends PublicGlossaryEntry {
  storyList: { slug: string; title: string; titleLabel: string | null; datePublished: Date }[]
  aiGenerated: AiGeneratedGlossaryMarker
}

export interface PublicGlossaryList {
  on: boolean
  entries: { slug: string; headword: string; stories: number }[]
}

const ENTRY_SELECT = { id: true, slug: true, headword: true, sentences: true, sources: true, checkedAt: true, writerModel: true } as const
type EntryRow = Prisma.GlossaryEntryGetPayload<{ select: typeof ENTRY_SELECT }>

const sentencesOf = (value: Prisma.JsonValue): { text: string; sourceIds: string[] }[] =>
  Array.isArray(value)
    ? value.flatMap(v => {
        const s = v as { text?: unknown; sourceIds?: unknown }
        return typeof s.text === 'string'
          ? [{ text: s.text, sourceIds: Array.isArray(s.sourceIds) ? s.sourceIds.filter((id): id is string => typeof id === 'string') : [] }]
          : []
      })
    : []

const sourcesOf = (value: Prisma.JsonValue): StoredSource[] =>
  Array.isArray(value) ? (value as unknown as StoredSource[]).filter(s => typeof s?.url === 'string') : []

/** How many stories each entry is shown beside. */
async function storyCounts(entryIds: string[]): Promise<Map<string, number>> {
  if (entryIds.length === 0) return new Map()
  const groups = await prisma.glossaryMatch.groupBy({ by: ['entryId'], where: { entryId: { in: entryIds }, ...SHOWN_MATCH }, _count: { _all: true } })
  return new Map(groups.map(g => [g.entryId, g._count._all]))
}

/** The ongoing story each entry links (`timelineFor`), only while ongoing stories are public. */
async function timelinesOf(entryIds: string[]): Promise<Map<string, { slug: string; title: string } | null>> {
  if (entryIds.length === 0 || !(await overviewStepOn())) return new Map()
  const matches = await prisma.glossaryMatch.findMany({ where: { entryId: { in: entryIds }, ...SHOWN_MATCH }, select: { entryId: true, storyId: true } })
  const members = await prisma.overviewEntry.findMany({
    where: { storyId: { in: [...new Set(matches.map(m => m.storyId))] }, ...SHOWN_ENTRY, overview: PUBLIC_OVERVIEW },
    select: { storyId: true, overview: { select: { slug: true, title: true, lastEntryAt: true } } },
  })
  const overviewOf = new Map(members.flatMap(m => (m.storyId && m.overview.slug ? [[m.storyId, m.overview] as const] : [])))
  const result = new Map<string, { slug: string; title: string } | null>()
  for (const id of entryIds) {
    const rows = new Map<string, { slug: string; title: string; stories: number; lastEntryAt: Date | null }>()
    for (const m of matches.filter(x => x.entryId === id)) {
      const o = overviewOf.get(m.storyId)
      if (!o?.slug) continue
      const row = rows.get(o.slug) ?? { slug: o.slug, title: o.title, stories: 0, lastEntryAt: o.lastEntryAt }
      row.stories++
      rows.set(o.slug, row)
    }
    result.set(id, timelineFor([...rows.values()], config.glossary.timelineMinStories))
  }
  return result
}

async function entryViews(rows: EntryRow[]): Promise<PublicGlossaryEntry[]> {
  const ids = rows.map(r => r.id)
  const [counts, timelines] = await Promise.all([storyCounts(ids), timelinesOf(ids)])
  return rows.map(r => ({
    slug: r.slug!,
    headword: r.headword,
    sentences: sentencesOf(r.sentences),
    sources: sourcesOf(r.sources),
    checkedAt: r.checkedAt,
    stories: counts.get(r.id) ?? 0,
    timeline: timelines.get(r.id) ?? null,
  }))
}

/** The entries shown beside one story, most widely shown first, at most `maxPerStory`; none while the glossary is off. */
export async function publicStoryGlossary(storySlug: string): Promise<{ entries: PublicGlossaryEntry[] }> {
  const { entries } = await storyGlossary(storySlug)
  return { entries }
}

/**
 * The entries shown beside one story, and the names of each (its headword and aliases), which stay
 * on the server: the story's Background drops a term item one of them covers (`coveredByEntry`).
 */
async function storyGlossary(storySlug: string): Promise<{ entries: PublicGlossaryEntry[]; names: string[][] }> {
  if (!(await glossaryOn())) return { entries: [], names: [] }
  const rows = await prisma.glossaryEntry.findMany({
    where: { ...SHOWN_ENTRY_WHERE, matches: { some: { ...SHOWN_MATCH, story: { ...SHOWN_MATCH.story, slug: storySlug } } } },
    select: { ...ENTRY_SELECT, aliases: true },
  })
  const aliasesOf = new Map(rows.map(r => [r.slug, Array.isArray(r.aliases) ? r.aliases.filter((a): a is string => typeof a === 'string') : []]))
  const views = await entryViews(rows)
  const entries = views.sort((a, b) => b.stories - a.stories || a.headword.localeCompare(b.headword)).slice(0, config.glossary.maxPerStory)
  return { entries, names: entries.map(e => [e.headword, ...(aliasesOf.get(e.slug) ?? [])]) }
}

/** The index: every entry shown, by headword. */
export async function publicGlossaryList(): Promise<PublicGlossaryList> {
  if (!(await glossaryOn())) return { on: false, entries: [] }
  const rows = await prisma.glossaryEntry.findMany({ where: SHOWN_ENTRY_WHERE, select: { id: true, slug: true, headword: true } })
  const counts = await storyCounts(rows.map(r => r.id))
  return {
    on: true,
    entries: rows
      .map(r => ({ slug: r.slug!, headword: r.headword, stories: counts.get(r.id) ?? 0 }))
      .sort((a, b) => a.headword.localeCompare(b.headword, SITE_LANGUAGE, { sensitivity: 'base' })),
  }
}

/** One entry's page, or null when no such entry is shown. */
export async function publicGlossaryPage(slug: string): Promise<PublicGlossaryPage | null> {
  if (!(await glossaryOn())) return null
  const row = await prisma.glossaryEntry.findFirst({ where: { ...SHOWN_ENTRY_WHERE, slug }, select: ENTRY_SELECT })
  if (!row) return null
  const [view] = await entryViews([row])
  const matches = await prisma.glossaryMatch.findMany({
    where: { entryId: row.id, ...SHOWN_MATCH },
    orderBy: { story: { datePublished: 'desc' } },
    take: config.glossary.pageStories,
    select: { story: { select: { slug: true, title: true, sourceTitle: true, titleLabel: true, datePublished: true } } },
  })
  return {
    ...view!,
    storyList: matches.map(m => ({
      slug: m.story.slug!,
      title: m.story.title ?? m.story.sourceTitle,
      titleLabel: m.story.titleLabel,
      datePublished: m.story.datePublished!,
    })),
    aiGenerated: glossaryAiMarker(row.writerModel),
  }
}

/** What the sitemap lists: each entry shown, with the day it was checked. */
export async function publicGlossarySitemap(): Promise<{ slug: string; checkedAt: Date }[]> {
  if (!(await glossaryOn())) return []
  const rows = await prisma.glossaryEntry.findMany({ where: SHOWN_ENTRY_WHERE, select: { slug: true, checkedAt: true } })
  return rows.map(r => ({ slug: r.slug!, checkedAt: r.checkedAt }))
}

/** What an entry's link preview says: its headword and first sentence; null when not shown. */
export async function publicGlossaryHead(slug: string): Promise<{ headword: string; first: string } | null> {
  if (!(await glossaryOn())) return null
  const row = await prisma.glossaryEntry.findFirst({ where: { ...SHOWN_ENTRY_WHERE, slug }, select: { headword: true, sentences: true } })
  return row ? { headword: row.headword, first: sentencesOf(row.sentences)[0]?.text ?? '' } : null
}

// Kept in memory, emptied when the glossary is switched off and after an editor's removal (`GLOSSARY_CACHES`);
// the page and story caches, which hold each entry's ongoing-story link, also when a write takes a link away (`OVERVIEW_LINK_CACHES`)
const listCache = new TTLCache<PublicGlossaryList>(config.glossary.listCacheSeconds * 1000)
registerPublicCache('glossary-list', listCache)
const pageCache = new TTLCache<PublicGlossaryPage | null>(config.glossary.pageCacheSeconds * 1000, { maxEntries: 500 })
registerPublicCache('glossary-page', pageCache)
const storyCache = new TTLCache<{ entries: PublicGlossaryEntry[]; names: string[][] }>(config.glossary.pageCacheSeconds * 1000, { maxEntries: 500 })
registerPublicCache('glossary-story', storyCache)

export const servedGlossaryList = (): Promise<PublicGlossaryList> => cached(listCache, 'list', publicGlossaryList)
export const servedGlossaryPage = (slug: string): Promise<PublicGlossaryPage | null> =>
  cached(
    pageCache,
    slug,
    () => publicGlossaryPage(slug),
    page => page !== null,
  )
const servedStory = (storySlug: string) => cached(storyCache, storySlug, () => storyGlossary(storySlug))
export const servedStoryGlossary = async (storySlug: string): Promise<{ entries: PublicGlossaryEntry[] }> => ({
  entries: (await servedStory(storySlug)).entries,
})
/** The names of each entry shown beside the story (`storyGlossary`), from the same cache. */
export const servedStoryGlossaryNames = async (storySlug: string): Promise<string[][]> => (await servedStory(storySlug)).names
