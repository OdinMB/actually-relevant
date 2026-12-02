/**
 * What readers get of ongoing-story overviews (`.context/overviews.md`, "Public"), SELECT only. An
 * overview is public while the step is switched on (`overviewStepOn`: its gate open, the job
 * enabled), its scope is `ongoing`, it is not hidden, and a published story is among its active
 * entries; nothing is read while the gate is closed. Here: the `overview` field every public story
 * carries (`withOverview`, one query for a list), the overview page (its header, the timeline with
 * each story's summary and Updates, and, only while the stands gate is open, "Where this stands" and
 * "What's being done" as served now with their citations; kept in memory for its route,
 * `servedOverview`), the `/ongoing` index (`servedOverviewList`), and the lists the sitemap and link
 * previews read. What counts as public is `overviewPublicRule.ts`'s. While the stands gate is closed
 * (`overviewStandsGate.ts`) no stands row is read: no line, source, marker field or last change of
 * theirs reaches a reader.
 */
import type { Prisma } from '@prisma/client'
import { config } from '../config.js'
import { overviewAiMarker, type AiGeneratedOverviewMarker } from '../lib/aiProvenance.js'
import { cached, TTLCache } from '../lib/cache.js'
import { utcDay } from '../lib/days.js'
import prisma from '../lib/prisma.js'
import { registerPublicCache } from '../lib/publicCaches.js'
import { SOURCE_KINDS } from '../schemas/research.js'
import { PUBLIC_OVERVIEW as PUBLIC, SHOWN_ENTRY } from './overviewPublicRule.js'
import { compactTimeline, type CompactTimeline } from './overviewCompact.js'
import { overviewStepOn } from './overviewQueue.js'
import { servedStands, type ServedFact } from './overviewStands.js'
import { OVERVIEW_STANDS_GATE } from './overviewStandsGate.js'
import type { OverviewStatus, StandsLine } from './overviewTypes.js'
import { loadMemberFacts, publicVersionsOf } from './passRecords.js'
import { publicUpdates } from './publicUpdates.js'
import { citationsOf } from './readerQuotes.js'
import { hostOf, type CitedText, type ResearchedSource } from './researchedStory.js'
import { normalizedUrl } from './researchFilter.js'
import { contextFact, usable, type PoolSource } from './researchPool.js'
import { oneOf } from './storyContextRecords.js'
import { withSources } from './storySources.js'

/** The `overview` field of a public story: the public overview it is in. */
export interface StoryOverviewLink {
  slug: string
  title: string
}

/**
 * The `overview` field of a public story: the public overview it is in, with how many stories readers
 * see in it (the cards' "Ongoing · N stories"; the same count as its page and the index).
 */
export interface StoryOverviewField extends StoryOverviewLink {
  stories: number
}

/** The public overview of each of these stories that is in one, by story id; none while the step is off. */
export async function overviewOfStories(storyIds: readonly string[]): Promise<Map<string, StoryOverviewField>> {
  if (storyIds.length === 0 || !(await overviewStepOn())) return new Map()
  const entries = await prisma.overviewEntry.findMany({
    where: { storyId: { in: [...new Set(storyIds)] }, status: 'active', overview: PUBLIC },
    select: { storyId: true, overviewId: true, overview: { select: { slug: true, title: true } } },
  })
  if (entries.length === 0) return new Map()
  // One count per overview, of the entries readers see (`SHOWN_ENTRY`), as the page and the index count
  const groups = await prisma.overviewEntry.groupBy({
    by: ['overviewId'],
    where: { overviewId: { in: [...new Set(entries.map(e => e.overviewId))] }, ...SHOWN_ENTRY },
    _count: { _all: true },
  })
  const counts = new Map(groups.map(g => [g.overviewId, g._count._all]))
  return new Map(
    entries.flatMap(e =>
      e.storyId && e.overview.slug ? [[e.storyId, { slug: e.overview.slug, title: e.overview.title, stories: counts.get(e.overviewId) ?? 0 }] as const] : [],
    ),
  )
}

/**
 * The stories with their `overview` field (`.context/overviews.md`, "The public story field"): the
 * public overview each is in, else null. Every service that serves public stories calls it, so every
 * path serves the field.
 */
export async function withOverview<T extends { id: string }>(stories: readonly T[]): Promise<(T & { overview: StoryOverviewField | null })[]> {
  const links = await overviewOfStories(stories.map(s => s.id))
  return stories.map(s => ({ ...s, overview: links.get(s.id) ?? null }))
}

