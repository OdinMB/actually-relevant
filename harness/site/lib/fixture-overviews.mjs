/**
 * Invented ongoing stories (`.context/overviews.md`, "Public"), built from the fixture stories they
 * hold, and served as production serves them today: the step switched on, and "Where this stands"
 * off behind its own gate (`OVERVIEW_STANDS_GATE`), so a page's `stands` is null, its `sources` are
 * empty and its marker names no `stands`; no research pass runs, so no entry has Updates. Here: each
 * story's `overview` field, the `/ongoing` list, each page, the homepage sections' open ones and each
 * member story's compact timeline, whose rows the server's own `compactTimeline` picks.
 *
 * @typedef {import('../../../shared/types').PublicOverview} PublicOverview
 * @typedef {import('../../../shared/types').PublicOverviewHead} PublicOverviewHead
 * @typedef {import('../../../shared/types').PublicOverviewList} PublicOverviewList
 * @typedef {import('../../../shared/types').PublicOverviewListItem} PublicOverviewListItem
 * @typedef {import('../../../shared/types').PublicOverviewStatus} PublicOverviewStatus
 * @typedef {import('../../../shared/types').PublicStoryOverview} PublicStoryOverview
 * @typedef {import('../../../shared/types').PublicStoryTimeline} PublicStoryTimeline
 * @typedef {import('../../../shared/types').HomepageOngoing} HomepageOngoing
 * @typedef {import('../../../shared/types').OverviewActivity} OverviewActivity
 * @typedef {import('../../../shared/types').OverviewTone} OverviewTone
 * @typedef {typeof import('../../../server/src/services/overviewCompact.ts').compactTimeline} CompactTimeline
 * @typedef {{ id: string, slug: string | null, title: string | null, sourceTitle: string, titleLabel: string | null, summary: string | null,
 *   datePublished: string | null, emotionTag: string | null }} MemberStory
 * @typedef {{ name: string, slug: string, parent: { name: string, slug: string } | null }} IssueRef
 * @typedef {{ list: PublicOverviewList, pages: PublicOverview[], fieldOfStory: Record<string, PublicStoryOverview>,
 *   timelines: Record<string, PublicStoryTimeline>, homepage: HomepageOngoing[] }} FixtureOverviews
 */

const DAY_MS = 86_400_000
/** The activity strip's window (`config.overviews.activityDays`). */
const ACTIVITY_DAYS = 183
/** A listed overview's newest stories (`RECENT_STORIES` in server/src/services/overviewPublicList.ts). */
const RECENT_STORIES = 6
const IPTC_TRAINED_ALGORITHMIC_MEDIA = 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia'

/**
 * The ongoing stories: an AI-written title, the issue it is filed under, its status, and its stories
 * by title, oldest first, each with its role and a turning point's kind. The first two are open, the
 * third has gone quiet. The first holds a story the homepage shows (its card's ongoing row); none of
 * the second's is shown there at the balanced mix, so its section lists it under "More ongoing".
 * @type {{ slug: string, title: string, issue: string, status: PublicOverviewStatus, entries: [string, 'turning_point' | 'routine', string | null][] }[]}
 */
export const OVERVIEW_SPECS = [
  {
    slug: 'regional-grid-under-heat-stress',
    title: 'A regional power grid under heat stress',
    issue: 'energy',
    status: 'open',
    entries: [
      ['Grid operator warns of a summer power shortfall as demand forecasts rise', 'turning_point', 'setback'],
      ['Regulator approves an emergency tender for grid batteries before the summer peak', 'turning_point', 'response'],
      ['First heatwave of the season strains the regional grid', 'turning_point', 'escalation'],
      ['Utilities ask large users to cut power at peak hours', 'routine', null],
      ['Record heat pushes a regional power grid into rolling blackouts', 'turning_point', 'escalation'],
    ],
  },
  {
    slug: 'new-antibiotics-struggle-to-reach-patients',
    title: 'New antibiotics struggle to reach patients',
    issue: 'medical-research',
    status: 'open',
    entries: [
      ['Hospitals report more infections that resist last-line antibiotics', 'turning_point', 'setback'],
      ['Health agencies propose paying developers up front for new antibiotics', 'turning_point', 'response'],
      ['A second small antibiotic developer closes despite an approved drug', 'turning_point', 'money'],
      ['The pipeline of new antibiotics thins as developers leave the market', 'routine', null],
    ],
  },
  {
    slug: 'rural-schools-short-of-teachers',
    title: 'Rural schools short of teachers',
    issue: 'education',
    status: 'quiet',
    entries: [
      ['Rural schools go without science teachers as vacancies pile up', 'turning_point', 'setback'],
      ['Education ministry offers housing grants to teachers who move to rural schools', 'turning_point', 'response'],
    ],
  },
]

/**
 * A story's tone as the mood dial sorts it.
 * @param {string | null} emotionTag
 * @returns {OverviewTone | null}
 */
const toneOf = emotionTag =>
  emotionTag === 'uplifting' || emotionTag === 'calm' ? emotionTag : emotionTag === 'frustrating' || emotionTag === 'scary' ? 'negative' : null

/**
 * When an overview's stories came out, as server/src/services/overviewActivity.ts serves it: those of
 * the window, oldest first, and how many came before it.
 * @param {{ datePublished: string, turningPoint: boolean }[]} stories
 * @param {Date} now
 * @returns {OverviewActivity}
 */
