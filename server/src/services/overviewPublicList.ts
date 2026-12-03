/**
 * The `/ongoing` list as readers get it (`.context/overviews.md`, "Public"): every public overview's
 * head (`publicOverviewList`) with what its cards draw, each overview's activity (the strip's dots),
 * its newest stories, its newest story's tone and summary, kept in memory (`servedOverviewList`),
 * which `GET /api/overviews` serves, by issue when asked; and the homepage sections' open ongoing
 * stories drawn from it (`homepageOngoing`). The extra reads run only when the list is built for
 * memory: the sitemap and link previews read the heads alone.
 */
import { config } from '../config.js'
import { cached, TTLCache } from '../lib/cache.js'
import { groupBy } from '../lib/groupBy.js'
import prisma from '../lib/prisma.js'
import { registerPublicCache } from '../lib/publicCaches.js'
import { overviewActivity, type OverviewActivity } from './overviewActivity.js'
import { publicOverviewList, type PublicOverviewHead, type PublicOverviewList } from './overviewPublic.js'
import { SHOWN_ENTRY } from './overviewPublicRule.js'

/** The tone of a story as the mood dial sorts it: uplifting, calm, or negative (frustrating, scary). */
export type StoryTone = 'uplifting' | 'calm' | 'negative'

const toneOf = (emotionTag: string | null): StoryTone | null =>
  emotionTag === 'uplifting' || emotionTag === 'calm' ? emotionTag : emotionTag === 'frustrating' || emotionTag === 'scary' ? 'negative' : null

/** How many of its newest stories a listed overview carries: the leader card's latest story and its five timeline rows. */
const RECENT_STORIES = 6

/** One of an overview's newest stories, as its cards name it. */
export interface RecentStory {
  slug: string
  /** Its AI headline (the source's headline before it was analyzed). */
  title: string
  datePublished: Date
  /** A turning point's kind; null for a routine story. */
  roleKind: string | null
}

/** An overview as the served list carries it. */
export interface PublicOverviewListItem extends PublicOverviewHead {
  activity: OverviewActivity
  /** Its newest story's tone, which the mood dial asks after; null for a story without one. */
  latestTone: StoryTone | null
  /** Its newest stories, newest first, at most six. */
  recent: RecentStory[]
  /** Its newest story's published AI summary (Markdown); null for a story without one. */
  latestSummary: string | null
}

export interface ServedOverviewList {
  on: boolean
  overviews: PublicOverviewListItem[]
}

/** The heads with what each overview's cards draw: one query for every shown entry, one for the newest stories' summaries. */
async function enrichList(list: PublicOverviewList, now = new Date()): Promise<ServedOverviewList> {
  if (list.overviews.length === 0) return { on: list.on, overviews: [] }
  const entries = await prisma.overviewEntry.findMany({
    where: { ...SHOWN_ENTRY, overview: { slug: { in: list.overviews.map(o => o.slug) } } },
    orderBy: [{ story: { datePublished: 'desc' } }, { id: 'asc' }],
    select: {
      role: true,
      roleKind: true,
      overview: { select: { slug: true } },
      story: { select: { id: true, slug: true, title: true, sourceTitle: true, datePublished: true, emotionTag: true } },
    },
  })
  // `SHOWN_ENTRY` gives each story its slug and publication date; the types learn it here
  const shown = entries.flatMap(({ overview, story, ...e }) =>
    overview.slug && story?.slug && story.datePublished
      ? [{ ...e, overviewSlug: overview.slug, story: { ...story, slug: story.slug, datePublished: story.datePublished } }]
      : [],
  )
  const byOverview = groupBy(shown, e => e.overviewSlug)
  const newest = [...byOverview.values()].map(rows => rows[0]!.story.id)
  const summaries = new Map((await prisma.story.findMany({ where: { id: { in: newest } }, select: { id: true, summary: true } })).map(s => [s.id, s.summary]))
  return {
    on: list.on,
    overviews: list.overviews.map(o => {
      const rows = byOverview.get(o.slug) ?? []
      const latest = rows[0]?.story
      return {
        ...o,
        activity: overviewActivity(
          rows.map(e => ({ datePublished: e.story.datePublished, turningPoint: e.role === 'turning_point' })),
          now,
        ),
        latestTone: toneOf(latest?.emotionTag ?? null),
        recent: rows.slice(0, RECENT_STORIES).map(e => ({
          slug: e.story.slug,
          title: e.story.title ?? e.story.sourceTitle,
          datePublished: e.story.datePublished,
          roleKind: e.role === 'turning_point' ? e.roleKind : null,
        })),
        latestSummary: latest ? (summaries.get(latest.id) ?? null) : null,
      }
    }),
  }
}

/**
 * `GET /api/overviews`'s list, kept `listCacheSeconds` in memory: the layout asks it on a visitor's
 * first page view, so its queries run once per period, not once per visitor. A link-removing write and
 * switching the step off empty it (`OVERVIEW_LINK_CACHES`); a newly public overview waits for it to expire.
 */
const listCache = new TTLCache<ServedOverviewList>(config.overviews.listCacheSeconds * 1000)
registerPublicCache('ongoing-list', listCache)

/** Whether an overview is of this issue: its area, or its area's section. */
const ofIssue = (o: PublicOverviewHead, issue: string) => o.area?.slug === issue || o.section?.slug === issue

/**
 * The list as served: only an issue's overviews when `issue` is given, then the first `limit` of them
 * (0: only whether the step is on, the layout's question).
 */
export async function servedOverviewList(limit?: number, issue?: string): Promise<ServedOverviewList> {
  const list = await cached(listCache, 'list', async () => enrichList(await publicOverviewList()))
  if (limit === undefined && issue === undefined) return list
  const overviews = issue === undefined ? list.overviews : list.overviews.filter(o => ofIssue(o, issue))
  return { on: list.on, overviews: limit === undefined ? overviews : overviews.slice(0, limit) }
}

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
  /** Its newest story's tone, which the mood dial asks after; null for a story without one. */
  latestTone: StoryTone | null
  activity: OverviewActivity
  /** Its newest story. */
  latest: { slug: string; title: string; datePublished: Date }
}

/**
 * Every open public ongoing story of the homepage's sections, the most recently changed first (the
 * client picks what each section shows, `homepageOngoingBlock`, and needs them all for the section's
 * true count and for its tone rule). Quiet and closed ones are not "ongoing" on the homepage; one with
 * no issue has no section. None while off.
 */
export async function homepageOngoing(sections: readonly string[]): Promise<HomepageOngoing[]> {
  return (await servedOverviewList()).overviews.flatMap(o => {
    const latest = o.recent[0]
    if (o.status !== 'open' || !o.section || !sections.includes(o.section.slug) || !latest) return []
    return [
      {
        slug: o.slug,
        title: o.title,
        section: o.section.slug,
        stories: o.stories,
        lastEntryAt: o.lastEntryAt,
        latestTone: o.latestTone,
        activity: o.activity,
        latest: { slug: latest.slug, title: latest.title, datePublished: latest.datePublished },
      },
    ]
  })
}