/**
 * Listed stories as every public path serves them: `sources` (the stored summary of a researched
 * story's outside sources, `storySources.ts`) in place of the stored column, and `overview`.
 */
export async function withPublicFields<T extends { id: string; sourceSummary: Prisma.JsonValue }>(stories: readonly T[]) {
  return withOverview(withSources(stories))
}

const HEAD_SELECT = {
  id: true,
  slug: true,
  title: true,
  status: true,
  closedReason: true,
  closedAt: true,
  foundedAt: true,
  lastEntryAt: true,
  charterModel: true,
  issue: { select: { name: true, slug: true } },
} as const satisfies Prisma.OverviewSelect

type HeadRow = Prisma.OverviewGetPayload<{ select: typeof HEAD_SELECT }>

/** An overview as a list names it: the page's header, the index's row, the sitemap's entry. */
export interface PublicOverviewHead {
  slug: string
  title: string
  /** The overview's issue, its area chip. */
  area: { name: string; slug: string } | null
  status: OverviewStatus
  /** Why it closed: `faded` or `editor`; null unless closed. */
  closedReason: string | null
  closedAt: Date | null
  /** The founding story's publication date: "since". */
  since: Date
  /** The newest story's publication date. */
  lastEntryAt: Date | null
  /** The newest of its last story, its current "Where this stands" (while the stands are served) and an editor's Close (`lastChangeOf`). */
  lastChange: Date
  /** Its stories readers see. */
  stories: number
}

const newestOf = (dates: (Date | null | undefined)[], fallback: Date): Date => dates.reduce<Date>((a, b) => (b && b.getTime() > a.getTime() ? b : a), fallback)

/**
 * An overview's last change: the newest of its last story, its current stands (`standsAt`) and an
 * editor's Close. A faded overview's close does not count: it reads "No new reporting since" its
 * last story, so the fade day is no change a reader could see.
 */
export const lastChangeOf = (o: Pick<HeadRow, 'status' | 'closedReason' | 'closedAt' | 'lastEntryAt' | 'foundedAt'>, standsAt: Date | null): Date =>
  newestOf([o.lastEntryAt, standsAt, o.status === 'closed' && o.closedReason !== 'faded' ? o.closedAt : null], o.foundedAt)

function head(o: HeadRow, stories: number, standsAt: Date | null): PublicOverviewHead {
  return {
    slug: o.slug!,
    title: o.title,
    area: o.issue,
    status: o.status,
    closedReason: o.status === 'closed' ? o.closedReason : null,
    closedAt: o.status === 'closed' ? o.closedAt : null,
    since: o.foundedAt,
    lastEntryAt: o.lastEntryAt,
    lastChange: lastChangeOf(o, standsAt),
    stories,
  }
}

/** Whether readers get the stands at all: only while their gate is open. */
const standsServed = () => OVERVIEW_STANDS_GATE === null

/** Shown stories per overview, and when each one's current stands was written (none read while the stands are not served). */
async function countsAndStands(ids: string[]) {
  if (ids.length === 0) return { counts: new Map<string, number>(), standsAt: new Map<string, Date>() }
  const [groups, stands] = await Promise.all([
    prisma.overviewEntry.groupBy({ by: ['overviewId'], where: { overviewId: { in: ids }, ...SHOWN_ENTRY }, _count: { _all: true } }),
    standsServed()
      ? prisma.overviewStands.findMany({ where: { overviewId: { in: ids }, status: 'current' }, select: { overviewId: true, writtenAt: true } })
      : [],
  ])
  return { counts: new Map(groups.map(g => [g.overviewId, g._count._all])), standsAt: new Map(stands.map(s => [s.overviewId, s.writtenAt])) }
}

/** The `/ongoing` list: whether the step is on, and the public overviews. */
export interface PublicOverviewList {
  on: boolean
  overviews: PublicOverviewHead[]
}

/**
 * Every public overview, the most recently changed first (the `/ongoing` index, the sitemap); `on` says
 * whether the step is switched on (the site's "Ongoing" links show only then). Empty while it is off.
 */
export async function publicOverviewList(): Promise<PublicOverviewList> {
  if (!(await overviewStepOn())) return { on: false, overviews: [] }
  const rows = await prisma.overview.findMany({ where: { ...PUBLIC, entries: { some: SHOWN_ENTRY } }, select: HEAD_SELECT })
  const { counts, standsAt } = await countsAndStands(rows.map(r => r.id))
  const overviews = rows
    .map(r => head(r, counts.get(r.id) ?? 0, standsAt.get(r.id) ?? null))
    .filter(o => o.stories > 0)
    .sort((a, b) => b.lastChange.getTime() - a.lastChange.getTime() || a.slug.localeCompare(b.slug))
  return { on: true, overviews }
}