function activityOf(stories, now) {
  const from = now.getTime() - ACTIVITY_DAYS * DAY_MS
  const inWindow = stories.filter(s => Date.parse(s.datePublished) >= from).sort((a, b) => Date.parse(a.datePublished) - Date.parse(b.datePublished))
  return { earlier: stories.length - inWindow.length, stories: inWindow }
}

/**
 * A timeline row as the API serializes it: its date as an ISO string.
 * @template {{ datePublished: Date }} T
 * @param {T} row
 * @returns {Omit<T, 'datePublished'> & { datePublished: string }}
 */
const withIsoDate = row => ({ ...row, datePublished: row.datePublished.toISOString() })

/**
 * The ongoing stories built from the fixture stories they name.
 * @param {{ stories: MemberStory[], issueOf: (slug: string) => IssueRef | undefined, now: Date, compactTimeline: CompactTimeline, homepageSections: string[] }} input
 * @returns {FixtureOverviews}
 */
export function buildOverviews({ stories, issueOf, now, compactTimeline, homepageSections }) {
  const byTitle = new Map(stories.map(s => [s.title, s]))
  const built = OVERVIEW_SPECS.map((spec, index) => {
    const members = spec.entries
      .map(([title, role, roleKind]) => {
        const story = byTitle.get(title)
        if (!story?.slug || !story.datePublished) throw new Error(`the ongoing story ${spec.slug} names a story the fixtures do not have: ${title}`)
        return {
          story: { ...story, slug: story.slug, title: story.title ?? story.sourceTitle, datePublished: story.datePublished },
          role,
          roleKind: role === 'turning_point' ? roleKind : null,
        }
      })
      // Newest first, as the page lists them
      .sort((a, b) => b.story.datePublished.localeCompare(a.story.datePublished))
    const newest = members[0]
    const oldest = members[members.length - 1]
    const issue = issueOf(spec.issue)
    const area = issue ? { name: issue.name, slug: issue.slug } : null
    /** @type {PublicOverviewHead} */
    const head = {
      slug: spec.slug,
      title: spec.title,
      area,
      section: issue?.parent ?? area,
      status: spec.status,
      closedReason: null,
      closedAt: null,
      since: oldest.story.datePublished,
      lastEntryAt: newest.story.datePublished,
      lastChange: newest.story.datePublished,
      stories: members.length,
    }
    const activity = activityOf(
      members.map(m => ({ datePublished: m.story.datePublished, turningPoint: m.role === 'turning_point' })),
      now,
    )
    /** @type {PublicOverview} */
    const page = {
      id: `fixture-overview-${index + 1}`,
      ...head,
      stands: null,
      sources: [],
      entries: members.map(m => ({
        slug: m.story.slug,
        title: m.story.title,
        titleLabel: m.story.titleLabel,
        summary: m.story.summary,
        datePublished: m.story.datePublished,
        role: m.role,
        roleKind: m.roleKind,
        updates: [],
      })),
      aiGenerated: { fields: ['title', 'entries'], models: ['fixture-model'], digitalSourceType: IPTC_TRAINED_ALGORITHMIC_MEDIA },
    }
    /** @type {PublicOverviewListItem} */
    const item = {
      ...head,
      activity,
      latestTone: toneOf(newest.story.emotionTag),
      recent: members
        .slice(0, RECENT_STORIES)
        .map(m => ({ slug: m.story.slug, title: m.story.title, datePublished: m.story.datePublished, roleKind: m.roleKind })),
      latestSummary: newest.story.summary,
    }
    /** @type {PublicStoryOverview} */
    const field = { slug: spec.slug, title: spec.title, stories: members.length, activity }
    // The server's own row choice, over the entries as the page serves them
    const entries = page.entries.map(({ summary: _summary, updates: _updates, ...e }) => ({ ...e, datePublished: new Date(e.datePublished) }))
    /** @type {[string, PublicStoryTimeline][]} */
    const timelines = members.flatMap(m => {
      const compact = compactTimeline(entries, m.story.slug)
      if (!compact) return []
      return [
        [
          m.story.slug,
          {
            overview: { slug: spec.slug, title: spec.title, stories: members.length, since: head.since },
            rows: compact.rows.map(withIsoDate),
            after: compact.after.map(withIsoDate),
            hidden: compact.hidden,
            later: compact.later,
          },
        ],
      ]
    })
    return { page, item, field, memberIds: members.map(m => m.story.id), timelines }
  })

  // The most recently changed first
  const items = built.map(b => b.item).sort((a, b) => b.lastChange.localeCompare(a.lastChange) || a.slug.localeCompare(b.slug))
  return {
    list: { on: true, overviews: items },
    pages: built.map(b => b.page),
    fieldOfStory: Object.fromEntries(built.flatMap(b => b.memberIds.map(id => [id, b.field]))),
    timelines: Object.fromEntries(built.flatMap(b => b.timelines)),
    // The homepage's open ones of its sections (`homepageOngoing` in overviewPublicList.ts)
    homepage: items.flatMap(o => {
      const latest = o.recent[0]
      if (o.status !== 'open' || !o.section || !homepageSections.includes(o.section.slug) || !latest) return []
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
    }),
  }
}