/**
 * `GET /api/overviews`'s list, kept `listCacheSeconds` in memory: the layout asks it on a visitor's
 * first page view, so its queries run once per period, not once per visitor. A link-removing write and
 * switching the step off empty it (`OVERVIEW_LINK_CACHES`); a newly public overview waits for it to expire.
 */
const listCache = new TTLCache<PublicOverviewList>(config.overviews.listCacheSeconds * 1000)
registerPublicCache('ongoing-list', listCache)

/** The list as served, its first `limit` overviews when given (0: only whether the step is on, the layout's question). */
export async function servedOverviewList(limit?: number): Promise<PublicOverviewList> {
  const list = await cached(listCache, 'list', publicOverviewList)
  return limit === undefined ? list : { on: list.on, overviews: list.overviews.slice(0, limit) }
}

/** The tone of a story as the homepage's mood dial sorts it: uplifting, calm, or negative (frustrating, scary). */
export type StoryTone = 'uplifting' | 'calm' | 'negative'

const toneOf = (emotionTag: string | null): StoryTone | null =>
  emotionTag === 'uplifting' || emotionTag === 'calm' ? emotionTag : emotionTag === 'frustrating' || emotionTag === 'scary' ? 'negative' : null

/** An open ongoing story the homepage may show in the section of its area (`.context/public-website.md`, "Homepage"). */
export interface HomepageOngoing {
  slug: string
  title: string
  /** The homepage section it belongs to: its issue, or that issue's parent. */
  section: string
  /** Its stories readers see. */
  stories: number
  /** Its newest story's publication date. */
  lastEntryAt: Date | null
  /** Its newest story's tone, which the "Only uplifting" mix asks to be uplifting; null for a story without one. */
  latestTone: StoryTone | null
}

/**
 * The open public ongoing stories of the homepage's sections, the most recently changed first, at
 * most `perSection` a section (the client picks what each section shows, `ongoingForSection`). Quiet
 * and closed ones are not "ongoing" on the homepage; one with no issue has no section. None while off.
 */
export async function homepageOngoing(sections: readonly string[], perSection = 6): Promise<HomepageOngoing[]> {
  const open = (await servedOverviewList()).overviews.filter(o => o.status === 'open' && o.area)
  if (open.length === 0) return []
  const [issues, newest] = await Promise.all([
    prisma.issue.findMany({ where: { slug: { in: [...new Set(open.map(o => o.area!.slug))] } }, select: { slug: true, parent: { select: { slug: true } } } }),
    // One newest shown entry per overview: its story's tone
    prisma.overviewEntry.findMany({
      where: { ...SHOWN_ENTRY, overview: { slug: { in: open.map(o => o.slug) } } },
      orderBy: [{ story: { datePublished: 'desc' } }, { id: 'asc' }],
      distinct: ['overviewId'],
      select: { overview: { select: { slug: true } }, story: { select: { emotionTag: true } } },
    }),
  ])
  const sectionOf = new Map(issues.map(i => [i.slug, sections.includes(i.slug) ? i.slug : i.parent && sections.includes(i.parent.slug) ? i.parent.slug : null]))
  const tones = new Map(newest.map(e => [e.overview.slug, toneOf(e.story?.emotionTag ?? null)]))
  const taken = new Map<string, number>()
  return open.flatMap(o => {
    const section = sectionOf.get(o.area!.slug)
    if (!section || (taken.get(section) ?? 0) >= perSection) return []
    taken.set(section, (taken.get(section) ?? 0) + 1)
    return [{ slug: o.slug, title: o.title, section, stories: o.stories, lastEntryAt: o.lastEntryAt, latestTone: tones.get(o.slug) ?? null }]
  })
}

/** One public overview's header (its link preview), or null when there is no such public overview. */
export async function publicOverviewHead(slug: string): Promise<PublicOverviewHead | null> {
  if (!(await overviewStepOn())) return null
  const o = await prisma.overview.findFirst({ where: { ...PUBLIC, slug }, select: HEAD_SELECT })
  if (!o) return null
  const { counts, standsAt } = await countsAndStands([o.id])
  const stories = counts.get(o.id) ?? 0
  return stories > 0 ? head(o, stories, standsAt.get(o.id) ?? null) : null
}

/** A source of an overview's "Where this stands": as a researched story lists it, with the story of ours it came through. */
export type OverviewSource = ResearchedSource & { via: StoryOverviewLink | null }

/** One story of the timeline, newest first. */
export interface PublicOverviewEntry {
  slug: string
  /** Its AI headline (the source's headline before it was analyzed). */
  title: string
  titleLabel: string | null
  /** Its published AI summary, as its own page shows it (Markdown); null for a story without one. */
  summary: string | null
  datePublished: Date
  role: 'turning_point' | 'routine'
  /** A turning point's kind (`setback`, `response`, `spread` …); null for a routine entry. */
  roleKind: string | null
  /** Its research Updates, newest first: the day and the note's text. */
  updates: { date: string; note: string }[]
}

export interface PublicOverview extends PublicOverviewHead {
  /** What a reader's "Report an error" names (`overviewId`, as a story's report names the story's id). */
  id: string
  /** "Where this stands" and "What's being done" as served now; null while their gate is closed, when none is written or none of it stands. */
  stands: { asOf: string; writtenAt: Date; sentences: CitedText[]; doing: CitedText[] } | null
  /** The sources the stands cite, in first-cited order (`S1` …). */
  sources: OverviewSource[]
  entries: PublicOverviewEntry[]
  aiGenerated: AiGeneratedOverviewMarker
}

const linesOf = (value: Prisma.JsonValue): StandsLine[] =>
  Array.isArray(value)
    ? value.flatMap(l => {
        const line = l as { text?: unknown; facts?: unknown }
        return typeof line?.text === 'string' && Array.isArray(line.facts) ? [{ text: line.text, facts: line.facts.filter(f => typeof f === 'string') }] : []
      })
    : []

/** The cited facts as they stand now: usable and published only for an active member's published story; a fact gone since is absent. */
async function servedFacts(factIds: string[], members: ReadonlyMap<string, StoryOverviewLink>) {
  const owners = await prisma.poolFact.findMany({ where: { id: { in: factIds } }, select: { storyId: true } })
  const facts = await loadMemberFacts(prisma, [...new Set(owners.map(o => o.storyId))], factIds)
  const cited = new Set(factIds)
  const served = new Map<string, ServedFact & { storyId: string; source: PoolSource }>()
  for (const f of facts)
    if (f.fact.id && cited.has(f.fact.id))
      served.set(f.fact.id, {
        usable: usable(f.fact),
        published: members.has(f.storyId),
        fact: contextFact(f.fact, f.source),
        storyId: f.storyId,
        source: f.source,
      })
  return served
}

/** Numbers the cited sources `S1…` in first-cited order, one per address, each with the first member story it came through. */
function sourceBook(members: ReadonlyMap<string, StoryOverviewLink>) {
  const ids = new Map<string, string>()
  const sources: OverviewSource[] = []
  return {
    sources,
    idOf(source: PoolSource, storyId: string): string {
      const key = normalizedUrl(source.url)
      const known = ids.get(key)
      if (known) return known
      const id = `S${ids.size + 1}`
      ids.set(key, id)
      const host = hostOf(source.url)
      sources.push({
        id,
        origin: 'source',
        outlet: source.outlet,
        host,
        url: host ? source.url : null,
        title: source.title,
        date: source.date,
        country: source.country && source.country !== 'unknown' ? source.country : null,
        kind: oneOf(source.kind, SOURCE_KINDS, 'other'),
        storyId: null,
        slug: null,
        via: members.get(storyId) ?? null,
      })
      return id
    },
  }
}

/**
 * The current stands as served now, its lines cited as a researched story's are, and the sources they
 * cite; and when the current version was written (`writtenAt`), served or not, which the page's
 * `lastChange` counts as the index's does (`countsAndStands`). Nothing at all while the stands gate is
 * closed: no row is read.
 */
async function standsForReaders(overviewId: string, members: ReadonlyMap<string, StoryOverviewLink>, today: string) {
  if (!standsServed()) return { stands: null, sources: [], model: null, writtenAt: null }
  const row = await prisma.overviewStands.findFirst({
    where: { overviewId, status: 'current' },
    select: { sentences: true, doing: true, asOf: true, writtenAt: true, model: true },
  })
  if (!row) return { stands: null, sources: [], model: null, writtenAt: null }
  const stored = { sentences: linesOf(row.sentences), doing: linesOf(row.doing) }
  const facts = await servedFacts([...new Set([...stored.sentences, ...stored.doing].flatMap(l => l.facts))], members)
  const served = servedStands(stored, facts, today)
  if (served.sentences.length === 0 && served.doing.length === 0) return { stands: null, sources: [], model: null, writtenAt: row.writtenAt }
  const book = sourceBook(members)
  // One citation per source, in first-cited order (`book.idOf` numbers them, so once per fact, in order), quoting its stating sentence
  const cite = (line: StandsLine): CitedText => ({
    text: line.text,
    citations: citationsOf(
      line.facts.map(id => {
        const f = facts.get(id)!
        return { sourceId: book.idOf(f.source, f.storyId), fact: f.fact }
      }),
    ),
  })
  const sentences = served.sentences.map(cite)
  const doing = served.doing.map(cite)
  return { stands: { asOf: utcDay(row.asOf), writtenAt: row.writtenAt, sentences, doing }, sources: book.sources, model: row.model, writtenAt: row.writtenAt }
}

/**
 * `GET /api/overviews/:slug`'s pages, kept `pageCacheSeconds` in memory (`ongoing-page`): a link-removing
 * write and switching the step off empty it (`OVERVIEW_LINK_CACHES`). A missing page is not kept, so
 * an overview made public is served at once.
 */
const pageCache = new TTLCache<PublicOverview | null>(config.overviews.pageCacheSeconds * 1000)
registerPublicCache('ongoing-page', pageCache)

/** One public overview's page as served. */
export function servedOverview(slug: string): Promise<PublicOverview | null> {
  return cached(
    pageCache,
    slug,
    () => publicOverview(slug),
    page => page !== null,
  )
}

/** The compact timeline a story's page shows (`overviewCompact.ts`), with the overview it is of. */
export interface StoryTimeline extends CompactTimeline {
  overview: { slug: string; title: string; stories: number; since: Date }
}

/**
 * `GET /api/stories/:slug/timeline`: the compact timeline of the public overview the story is in, from
 * its page as served (`servedOverview`, so the same stories in the same order); null while the step is
 * off, for a story in none, and for one its page does not show.
 */
export async function storyTimeline(storySlug: string): Promise<StoryTimeline | null> {
  const story = await prisma.story.findUnique({ where: { slug: storySlug }, select: { id: true } })
  if (!story) return null
  const link = (await overviewOfStories([story.id])).get(story.id)
  const page = link ? await servedOverview(link.slug) : null
  const compact = page ? compactTimeline(page.entries, storySlug) : null
  if (!page || !compact) return null
  return { overview: { slug: page.slug, title: page.title, stories: page.stories, since: page.since }, ...compact }
}

/** One public overview's page, or null when there is no such public overview. */
export async function publicOverview(slug: string, now = new Date()): Promise<PublicOverview | null> {
  if (!(await overviewStepOn())) return null
  const o = await prisma.overview.findFirst({ where: { ...PUBLIC, slug }, select: HEAD_SELECT })
  if (!o) return null
  const entries = await prisma.overviewEntry.findMany({
    where: { overviewId: o.id, ...SHOWN_ENTRY },
    orderBy: [{ story: { datePublished: 'desc' } }, { id: 'asc' }],
    select: {
      role: true,
      roleKind: true,
      story: { select: { id: true, slug: true, title: true, sourceTitle: true, titleLabel: true, summary: true, datePublished: true } },
    },
  })
  const shown = entries.flatMap(e =>
    e.story?.slug && e.story.datePublished ? [{ ...e, story: { ...e.story, slug: e.story.slug, datePublished: e.story.datePublished } }] : [],
  )
  if (shown.length === 0) return null
  const members = new Map(shown.map(e => [e.story.id, { slug: e.story.slug, title: e.story.title ?? e.story.sourceTitle }]))
  const [{ stands, sources, model, writtenAt }, versions] = await Promise.all([
    standsForReaders(o.id, members, utcDay(now)),
    publicVersionsOf(
      prisma,
      shown.map(e => e.story.id),
    ),
  ])
  return {
    id: o.id,
    ...head(o, shown.length, writtenAt),
    stands,
    sources,
    entries: shown.map(e => ({
      slug: e.story.slug,
      title: e.story.title ?? e.story.sourceTitle,
      titleLabel: e.story.titleLabel,
      summary: e.story.summary,
      datePublished: e.story.datePublished,
      role: e.role,
      roleKind: e.role === 'turning_point' ? e.roleKind : null,
      updates: publicUpdates(versions.get(e.story.id) ?? []).map(u => ({ date: u.date, note: u.note.text })),
    })),
    aiGenerated: overviewAiMarker({ titleModel: o.charterModel, standsModel: model, entries: shown.length }),
  }
}
