// Story pipeline statuses
export type StoryStatus =
  | 'fetched'
  | 'pre_analyzed'
  | 'analyzed'
  | 'selected'
  | 'published'
  | 'rejected'
  | 'trashed'

// Why a story is rejected; null on every other status
export type RejectionReason =
  | 'paywall'
  | 'assess_threshold'
  | 'select_threshold'
  | 'selection'
  | 'duplicate'
  | 'editor'
  // The research step's verdicts; `research_rating` is kept in the enum but no longer written (a rating below the bar rejects nothing)
  | 'research_rating'
  | 'stale'
  | 'contradicted'

export type EmotionTag =
  | 'uplifting'
  | 'frustrating'
  | 'scary'
  | 'calm'

export type FeedRegion =
  | 'north_america'
  | 'western_europe'
  | 'eastern_europe'
  | 'middle_east_north_africa'
  | 'sub_saharan_africa'
  | 'south_southeast_asia'
  | 'pacific'
  | 'latin_america'
  | 'global'

export type UserRole = 'admin' | 'editor' | 'viewer'

export interface User {
  id: string
  email: string
  name: string
  role: UserRole
  createdAt: string
  updatedAt: string
}

export type JobName =
  | 'intake_chain'
  | 'daily_edition_chain'
  | 'newsletter_chain'
  | 'podcast_chain'
  | 'crawl_feeds'
  | 'preassess_stories'
  | 'assess_stories'
  | 'select_stories'
  | 'research_stories'
  | 'publish_stories'
  | 'build_story_context'
  | 'research_pass'
  | 'link_overviews'
  | 'build_glossary'
  | 'social_auto_post'
  | 'bluesky_update_metrics'
  | 'mastodon_update_metrics'
  | 'generate_newsletter'
  | 'publish_newsletter'
  | 'generate_uplifting_newsletter'
  | 'publish_uplifting_newsletter'
  | 'generate_podcast'
  | 'publish_podcast'
  | 'generate_uplifting_podcast'
  | 'publish_uplifting_podcast'
  | 'bluesky_weekly_post'
  | 'poll_plunk_activity'
  | 'send_queued_confirmations'
  | 'publish_push_digest'
  | 'cleanup_old_stories'

export type JobStatus = 'idle' | 'running' | 'failed'

// --- API response types ---

export interface Story {
  id: string
  sourceUrl: string
  sourceTitle: string
  sourceContent: string
  sourceDatePublished: string | null
  feedId: string
  issueId: string | null
  status: StoryStatus
  rejectionReason: RejectionReason | null
  dateCrawled: string
  datePublished: string | null
  relevancePre: number | null
  relevance: number | null
  emotionTag: EmotionTag | null
  slug: string | null
  title: string | null
  titleLabel: string | null
  summary: string | null
  quote: string | null
  quoteAttribution: string | null
  marketingBlurb: string | null
  relevanceReasons: string | null
  relevanceSummary: string | null
  antifactors: string | null
  relevanceCalculation: string | null
  crawlMethod: string | null
  /** Classified at extraction: free, metered, locked (rejected at crawl) or unknown; null on stories crawled before it existed. */
  accessTier: string | null
  clusterId: string | null
  createdAt: string
  updatedAt: string
  /**
   * Admin reads only: the single-source values an applied research run replaced, which a revert
   * restores; set while the story carries its researched version (`.context/story-research.md`).
   */
  preResearch?: Record<string, unknown> | null
  issue?: { id: string; name: string; slug: string; parentId?: string | null; parent?: { id: string; name: string; slug: string } | null } | null
  feed?: {
    title: string
    displayTitle?: string | null
    issue?: {
      id?: string
      name: string
      slug: string
      parentId?: string | null
      parent?: { id: string; name: string; slug: string } | null
    }
  }
  cluster?: {
    id: string
    primaryStoryId: string | null
    _count: { stories: number }
    stories: { id: string; title: string | null; sourceTitle: string; status: StoryStatus }[]
  } | null
  _count?: { blueskyPosts: number; mastodonPosts: number }
  blueskyPosts?: { postUri: string | null }[]
  mastodonPosts?: { statusUrl: string | null }[]
}

/** An issue as a public story names it: with its parent, the homepage section a sub-area belongs to (null for a top-level issue). */
export interface PublicStoryIssue {
  name: string
  slug: string
  parent: { name: string; slug: string } | null
}

export interface PublicStory extends Omit<Story, 'issue' | 'feed'> {
  issue: PublicStoryIssue | null
  feed: {
    id: string
    title: string
    displayTitle: string | null
    issue: PublicStoryIssue
  }
  /**
   * The public ongoing story it belongs to (the story page's callout, the card's chip); null while
   * overviews are switched off or it belongs to none. Absent from a backend before overviews.
   */
  overview?: PublicStoryOverview | null
  /**
   * A researched story's outside sources besides the one it was found on (server:
   * services/storySources.ts): their count and the first three. Null unless at least two back it;
   * absent from a backend before the field.
   */
  sources?: PublicStorySources | null
}

/** `PublicStory.sources`: the outside outlets a researched story cites besides the original. */
export interface PublicStorySources {
  /** Outside outlets besides the original, each counted once; at least 2. */
  count: number
  /** The first three, in the order the story lists its sources. */
  outlets: { name: string; host: string | null; url: string | null }[]
}

// --- Researched story (public; a hand-written mirror of server/src/services/researchedStory.ts) ---

/** One cited source of a paragraph or bullet (a sentence in versions applied before 2026-11-13), with one sentence of the source for the card. */
export interface ResearchCitation {
  sourceId: string
  /** The source's own words, in its original language: one sentence, the one of the fact's support that states it; null when only its date is cited. */
  sentence: string | null
}

export interface ResearchedCitedText {
  text: string
  /** One per source, in first-cited order; empty for text that only judges. */
  citations: ResearchCitation[]
}

export interface ResearchedSource {
  /** `S0` is the original article; `E1`… are our earlier stories. */
  id: string
  origin: 'original' | 'source' | 'earlier'
  outlet: string
  /** For the stored favicon (`/api/source-favicons/:host`); null for our earlier stories. */
  host: string | null
  /** The source article; null for our earlier stories, linked by slug. */
  url: string | null
  title: string
  date: string | null
  country: string | null
  kind: 'news-report' | 'analysis' | 'opinion' | 'press-release' | 'official-body' | 'other' | null
  storyId: string | null
  slug: string | null
}

/** The researched version readers see, served on the single story only. */
export interface ResearchedStory {
  /** One cited passage per paragraph since 2026-11-13; versions applied before cite each sentence. */
  paragraphs: { sentences: ResearchedCitedText[] }[]
  whyThisMatters: ResearchedCitedText[]
  caveats: ResearchedCitedText[]
  quoteSourceId: string | null
  /** The original article first, our earlier stories last. */
  sources: ResearchedSource[]
  /** The "Background" section: up to 3 short items the article relies on but does not explain, written by a research pass from its checked facts. Absent or empty when none passed. */
  background?: ResearchedBackgroundItem[]
}

/** One Background item: its sentences as one cited passage (server: `backgroundItemSchema`). */
export interface ResearchedBackgroundItem extends ResearchedCitedText {
  /** What it explains, as the AI writer named it. */
  subject: string
  /** `term`: what a named thing is; `baseline`: how the central figure compares or what it covers; `precedent`: what came before. */
  kind: 'term' | 'baseline' | 'precedent'
}

/** One section an Update changed, as readers see it (server: `publicUpdateSchema` in services/publicUpdates.ts). */
export interface PublicStoryUpdateChange {
  /** Where the section was on the page before the update: `Title`, `Story paragraph 2`, `Key quote`, `Why This Matters 1`, `Caveat 2`. */
  section: string
  /** The earlier text, with the citations it carried; null for a section the update added. */
  before: ResearchedCitedText | null
  /** The update removed the section rather than rewrote it. */
  removed: boolean
}

/** One Update of a researched story: a later research pass rewrote sections that facts found since made wrong or substantially different. */
export interface PublicStoryUpdate {
  /** `YYYY-MM-DD` (UTC). */
  date: string
  /** What changed and why, cited by the update's `sources`. */
  note: ResearchedCitedText
  changes: PublicStoryUpdateChange[]
  /** The sources the note and the earlier texts cite, by id, the original article first. */
  sources: ResearchedSource[]
}

/** `GET /api/stories/:slug`: the public story plus its researched version. */
export interface PublicStoryDetail extends PublicStory {
  /** The cited layout keys on this; null for a story not researched, or whose version could not be served. */
  research: ResearchedStory | null
  /** The text fields carry researched text: the label keys on this. */
  researched: boolean
  /** Newest first; empty for a story never updated. Absent from a backend before research passes. */
  updates?: PublicStoryUpdate[]
}

// --- Story context (public; a hand-written mirror of server/src/services/storyContextView.ts, .context/story-context.md) ---

/** The seven slots of the gap list: one card each. (The In numbers box stored until 2026-11-17 is never served.) */
export type ContextBoxType = 'compared' | 'why_now' | 'build_up' | 'who_affected' | 'response' | 'next' | 'key_term'

export interface ContextTilesView {
  kind: 'tiles'
  /** Each tile's values: the headline first, then any later value that differs, each naming its source. */
  tiles: { label: string; values: { text: string; estimate: boolean; sourceId: string }[] }[]
}

export interface ContextChartPointView {
  label: string
  value: number
  /** The value formatted by the server ("600,000", "88%"). */
  text: string
  /** Drawn hatched. */
  provisional: boolean
  /** Within 30 days of the story's day: drawn in the area's color. */
  recent: boolean
  /** `YYYY-MM-DD`, `YYYY-MM` or `YYYY`. */
  asOf: string | null
  sourceId: string
}

export interface ContextChartView {
  kind: 'bars' | 'line'
  /** What every point measures: the chart's visible caption and accessible name. */
  caption: string
  unit: string
  /** A line's points come in date order. */
  points: ContextChartPointView[]
  /** A different measure shown beside the comparison, never in it: drawn lighter. */
  apart: { caption: string; unit: string; points: ContextChartPointView[] } | null
}

export interface ContextBoxView {
  id: string
  type: ContextBoxType
  heading: string
  /** The phone's one-line note. */
  teaser: string
  /** `P<n>` (a story paragraph), `W<n>` (a Why This Matters point) or `section` (More context). */
  place: string
  /** Cited as research's passages are, against `StoryContextView.sources`. */
  sentences: ResearchedCitedText[]
  visual: ContextTilesView | ContextChartView | null
  /** `YYYY-MM-DD`, `YYYY-MM` or `YYYY`: the newest date its facts describe. */
  asOf: string | null
  /** The box's sources, first-cited order, for its footer. */
  sourceIds: string[]
}

/** `GET /api/stories/:slug/context` (not in the OpenAPI contract): no boxes for a story without context. */
export interface StoryContextView {
  boxes: ContextBoxView[]
  /** Ids `C1`… in first-cited order. */
  sources: ResearchedSource[]
  asOf: string | null
  aiGenerated: { fields: string[]; model: string; digitalSourceType: string }
}

// --- Ongoing-story overviews (public; a hand-written mirror of server/src/services/overviewPublic.ts, .context/overviews.md, "Public") ---

/** An ongoing story as a story names it: `/ongoing/<slug>`. */
export interface PublicOverviewLink {
  slug: string
  title: string
}

/**
 * When an ongoing story's stories came out (`server/src/services/overviewActivity.ts`): those of the
 * last 183 days, oldest first, each marked when an AI model made it a turning point, and how many came
 * before. The activity strip draws its dots from it, in a window cut by the client's own clock.
 */
export interface OverviewActivity {
  earlier: number
  stories: { datePublished: string; turningPoint: boolean }[]
}

/** A story's `overview` field: the link, with how many stories readers see in it and its activity (each absent from a backend before it). */
export interface PublicStoryOverview extends PublicOverviewLink {
  stories?: number
  activity?: OverviewActivity
}

export type PublicOverviewStatus = 'open' | 'quiet' | 'closed'

/** A story's tone as the mood dial sorts it: `negative` is frustrating or scary. */
export type OverviewTone = 'uplifting' | 'calm' | 'negative'

/** An ongoing story as a list names it: the page's header, the index's row. */
export interface PublicOverviewHead {
  slug: string
  title: string
  /** Its issue, the area chip. */
  area: { name: string; slug: string } | null
  /** Its area's top-level issue (the area itself when top-level): the homepage section, whose color it takes. */
  section: { name: string; slug: string } | null
  status: PublicOverviewStatus
  /** `faded` or `editor`; null unless closed. A faded one reads as a quiet one ("No new reporting since"). */
  closedReason: string | null
  closedAt: string | null
  /** The founding story's publication date. */
  since: string
  lastEntryAt: string | null
  /** The newest of its last story, its current "Where this stands" (only while that is served) and an editor's Close (never a fade's day). */
  lastChange: string
  /** Its stories readers see. */
  stories: number
}

/** One of an ongoing story's newest stories, as its cards name it. */
export interface PublicOverviewRecentStory {
  slug: string
  /** AI-written. */
  title: string
  datePublished: string
  /** A turning point's kind; null for a routine story. */
  roleKind: string | null
}

/** An ongoing story as `GET /api/overviews` lists it: its head with what its cards draw (`server/src/services/overviewPublicList.ts`). */
export interface PublicOverviewListItem extends PublicOverviewHead {
  activity: OverviewActivity
  /** Its newest story's tone; null for a story without one. */
  latestTone: OverviewTone | null
  /** Its newest stories, newest first, at most six. */
  recent: PublicOverviewRecentStory[]
  /** Its newest story's AI summary (Markdown); null for a story without one. */
  latestSummary: string | null
}

/** `GET /api/overviews` (not in the OpenAPI contract): `on` while overviews are switched on, the most recently changed first; `?issue=` lists one issue's. */
export interface PublicOverviewList {
  on: boolean
  overviews: PublicOverviewListItem[]
}

/** A source "Where this stands" cites, with the story of ours it came through. */
export interface PublicOverviewSource extends ResearchedSource {
  via: PublicOverviewLink | null
}

/** One story of the timeline. */
export interface PublicOverviewEntry {
  slug: string
  title: string
  titleLabel: string | null
  /** Its published AI summary (Markdown, as its own page shows it); null for a story without one. */
  summary: string | null
  datePublished: string
  role: 'turning_point' | 'routine'
  /** A turning point's kind (`setback`, `response`, `spread` …); null for a routine story. */
  roleKind: string | null
  /** Its research Updates, newest first. */
  updates: { date: string; note: string }[]
}

/** An open ongoing story a homepage section may show (`GET /api/homepage`'s `ongoing`). */
export interface HomepageOngoing {
  slug: string
  /** AI-written. */
  title: string
  /** The homepage section (top-level issue slug). */
  section: string
  stories: number
  lastEntryAt: string | null
  /** Its newest story's tone, which the dial asks after (`ongoingShowsAt`). */
  latestTone: OverviewTone | null
  activity: OverviewActivity
  /** Its newest story; its title is AI-written. */
  latest: { slug: string; title: string; datePublished: string }
}

/** A row of a story page's compact timeline: a story of the ongoing story, marked when it began it or is the page's own. */
export interface PublicTimelineRow extends Omit<PublicOverviewEntry, 'summary' | 'updates'> {
  began: boolean
  current: boolean
}

/**
 * `GET /api/stories/:slug/timeline` (not in the OpenAPI contract): the compact timeline of the ongoing
 * story the story is in, null while there is none (`server/src/services/overviewCompact.ts`).
 */
export interface PublicStoryTimeline {
  overview: { slug: string; title: string; stories: number; since: string }
  /** The first story, the latest turns before this one, this one; oldest first. */
  rows: PublicTimelineRow[]
  /**
   * After this one: the next turn (with two or more newer stories) and the latest story, oldest first,
   * each with the stories left out before it. Absent from an answer of before 2026-12-04.
   */
  after?: (PublicTimelineRow & { skipped: number })[]
  /** Stories between the first one and this one the box leaves out. */
  hidden: number
  /** Stories published after this one. */
  later: number
}

/** `GET /api/overviews/:slug` (not in the OpenAPI contract); 404 while switched off or not public. */
export interface PublicOverview extends PublicOverviewHead {
  /** What a reader's report names (`overviewId`). */
  id: string
  /** Null while the stands are switched off (their own gate), when none is written or none of it stands today. */
  stands: { asOf: string; writtenAt: string; sentences: ResearchedCitedText[]; doing: ResearchedCitedText[] } | null
  /** Ids `S1`… in first-cited order. */
  sources: PublicOverviewSource[]
  /** Newest first. */
  entries: PublicOverviewEntry[]
  aiGenerated: { fields: string[]; models: string[]; digitalSourceType: string }
}

// --- Glossary (.context/glossary.md; site routes, not in the OpenAPI contract) ---

/** A source a glossary entry's sentences cite. */
export interface GlossarySource {
  id: string
  url: string
  title: string
  outlet: string
  date: string | null
}

/** A glossary entry as a story page shows it beside the story, and as its own page heads it. */
export interface PublicGlossaryEntry {
  slug: string
  /** AI-chosen. */
  headword: string
  /** AI-written, each checked against the sources it cites. */
  sentences: { text: string; sourceIds: string[] }[]
  sources: GlossarySource[]
  /** When it was written and checked against its sources. */
  checkedAt: string
  /** Published stories it is shown beside. */
  stories: number
  /** The public ongoing story whose timeline holds the most of those stories, when one holds enough. */
  timeline: { slug: string; title: string } | null
}

/** `GET /api/stories/:slug/glossary`: the entries shown beside the story; empty while the glossary is off. */
export interface PublicStoryGlossary {
  entries: PublicGlossaryEntry[]
}

/** `GET /api/glossary`: `on` while the glossary is switched on, its entries by headword. */
export interface PublicGlossaryList {
  on: boolean
  entries: { slug: string; headword: string; stories: number }[]
}

/** `GET /api/glossary/:slug`; 404 while switched off or not shown. */
export interface PublicGlossaryPage extends PublicGlossaryEntry {
  /** The newest stories it is shown beside. */
  storyList: { slug: string; title: string; titleLabel: string | null; datePublished: string }[]
  aiGenerated: { fields: string[]; models: string[]; digitalSourceType: string }
}

export type GlossaryEntryStatus = 'active' | 'too_few' | 'retired' | 'removed'

/** An entry in the admin's glossary list. */
export interface AdminGlossaryEntry {
  id: string
  slug: string | null
  headword: string
  aliases: string[]
  status: GlossaryEntryStatus
  sentences: { text: string; sourceIds: string[] }[]
  sources: GlossarySource[]
  /** Every drafted sentence with what the checks found. */
  drafted: { text: string; kept: boolean; problems: string[] }[]
  why: string | null
  checkedAt: string
  costUsd: number
  writerModel: string
  helps: number
  judged: number
  removedAt: string | null
}

/** `GET /api/admin/glossary`. */
export interface AdminGlossary {
  on: boolean
  entries: AdminGlossaryEntry[]
  /** Terms named and waiting for their threshold, and stories named. */
  terms: number
  storiesNamed: number
}

/** One judged story of an entry (`GET /api/admin/glossary/:id/matches`). */
export interface AdminGlossaryMatch {
  id: string
  storyId: string
  storySlug: string | null
  storyTitle: string
  verdict: 'helps' | 'passing' | 'wrong_sense'
  via: 'text' | 'named'
  judgedAt: string
  removedAt: string | null
}

export interface Feed {
  id: string
  title: string
  rssUrl: string
  url: string | null
  displayTitle: string | null
  language: string
  region: FeedRegion | null
  issueId: string
  active: boolean
  crawlIntervalHours: number
  lastCrawledAt: string | null
  lastCrawlError: string | null
  lastCrawlErrorAt: string | null
  consecutiveFailedCrawls: number
  consecutiveEmptyCrawls: number
  /** Server-computed: consecutiveEmptyCrawls has reached the configured stale threshold. */
  isStale: boolean
  lastSuccessfulCrawlAt: string | null
  lastEtag: string | null
  lastModified: string | null
  lastCrawlResult: string | null
  htmlSelector: string | null
  /** Off: the markup rule never marks this feed's articles locked. */
  paywallDetection: boolean
  /** Regex tested on an article's title; a match marks it locked. */
  paywallTitleMarker: string | null
  /** Where the crawler takes the article text: the article page, or the full text in the RSS item. */
  contentSource: FeedContentSource
  createdAt: string
  updatedAt: string
}

export type FeedContentSource = 'page' | 'rss'

/** One change of an uploaded feed changeset, as the server resolved it (`server/src/services/feedChangesetPlan.ts`). */
export interface FeedChangeResult {
  /** Position in the file's `changes`, from 0. */
  index: number
  action: 'create' | 'update' | 'delete' | null
  feedTitle: string | null
  reason: string | null
  status: 'ok' | 'noop' | 'error'
  message: string
  diff?: { field: string; from: string | number | boolean | null; to: string | number | boolean | null }[]
}

/** The answer of the changeset preview and apply endpoints (`.context/feed-management.md`, "Changesets"). */
export interface FeedChangesetReport {
  title: string | null
  results: FeedChangeResult[]
  counts: { ok: number; noop: number; error: number }
  /** Set by apply: true when written, false on its 400 when any change has an error. */
  applied?: boolean
}

export interface CrawlResult {
  feedId: string
  feedTitle: string
  newStories: number
  skipped: number
  errors: number
  errorMessage?: string
}

export interface Issue {
  id: string
  name: string
  slug: string
  description: string
  promptFactors: string
  promptAntifactors: string
  promptRatings: string
  parentId: string | null
  parent?: { id: string; name: string; slug: string } | null
  children?: Issue[]
  intro: string
  evaluationIntro: string
  evaluationCriteria: string[]
  sourceNames: string[]
  makeADifference: { label: string; url: string }[]
  minPreRating: number | null
  publishedStoryCount?: number
  createdAt: string
  updatedAt: string
}

/** The newsletter's two editions: `full`, every kind of story, and `uplifting`, Actually Uplifting (uplifting stories only). */
export type NewsletterEdition = 'full' | 'uplifting'

export interface Newsletter {
  id: string
  title: string
  content: string
  html: string
  storyIds: string[]
  selectedStoryIds: string[]
  status: 'draft' | 'published'
  edition: NewsletterEdition
  /** URL segment of the public web edition (/newsletter/<slug>), assigned on HTML build or first publish */
  slug: string | null
  /** First publication; the issue is public on the web while `status` is published */
  publishedAt: string | null
  createdAt: string
  updatedAt: string
}

/** Where a one-off note can go: the full or the Actually Uplifting newsletter, the main or the Actually Uplifting podcast */
export type OneOffNoteTarget = 'newsletter_full' | 'newsletter_uplifting' | 'podcast_full' | 'podcast_uplifting'

/** Where one place of a note stands */
export interface OneOffNotePlacement {
  target: OneOffNoteTarget
  /** waiting: nothing took it yet; taken: a draft issue or episode carries it; used: sent or published, for good */
  state: 'waiting' | 'taken' | 'used'
  usedAt: string | null
  /** The issue or episode that took it; null while waiting, or once a used one's issue was deleted */
  takenBy: { kind: 'newsletter' | 'podcast'; id: string; title: string } | null
}

/** A person's one-off note for the next issue or episode (`/api/admin/notes`) */
export interface OneOffNote {
  id: string
  body: string
  signedBy: string
  createdAt: string
  updatedAt: string
  placements: OneOffNotePlacement[]
  /** Why it can no longer be edited, or null while every place still waits */
  editRefusal: string | null
}

/** `GET /api/admin/notes`: the newest notes, and the form's limits and default sign-off */
export interface OneOffNoteList {
  notes: OneOffNote[]
  limits: { maxBodyChars: number; maxSignedByChars: number }
  defaultSignedBy: string
}

/** A note as the admin form sends it */
export interface OneOffNoteInput {
  body: string
  signedBy: string
  targets: OneOffNoteTarget[]
}

/** A waiting note, as an issue or episode page offers it */
export interface WaitingOneOffNote {
  id: string
  body: string
  signedBy: string
  createdAt: string
}

/** `GET /api/admin/newsletters/:id/note` and `/api/admin/podcasts/:id/note` */
export interface NoteOnPage {
  /** The note it carries, or null */
  note: (WaitingOneOffNote & { state: OneOffNotePlacement['state'] }) | null
  /** The waiting notes of its edition or show, oldest first */
  waiting: WaitingOneOffNote[]
  /** Why its note cannot change (published, sent, legacy), or null */
  refusal: string | null
}

/**
 * Generate Longlist's options (`POST /api/admin/newsletters/:id/assign`), each optional: when the
 * stories were found (any date replaces the weekly window), a topic, a text search, a minimum
 * relevance rating, uplifting stories only. None: the weekly longlist.
 */
export interface NewsletterLonglistOptions {
  crawledAfter?: string
  crawledBefore?: string
  /** No date limit at all (not with the dates) */
  anyDate?: boolean
  issueId?: string
  search?: string
  minRelevance?: number
  upliftingOnly?: boolean
}

/** The assign move's answer: the issue, and how many stories matched before the longlist kept the most relevant. */
export interface NewsletterLonglist extends Newsletter {
  matched: number
}

/**
 * Select Stories' options (`POST /api/admin/newsletters/:id/select`): a count per topic or a total
 * (not both; Actually Uplifting takes a total only), and a brief the AI follows. None: the weekly selection.
 */
export interface NewsletterSelectOptions {
  perTopic?: number
  total?: number
  brief?: string
}

/** `POST /api/admin/newsletters/:id/select`: the issue, and each pick replaced with newer coverage of it (reasons as in `StoryNewerCoverage`). */
export interface NewsletterSelection extends Newsletter {
  replacedWithNewer: { replacedId: string; replacedTitle: string; newerId: string; newerTitle: string; reason: 'same_event' | 'same_source' }[]
}

/**
 * Later coverage that may have overtaken a chosen story (`GET /api/admin/stories/newer-coverage`,
 * advisory): `same_event` is a story in its dedup cluster reported a day or more later,
 * `same_source` a nearly identical later headline from its own feed.
 */
export interface StoryNewerCoverage {
  storyId: string
  /** Newest first, at most three */
  newer: { id: string; title: string; publisher: string; reportedAt: string; reason: 'same_event' | 'same_source' }[]
}

/** One issue in the public newsletter archive (`GET /api/newsletters`). */
export interface PublicNewsletterIssueSummary {
  slug: string
  title: string
  edition: NewsletterEdition
  publishedAt: string
  storyCount: number
  /**
   * The AI headlines of the issue's three most relevant stories, as the issue shows them, most relevant
   * first (the email's subject and preview text rank them the same way); fewer for a smaller issue,
   * none for an issue without story headings.
   */
  topHeadlines: string[]
}

/** A run of a one-off note's paragraph: text, or a link whose text is its address */
export interface PersonNoteSpan {
  text: string
  href?: string
}

/** A one-off note a person wrote for an issue or episode, as readers get it: never AI-generated */
export interface PersonNote {
  signedBy: string
  paragraphs: PersonNoteSpan[][]
}

/** One published issue's web edition (`GET /api/newsletters/:slug`). */
export interface PublicNewsletterIssue {
  slug: string
  title: string
  edition: NewsletterEdition
  publishedAt: string
  /**
   * The issue's title with the AI headline of its most relevant story that still has a page, as the
   * email's subject gives it ("Week 42: …", led by "Actually Uplifting · " for that edition): what the
   * page is titled by. Null when none of its stories has a page.
   */
  leadLine: string | null
  /** The issue's AI label, the same wording as at the top of the email */
  aiLabel: { lead: string; text: string }
  /** The one-off note a person wrote for the issue, shown after the AI label and outside it; null when none */
  note: PersonNote | null
  /** The issue's Markdown, without the email template's machine markers */
  content: string
  stories: {
    /**
     * The `## ` heading this story has in `content`: taken from the content's story marker, so a
     * heading edited by hand or a story renamed later stays matched; for an issue generated before
     * the marker existed, the story's title
     */
    headline: string
    title: string | null
    titleLabel: string | null
    sourceTitle: string
    sourceUrl: string
    publisher: string
    /** Null when the story is no longer published */
    slug: string | null
  }[]
  aiGenerated: { fields: string[]; digitalSourceType: string }
}

export type NewsletterSendStatus = 'draft' | 'scheduled' | 'sending' | 'sent' | 'failed'

export interface NewsletterSend {
  id: string
  newsletterId: string
  plunkCampaignId: string | null
  isTest: boolean
  status: NewsletterSendStatus
  htmlContent: string
  stats: Record<string, unknown>
  errorMessage: string | null
  sentAt: string | null
  createdAt: string
  updatedAt: string
}

export interface PendingSubscription {
  id: string
  email: string
  token: string
  plunkContactId: string | null
  confirmedAt: string | null
  expiresAt: string
  createdAt: string
}


/** Production progress of an episode (forward-only); publication is the separate `status`. */
export type PodcastStage = 'legacy' | 'created' | 'selected' | 'scripted' | 'voiced' | 'ready'

/** How far a run goes: `interactive` stops after `selected` and `scripted` for a person's review. Null until chosen. */
export type PodcastMode = 'automated' | 'interactive'

/** `weekly`: this ISO week's episode, the only kind the jobs touch; `standalone`: built by hand from any published stories, published by hand only. */
export type PodcastKind = 'weekly' | 'standalone'

/** The show: `full` is Actually Relevant; `uplifting` is Actually Uplifting, made from the week's uplifting stories (weekly only). */
export type PodcastEdition = 'full' | 'uplifting'

/** A story as the episode froze it when the script was written. */
export interface PodcastEpisodeStory {
  ref: number
  id: string
  title: string
  publisher: string
  sourceUrl: string
  slug: string | null
  issue: string
}

/** The admin list's columns (no dialogue, script or show notes). */
export interface PodcastListItem {
  id: string
  title: string
  status: 'draft' | 'published'
  stage: PodcastStage
  mode: PodcastMode | null
  /** Null for legacy and standalone rows. */
  weekKey: string | null
  kind: PodcastKind
  edition: PodcastEdition
  storyIds: string[]
  attempts: number
  blockedAt: string | null
  lastError: string | null
  dryRun: boolean
  /** A process is working on the episode right now (live lease). */
  inProgress: boolean
  /** An interactive episode resting at `selected` or `scripted`, waiting for a person (no error, not blocked). */
  awaitingReview: boolean
  /** First publication; once set the episode is never regenerated, re-edited or deleted, even after an unpublish. */
  publishedAt: string | null
  createdAt: string
  updatedAt: string
}

/**
 * What the Friday automatic run does with this week's slot: `create` when the week has no episode
 * yet; otherwise the cron's own rule for the claimed episode (`finished`: nothing new this week,
 * `waiting-for-person`: an interactive episode is left to its person, `blocked`: skipped until a
 * person resumes it, `advance`: continued and finished automated).
 */
export type PodcastFridayRun = 'create' | 'finished' | 'waiting-for-person' | 'blocked' | 'advance'

/**
 * This ISO week's weekly-episode slot (UTC), read without creating a row. `fridayWindow`: `ahead`
 * before Friday, `open` while Friday's automatic run may still be going, `passed` once its hour has
 * gone by (Friday 03:00 UTC) through Sunday.
 * `automaticRunEnabled`: whether the show's generate job (generate_podcast, generate_uplifting_podcast) is switched on.
 * `showProblem`: why the show's week episode cannot be opened or run now (Actually Uplifting while it
 * is switched off, naming what it waits for); null when it can.
 */
export interface PodcastWeekSlot {
  edition: PodcastEdition
  weekKey: string
  episode: PodcastListItem | null
  fridayRun: PodcastFridayRun
  fridayWindow: 'ahead' | 'open' | 'passed'
  automaticRunEnabled: boolean
  showProblem: string | null
}

export type PodcastSpeaker = 'HOST_A' | 'HOST_B'

/** The model's dialogue as stored (the opener and sign-off are added in code, outside it). */
export interface PodcastDialogue {
  episodeTitle: string
  episodeSummary: string
  segments: {
    kind: 'intro' | 'story' | 'outro'
    storyRef: number | null
    turns: { speaker: PodcastSpeaker; text: string }[]
  }[]
}

/** A person's script edit: the stored structure echoed back with new turn text and summary. */
export type PodcastScriptEdit = Omit<PodcastDialogue, 'episodeTitle'>

export interface Podcast extends PodcastListItem {
  /** Legacy rows: the hand-voiced script. Two-speaker rows: the rendered dialogue ("HOST A: ..."). */
  script: string
  dialogue: PodcastDialogue | null
  episodeSummary: string
  showNotes: string
  episodeStories: PodcastEpisodeStory[] | null
  /** A person changed the stories or the script; selects the episode's AI line. */
  humanEdited: boolean
  /** The step running now ("Voicing", ...); null at rest. */
  activity: string | null
  /** Characters a full voicing of the current script sends to TTS; null before there is a script. */
  ttsCharsEstimate: number | null
  /** Why the episode cannot be published now (the server's own refusal, or a run in progress); null when it can, and while it is listed. */
  publishBlockedReason: string | null
  blockedReason: string | null
  failedAt: string | null
  /** TTS model that voiced the episode ("stub-silence" for a dry run) */
  ttsModelId: string | null
  /** Public CDN URLs of the MP3 and the VTT transcript, set at `ready` */
  audioUrl: string | null
  transcriptUrl: string | null
  audioBytes: number | null
  durationSec: number | null
  readyAt: string | null
  /** Last takedown; the automatic publish job never republishes such an episode. */
  unpublishedAt: string | null
  /** TTS characters spent on this episode, every re-voice included */
  ttsChars: number
}

/**
 * TTS characters reserved this UTC month against the monthly cap, and the size of a typical episode
 * (the length the script prompt aims at) and of the largest valid one, for the cost confirmation
 * before a run that writes and voices an episode not scripted yet.
 */
export interface PodcastUsage {
  monthToDateChars: number
  monthlyCap: number
  typicalEpisodeChars: number
  maxEpisodeChars: number
}

/** A story of the week's pool, as the story picker lists it. */
export interface PodcastPoolStory {
  id: string
  title: string
  publisher: string
  sourceUrl: string
  slug: string | null
  issue: string
  relevance: number | null
  /** One of the episode's current stories. */
  selected: boolean
}

export interface PodcastStoryPool {
  stories: PodcastPoolStory[]
  minStories: number
  maxStories: number
}

/** A published story as a standalone episode's story finder lists it (search results and suggestions). */
export interface PodcastStoryCandidate {
  id: string
  title: string
  publisher: string
  sourceUrl: string
  slug: string | null
  issue: string
  relevance: number | null
  dateCrawled: string
}

/** One page of the story finder's results, with the episode's story limits. */
export interface PodcastStorySearchResult extends PaginatedResponse<PodcastStoryCandidate> {
  minStories: number
  maxStories: number
}

/** The story finder's filters: when the story was found (ISO datetimes), its issue, a text search. */
export interface PodcastStoryFilters {
  crawledAfter?: string
  crawledBefore?: string
  issueId?: string
  search?: string
}

/** An episode a process is working on right now (`GET /api/admin/podcasts/active`). */
export interface ActivePodcastRun {
  id: string
  title: string
  stage: PodcastStage
  mode: PodcastMode | null
  activity: string | null
  /** While voicing: chunks stored so far, and the episode's total. */
  chunksDone: number | null
  chunksTotal: number | null
}

/** A published episode on the public podcast page (`GET /api/podcast`). */
export interface PublicPodcastEpisode {
  id: string
  title: string
  /** The show the episode belongs to; its transcript page links that show. */
  edition: PodcastEdition
  /** Disclosure line: written and voiced by AI, and whether a person edited it. */
  aiLine: string
  summary: string
  /** The one-off note a person wrote for the episode's show notes (never spoken); null when none */
  note: PersonNote | null
  publishedAt: string
  durationSec: number | null
  audioUrl: string
  audioBytes: number
  transcriptUrl: string | null
  stories: { title: string; publisher: string; sourceUrl: string; slug: string | null }[]
  aiGenerated: { fields: string[]; digitalSourceType: string }
}

/** One part of a published episode's conversation, as spoken: under the story it is about, if any. */
export interface PublicPodcastTranscriptSegment {
  /** Null for the opener, intro, outro and sign-off. */
  story: { title: string; publisher: string; sourceUrl: string; slug: string | null } | null
  /** Each turn under its generic AI host's name, audio tags left out. */
  turns: { speaker: 'Host A' | 'Host B'; text: string }[]
}

/** `GET /api/podcast/episodes/:id`: one published episode with its readable transcript. */
export interface PublicPodcastEpisodeDetail extends PublicPodcastEpisode {
  transcript: PublicPodcastTranscriptSegment[]
}

/** `GET /api/podcast[?edition=uplifting]`: the show and its published episodes, newest first. */
export interface PublicPodcastResponse {
  show: {
    title: string
    description: string
    feedUrl: string
    artworkUrl: string
    listenLinks: { name: string; url: string }[]
  }
  episodes: PublicPodcastEpisode[]
  /** Whether Actually Uplifting is public; the pages link it only then. */
  upliftingShowOpen: boolean
}

/**
 * `GET /api/stories/:slug/appearances`: the first published newsletter issue and podcast episode
 * that carried the story, each as its own public list serves it (the issue without its headlines);
 * null where none did.
 */
export interface PublicStoryAppearances {
  newsletterIssue: Omit<PublicNewsletterIssueSummary, 'topHeadlines'> | null
  podcastEpisode: PublicPodcastEpisode | null
}

/** A saved script edit: the episode and the style warnings (segues, outro sign-off) the person may keep. */
export interface PodcastScriptSaveResult {
  podcast: Podcast
  warnings: string[]
}

export type BlueskyPostStatus = 'draft' | 'published' | 'failed'

export interface BlueskyPost {
  id: string
  storyId: string
  postText: string
  postUri: string | null
  postCid: string | null
  status: BlueskyPostStatus
  error: string | null
  publishedAt: string | null
  likeCount: number
  repostCount: number
  replyCount: number
  quoteCount: number
  metricsUpdatedAt: string | null
  createdAt: string
  updatedAt: string
  story?: Story
  pickReasoning?: string
}

/** A single item in the merged Bluesky feed (API + DB cross-reference). */
export interface BlueskyFeedItem {
  uri: string
  cid: string
  text: string
  createdAt: string
  indexedAt: string
  likeCount: number
  repostCount: number
  replyCount: number
  quoteCount: number
  isRepost: boolean
  embed?: {
    uri?: string
    title?: string
    description?: string
    thumbUrl?: string
  }
  trackedPostId: string | null
  storyTitle: string | null
  storySlug: string | null
  issueName: string | null
  dbStatus: BlueskyPostStatus | null
}

/** A draft/failed DB-only post not yet on Bluesky. */
export interface BlueskyDbOnlyPost {
  id: string
  postText: string
  status: string
  error: string | null
  createdAt: string
  storyTitle: string | null
  storySlug: string | null
  issueName: string | null
}

export interface BlueskyFeedResponse {
  feed: BlueskyFeedItem[]
  cursor?: string
  dbOnlyPosts: BlueskyDbOnlyPost[]
}

// --- Mastodon Types ---

export type MastodonPostStatus = 'draft' | 'published' | 'failed'

export interface MastodonPost {
  id: string
  storyId: string
  postText: string
  statusId: string | null
  statusUrl: string | null
  status: MastodonPostStatus
  error: string | null
  publishedAt: string | null
  favouriteCount: number
  boostCount: number
  replyCount: number
  metricsUpdatedAt: string | null
  createdAt: string
  updatedAt: string
  story?: Story
  pickReasoning?: string
}

/** A single item in the merged Mastodon feed (API + DB cross-reference). */
export interface MastodonFeedItem {
  id: string
  url: string
  text: string
  createdAt: string
  favouriteCount: number
  boostCount: number
  replyCount: number
  isReblog: boolean
  trackedPostId: string | null
  storyTitle: string | null
  storySlug: string | null
  issueName: string | null
  dbStatus: MastodonPostStatus | null
}

/** A draft/failed DB-only post not yet on Mastodon. */
export interface MastodonDbOnlyPost {
  id: string
  postText: string
  status: string
  error: string | null
  createdAt: string
  storyTitle: string | null
  storySlug: string | null
  issueName: string | null
}

export interface MastodonFeedResponse {
  feed: MastodonFeedItem[]
  nextMaxId?: string
  dbOnlyPosts: MastodonDbOnlyPost[]
}

export interface StoryCluster {
  id: string
  primaryStoryId: string | null
  primaryStory?: { id: string; title: string | null; sourceTitle: string } | null
  stories: { id: string; title: string | null; sourceTitle: string; status: StoryStatus; relevance: number | null }[]
  _count: { stories: number }
  createdAt: string
  updatedAt: string
}

export interface ClusterStorySearchResult {
  id: string
  title: string | null
  sourceTitle: string
  status: StoryStatus
  relevance: number | null
  clusterId: string | null
}

export interface JobRun {
  id: string
  jobName: JobName
  lastStartedAt: string | null
  /** Last finished run, success or failure. */
  lastCompletedAt: string | null
  /** Last run that finished without an error. */
  lastSucceededAt: string | null
  lastError: string | null
  enabled: boolean
  /** A run is under way in any server process (in memory, or a live job lease). */
  running: boolean
  cronExpression: string
  /** IANA zone the cron expression is read in; null for the server's own clock. */
  timeZone: string | null
  /** What the job does and its rules that are not obvious, shown behind its info icon; null for a job without one. */
  note: string | null
  /** A state the owner must notice now (e.g. research switched off), shown under the job's name; null when there is none. */
  warning: string | null
  /** Model calls go at OpenAI's flex price (half), falling back to standard when OpenAI is busy. */
  flex: boolean
  /** The job makes model calls, so its Flex switch matters. */
  usesModels: boolean
  /** A chain's step: the chain waits for a person after it (mode Review). */
  pauseForReview: boolean
  /** A chain's step: the chain holds before it until this time of day, "HH:MM" UTC; null for no hold. */
  notBefore: string | null
  /** A chain: calls go at standard price once this many hours have passed since each run started; null for no cut-off. */
  flexHours: number | null
  /**
   * A chain: the step it is in ('running'), goes on from after a review ('review'), is held at until
   * `resumeAt` ('waiting'), or stopped at ('failed').
   */
  resumeStep: JobName | null
  resumeReason: 'running' | 'review' | 'waiting' | 'failed' | null
  resumeAt: string | null
  /** A chain waiting for review, held at a step or stopped at a step can be continued from the Jobs page. */
  canContinue: boolean
  /** The chain this job is a step of; null for a job that runs on its own schedule. */
  chain: JobName | null
  /** A chain's steps in the order they run; null for every other job. */
  steps: JobName[] | null
  /** What the last finished run spent; null before the first such run, or after an interrupted one. */
  lastRunUsage: JobRunUsage | null
  /** What the last finished run did, in a few words ("12 new stories", "nothing to do"); null when it did not say. */
  lastRunSummary: string | null
  createdAt: string
  updatedAt: string
}

/** What one job run spent on paid services (a chain's run includes its steps'). */
export interface JobRunUsage {
  /** Model and embedding calls answered. */
  calls: number
  /** Calls answered at flex price. */
  flexCalls: number
  /** Calls asked at flex that OpenAI refused as busy until they were sent at standard price. */
  flexFallbacks: number
  inputTokens: number
  cachedTokens: number
  /** Input tokens written to the prompt cache, priced at the write price; absent on runs recorded before 2026-11-18. */
  cacheWriteTokens?: number
  outputTokens: number
  /** USD at the price each call was billed at, plus other paid services. */
  costUsd: number
  /** USD the same calls would have cost at standard price, plus other paid services. */
  standardCostUsd: number
  /** Calls to a model without a price on record, left out of the sums. */
  unpricedCalls: number
  /** Other paid services (web searches), part of both sums. */
  otherUsd: number
  /** Web search credits behind `otherUsd`. */
  searchCredits: number
  /** Items the run's own checks judged, and how many failed: the step's own, not added to its chain's. */
  itemsChecked: number
  itemsFailed: number
}

// --- Spending (the admin Dashboard's overview; server/src/services/spending.ts) ---

/** Whose spend a row shows: a job, research started by an editor (which runs outside any job), or the total. */
export type SpendScope = JobName | 'editor_research' | 'all'

export interface SpendTotals {
  /** Model calls: the total less the web searches. */
  aiUsd: number
  searchUsd: number
  totalUsd: number
}

export interface SpendingRow {
  scope: SpendScope
  thisMonth: SpendTotals
  /** This month's total at the pace so far: spend × days in the month ÷ days so far. */
  paceUsd: number
  /** The totals of the month before and of the one before that. */
  previousUsd: [number, number]
  /** The monthly warning level in whole USD; null for none. */
  levelUsd: number | null
  /** The level is passed, or the month is heading past it at this pace (from the 8th on); null otherwise. */
  warning: 'passed' | 'on_pace' | null
}

/** A chain's steps in its order, or (`chain` null) the jobs on their own schedules and research started by an editor. */
export interface SpendingGroup {
  chain: JobName | null
  rows: SpendingRow[]
}

/** GET /api/admin/spending: this UTC month so far and the two before it. */
export interface SpendingOverview {
  /** `YYYY-MM`. */
  month: string
  /** The month before and the one before that, `YYYY-MM`. */
  previousMonths: [string, string]
  /** Today's day of the UTC month, and its number of days. */
  day: number
  daysInMonth: number
  groups: SpendingGroup[]
  total: SpendingRow
  /** The podcast's voices, on the ElevenLabs plan rather than billed per use: characters used this month and the monthly cap. */
  voices: { usedChars: number; capChars: number }
}

// --- API usage (the admin's "API usage" page; server/src/services/apiUsage.ts) ---

/** One UTC day's outside calls of the public API and widget views. */
export interface ApiUsageDayRow {
  /** `YYYY-MM-DD`. */
  day: string
  requests: number
  /** Of these, the ones the rate limit refused. */
  limited: number
  widgetViews: number
  /** How many addresses the API calls came from, at least; 0 when none is known. */
  addresses: number
  /** The address with the most calls that day: how many, at least, and by which program. */
  busiest: { requests: number; program: string } | null
}

/** GET /api/admin/api-usage: the newest day first, the rest most-used first. */
export interface ApiUsageOverview {
  days: ApiUsageDayRow[]
  /** By calling site (`direct` for none) and program. */
  callers: { caller: string; program: string; requests: number; limited: number }[]
  routes: { route: string; requests: number }[]
  widgetSites: { site: string; views: number }[]
}

// --- Query/filter types ---

export interface StoryFilters {
  status?: StoryStatus | 'all'
  issueId?: string
  feedId?: string
  crawledAfter?: string
  crawledBefore?: string
  ratingMin?: number
  ratingMax?: number
  rating?: string
  emotionTag?: EmotionTag
  accessTier?: 'locked' | 'metered'
  /** Title, source title or summary contains it, ignoring case */
  search?: string
  sort?: StorySort
  page?: number
  pageSize?: number
}

export type StorySort =
  | 'rating_asc'
  | 'rating_desc'
  | 'date_asc'
  | 'date_desc'
  | 'title_asc'
  | 'title_desc'

export interface LifetimeMonthRow {
  /** YYYY-MM, by crawl date */
  month: string
  crawled: number
  screened: number
  assessed: number
  published: number
  /** Of `crawled`, deleted by the monthly cleanup */
  archived: number
}

/** One feed or issue in the lifetime totals */
export interface LifetimeGroupRow {
  id: string
  name: string
  crawled: number
  published: number
  archived: number
  avgRelevancePre: number | null
  /** Stories with a screening rating of 7 or more */
  highPre: number
}

/** GET /api/admin/stories/lifetime-stats: live stories plus those the monthly cleanup deleted. */
/** One window of GET /api/admin/stories/recent-stats: stories crawled in the last `days` days, and stories published in them. */
export interface RecentStoryWindow {
  days: number
  crawled: number
  /** Of `crawled`, screened (a pre-rating) and fully assessed (a rating) */
  screened: number
  assessed: number
  /** Published in the window, whenever crawled */
  published: number
}

export interface LifetimeStoryStats {
  total: number
  archived: number
  byStatus: Record<string, number>
  /** Keys "1".."10", or "none" for never rated */
  byRelevancePre: Record<string, number>
  byRelevance: Record<string, number>
  /** Newest month first */
  byMonth: LifetimeMonthRow[]
  /** Most crawled first */
  byFeed: LifetimeGroupRow[]
  byIssue: LifetimeGroupRow[]
}

export interface PaginatedResponse<T> {
  data: T[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

// --- Story research types (admin only; server/src/services/researchRuns.ts) ---

/** This UTC month's research spend against the cap, and whether a run may start now. */
export interface ResearchUsage {
  /** Key present and every step's model priced. */
  enabled: boolean
  /** Why a run would be refused now (switched off, unpriced model, cap reached), or null. */
  refusal: string | null
  /**
   * Why no run can be applied now (research switched off: `TAVILY_API_KEY` unset), or null.
   * Reverting is never refused for it.
   */
  applyRefusal: string | null
  monthToDateUsd: number
  monthlyCapUsd: number
  /** What each run reserves when it starts. */
  reservationUsd: number
  /**
   * This UTC month's runs that fell back to today's format, by category; `unrecorded` for runs stored
   * before categories were (2026-11-12). Absent from an older backend.
   */
  fallbacksThisMonth?: Record<ResearchFallbackCategory | 'unrecorded', number>
}

/**
 * Why a run fell back to today's format (server: `FallbackCategory` in services/researchChecks.ts),
 * recorded for evaluation only: no other report survived the filter; others did but none was kept
 * as reporting the story; the draft failed the checks after the rewrite; anything else.
 */
export type ResearchFallbackCategory = 'no_other_coverage' | 'not_confirmed' | 'draft_failed_check' | 'technical'

/**
 * What became of one story of a bulk "Use researched versions" (server: `BulkApplyOutcome` in
 * services/researchApplyBatch.ts): its newest run applied; skipped, with why (a run research found
 * `stale` or `contradicted` among them: in bulk it is never overruled); or failed on an unexpected
 * error, named by the error's name only.
 */
export type ResearchBulkApplyOutcome =
  | { storyId: string; outcome: 'applied'; runId: string }
  | { storyId: string; outcome: 'skipped' | 'failed'; reason: string }

/** `rewrite`: a repair round since 2026-11-13 (before, the one rewrite of the whole draft). `derive`: a title, summary or blurb written again from the kept story. */
export type ResearchStep = 'confirm' | 'queries' | 'extract' | 'earlier' | 'write' | 'fact-check' | 'rewrite' | 'derive'
export type ResearchCallOutcome = 'ok' | 'parse_failure' | 'empty' | 'truncated' | 'error' | 'skipped'

export interface ResearchTokenUsage {
  input: number
  cached: number
  /** Input tokens written to the prompt cache; absent on calls recorded before 2026-11-18. */
  cacheWrite?: number
  /** Reasoning tokens included. */
  output: number
  reasoning: number
}

export interface ResearchStepCall {
  step: ResearchStep
  outcome: ResearchCallOutcome
  usage: ResearchTokenUsage
  costUsd: number
  model: string
}

export interface ResearchFact {
  /** `S2F3`: source 2, fact 3; `E1F2` for our own earlier stories. */
  id: string
  statement: string
  supportingSentence: string
  measures: string
  /** The supporting sentence occurs in the source text. */
  found: boolean
}

export interface ResearchVoice {
  name: string
  role: string
  stance: string
  quote: string
}

export interface ResearchSource {
  /** `S0` is the original article. */
  id: string
  origin: 'original' | 'cluster' | 'neighbour' | 'search'
  url: string
  title: string
  outlet: string
  date: string | null
  favicon: string | null
  usedRawContent: boolean
  kind: 'news-report' | 'analysis' | 'opinion' | 'press-release' | 'official-body' | 'other'
  country: string
  relation: 'same-development' | 'background' | 'off-topic'
  facts: ResearchFact[]
  voices: ResearchVoice[]
}

export interface ResearchEarlier {
  /** `E1`: our own earlier story. */
  id: string
  storyId: string
  slug: string | null
  title: string
  date: string
  relation: 'earlier-development' | 'background' | 'unrelated'
  facts: ResearchFact[]
}

export interface ResearchCitedText {
  text: string
  factIds: string[]
}

/** The draft the write step returned, as its schema shapes it. */
export interface ResearchDraft {
  titleLabel: string
  title: string
  /** One cited text per paragraph; a run stored before 2026-11-13 has a list of cited sentences per paragraph. */
  story: (ResearchCitedText | { sentences: ResearchCitedText[] })[]
  summary: string
  whyThisMatters: ResearchCitedText[]
  caveats: ResearchCitedText[]
  quote: string
  quoteAttribution: string
  quoteSourceId: string
  marketingBlurb: string
  /** The tag the write step gave the text it wrote, recorded only: the story keeps its own (owner decision 2026-11-30); absent on runs stored before 2026-11-14. */
  emotionTag?: EmotionTag
  relevanceCalculation: string[]
  rating: number
  oldNews: { isOld: boolean; firstHappened: string }
  contradicted: { isContradicted: boolean; factIds: string[] }
}

/** `research-rating` is recorded for evaluation only: it rejects nothing, and the story keeps its own rating. */
export type ResearchVerdict =
  | { kind: 'keep' }
  | { kind: 'research-rating'; rating: number }
  | { kind: 'stale'; firstHappened: string }
  | { kind: 'contradicted'; factIds: string[] }
  /** `category`: absent on a run stored before categories were (2026-11-12). */
  | { kind: 'fallback'; reason: string; category?: ResearchFallbackCategory }

/** A problem a check found in a draft (server: `CitationProblem`); the cause fields are absent on runs stored before 2026-11-13. */
export interface ResearchProblem {
  /** `Title`, `Story paragraph 2`, `Caveat 1` …; `Story paragraph 1, sentence 2` on older runs. */
  label: string
  text: string
  problem: string
  /** The fact check judged the claim the main development; it ends the run only on `Title`, `Story paragraph 1`, `Summary` or `Blurb`, and is recorded only on any other item. */
  key?: boolean
  /** `fact`: a claim its cited facts don't state. `copying`: wording too close to a source's. */
  kind?: 'fact' | 'copying'
  /** `code`: the deterministic checks. `judge`: the fact-check model. */
  by?: 'code' | 'judge'
  sourceId?: string
  /** The code's copying check: the run is shared with the source's own wording or with a fact's statement. */
  against?: 'wording' | 'statement'
  /** The judge's copying: the source sentence, quote or title the item renders closely. */
  copiedSentence?: string
}

/** One pass of the checks: what it found, each item's longest run of words shared with each source, per kind, the items the fact check gave no verdict for, and the numbers the code did not find in an item's facts. */
export interface ResearchCheckPass {
  problems: ResearchProblem[]
  longestRuns: { label: string; sourceId: string; against: 'wording' | 'statement'; words: number }[]
  unjudged: string[]
  /** Hints the fact check judged, never problems by themselves (ADR-0057); absent on runs stored before them. */
  numberHints?: { label: string; numbers: string[] }[]
  /** A repair pass: the items it checked again. Absent on a first pass, which checks every item, and on runs stored before repair rounds. */
  rechecked?: string[]
}

/** A run's stored result: what the research found, the model of each step and the prices it ran at. */
export interface ResearchResult {
  storyId: string
  calls: ResearchStepCall[]
  credits: number
  searches: { query: string; language: string; results: number; credits: number; cached: boolean }[]
  candidates: number
  drops: Partial<Record<string, number>>
  sources: ResearchSource[]
  earlier: ResearchEarlier[]
  /** The last draft written, also when it failed the check. */
  draft: ResearchDraft | null
  /** Whether a repair was asked for (a repair round's or the derived fields' call ran, whatever it answered); before ADR-0058, the whole-draft rewrite. */
  rewritten: boolean
  /** What the last check of each item found: in a kept draft, the paragraphs and bullets dropped from it. */
  problems: ResearchProblem[]
  /** One per check pass: the first draft's, then each repair round's (two after the old whole-draft rewrite); absent on runs stored before 2026-11-13. */
  checks?: ResearchCheckPass[]
  /** The item a `draft_failed_check` fallback failed on; absent on runs stored before 2026-11-13. */
  failedOn?: string | null
  support: { facts: number; found: number }
  /** Whether publishers' AI opt-outs were checked. */
  optOutChecked: boolean
  verdict: ResearchVerdict
  /** Each step's model; a run stored before a step existed has none for it (`derive`, 2026-11-13). */
  models: Partial<Record<ResearchStep, string>>
  prices: {
    /** `cacheWrite` absent on runs stored before 2026-11-18. */
    models: Record<string, { input: number; cached: number; cacheWrite?: number; output: number }>
    cacheWriteFactor: number
    tavilyUsdPerCredit: number
  }
}

export interface ResearchCostLine {
  calls: number
  usage: ResearchTokenUsage
  usd: number
  models: string[]
}

export interface ResearchRunCost {
  /** Steps that made a call, in step order. */
  steps: ({ step: ResearchStep } & ResearchCostLine)[]
  model: ResearchCostLine
  tavily: { credits: number; usd: number }
  totalUsd: number
}

export interface ResearchRun {
  id: string
  storyId: string | null
  status: 'running' | 'completed' | 'failed'
  /** Who started it: an editor's Research button, or the research_stories job. */
  trigger: 'editor' | 'pipeline'
  verdict: ResearchVerdict['kind'] | null
  /**
   * The reservation until the result is stored, then the measured cost; a run that failed before its
   * result was stored keeps its reservation, one that failed after keeps the measured cost.
   */
  costUsd: number
  tavilyCredits: number
  error: string | null
  startedAt: string
  finishedAt: string | null
  result: ResearchResult | null
  cost: ResearchRunCost | null
}

// --- Research passes, admin (a hand-written mirror of server/src/services/researchPassViews.ts; .context/research-passes.md) ---

/** `GET /api/admin/research-passes/usage`: this UTC month's spend under the one cap research runs share, and whether a pass may start. */
export interface PassUsage {
  /** Every research run and pass started this month, running reservations included. */
  spentUsd: number
  capUsd: number
  /** What a first and a later pass reserve when they start. */
  firstPassUsd: number
  laterPassUsd: number
  /** Why no editor's pass can start now, whatever the story; null while one can. */
  refusal: string | null
  /** The step is switched on (its eval gate open and its job enabled): only then does the admin offer "Research again" in place of Research and Gather context. */
  on: boolean
}

export type PassOutcome =
  | 'written'
  | 'stale'
  | 'contradicted'
  | 'research-rating'
  | 'fallback'
  | 'budget'
  | 'technical'
  | 'updated'
  | 'unchanged'
  | 'update_failed'

/** How a later pass judged one section of the article, and what code made of it (server: `SectionJudgment`). */
export interface PassSectionJudgment {
  label: string
  verdict: 'unchanged' | 'wrong' | 'substantially_different' | null
  factIds: string[]
  reason: string
  /** `unfounded`: flagged without a fact found since, so left as it was. `follows-opening`: the title, summary or blurb taken up with a rewritten opening. */
  outcome: 'unchanged' | 'rewrite' | 'demoted-fact' | 'unfounded' | 'follows-opening'
  founding: string[]
}

/** A later pass's article step (server: `UpdateRecord` in services/researchPassLater.ts). */
export interface PassUpdateRecord {
  calls: { step: string; outcome: string; costUsd: number; model: string }[]
  judgments: PassSectionJudgment[]
  demoted: { ref: string; contradictedBy: string[]; reason: string }[]
  superseded: { ref: string; by: string[] }[]
  checks: ResearchCheckPass[]
  problems: ResearchProblem[]
  failedOn: string | null
  note: { text: string; fallback: boolean; problems: string[]; checked: number; copied: number; unsupported?: number } | null
  error: string | null
}

/** What a pass did (`research_passes.record`): the article's steps as research records them, the cards' as context does, and a later pass's judgments. */
export interface PassRecord {
  research: Omit<ResearchResult, 'models' | 'prices'>
  context: Partial<ContextRunRecord>
  /** `gated`: not built while the card gate was closed (server: `CardsOutcome`). */
  cards: 'written' | 'none' | 'failed' | 'budget' | 'kept' | 'gated'
  cardsError: string | null
  /** Coverage queries not searched: an earlier pass made them. */
  skippedQueries: string[]
  /** The coverage plan the pass used, which the next pass reads, and why each step was reused or asked (server: `PlanRecord`). Absent on a pass from before plans were kept. */
  plan?: {
    confirm: { key: string; answer: number[] } | null
    queries: { key: string; answer: { query: string; language: string }[] } | null
    use: Partial<Record<'confirm' | 'queries', 'reused' | 'first pass' | 'no stored plan' | 'changed' | 'no neighbours'>>
  }
  /** Null on a first pass. */
  update: PassUpdateRecord | null
  /** The background step (server: `BackgroundRecord`); null when the pass made no version, absent before 2026-12-03. */
  background?: PassBackgroundRecord | null
}

/** What a pass's background step did: every sentence drafted, with the problems that dropped it. */
export interface PassBackgroundRecord {
  /** `failed`: a later pass's update keeps the version before's background; `off`: the step is switched off in code. */
  outcome: 'written' | 'none' | 'failed' | 'budget' | 'off'
  promptVersion: string | null
  drafted: { item: number; subject: string; kind: 'term' | 'baseline' | 'precedent'; text: string; factIds: string[]; problems: string[] }[]
  error: string | null
}

/** One research pass of a story, as the admin lists it (server: `PassView`). */
export interface ResearchPass {
  id: string
  /** 1… per story. */
  number: number
  trigger: 'editor' | 'pipeline'
  kind: 'first' | 'later'
  status: 'running' | 'completed' | 'skipped' | 'failed'
  outcome: PassOutcome | null
  verdict: ResearchVerdict['kind'] | null
  /** The reservation while running, then what the pass cost. */
  costUsd: number
  modelUsd: number
  tavilyCredits: number
  error: string | null
  startedAt: string
  finishedAt: string | null
  /** The article version it produced, or null. */
  versionId: string | null
  /** As stored: null while running, partial on a pass that ended early. */
  record: Partial<PassRecord> | null
  /** Every call it made, each under its pass step's name (server: `passCalls`), so research's and the cards' steps of one name stay apart. */
  calls: { step: string; model: string; costUsd: number }[]
  /** The problems its final drafts kept (server: `passProblems`). */
  problems: ResearchProblem[]
}

/** One section a version changed against the one before: `from` is where it was, `section` where it is now. */
export interface ArticleVersionChange {
  section: string
  from: string
  before: ResearchedCitedText | null
  /** Null for a section the version removed. */
  after: ResearchedCitedText | null
}

export interface ArticleVersionView {
  id: string
  number: number
  /** `legacy`: imported from the story's research before passes. */
  kind: 'first' | 'update' | 'legacy'
  /** `reverted`: undone, or taken back by "Revert to single-source" or a re-assess; its Update is off the page. */
  status: 'current' | 'superseded' | 'reverted'
  passId: string | null
  title: string | null
  createdAt: string
  research: ResearchedStory
  changes: ArticleVersionChange[]
  /** The Update note readers see; null on a version that made no Update. */
  note: ResearchedCitedText | null
}

export interface PoolSourceView {
  id: string
  /** `S0` the original, `S1`… pages, `E1`… our earlier stories. */
  ref: string
  origin: 'original' | 'cluster' | 'neighbour' | 'search' | 'earlier'
  url: string
  outlet: string
  title: string
  date: string | null
  kind: string
  /** The pass that added it; null for a source imported from the story's research before passes. */
  firstPassId: string | null
}

export interface PoolFactView {
  id: string
  ref: string
  sourceRef: string
  supportingSentence: string
  statement: string
  slot: ContextSlot | null
  verdict: 'supported' | 'rejected' | 'unjudged'
  verdictProblem: string | null
  checkedBy: { model: string; promptVersion: string; passId: string | null } | null
  /** `demoted`: shown and offered no more. */
  status: 'unreviewed' | 'reviewed' | 'demoted'
  firstPassId: string | null
  drop: { passId: string | null; reason: 'contradicted' | 'editor'; contradictedBy: string[] } | null
}

export interface PoolSearchView {
  kind: 'coverage' | 'gap'
  slot: string | null
  angle: string | null
  query: string
  credits: number
  results: number
  cached: boolean
  /** Null for a search a legacy run made. */
  passId: string | null
}

/** A story's evidence pool: what every pass searched, read and checked once. */
export interface EvidencePool {
  sources: PoolSourceView[]
  facts: PoolFactView[]
  searches: PoolSearchView[]
  /** Pages read and left out. */
  dropped: { url: string; reason: string; passId: string | null }[]
}

/** `GET /api/admin/research-passes/stories/:storyId`. */
export interface StoryPasses {
  /** Newest first. */
  passes: ResearchPass[]
  /** Newest first, reverted ones included. */
  versions: ArticleVersionView[]
  pool: EvidencePool
  /** The story's research runs from before passes, read-only. */
  legacyRuns: ResearchRun[]
}

// --- Story context, admin (a hand-written mirror of server/src/services/storyContextAdmin.ts and storyContextPipeline.ts) ---

export type ContextSlot = ContextBoxType

/** What a context run did (`story_context_runs.result`), for "What the run did". */
export interface ContextRunRecord {
  slots: { slot: ContextSlot; needed: boolean; covered: 'yes' | 'partly' | 'no' }[]
  /** The story's own sentence that reports the response, when the gap list found one in it. */
  responseInStory: string | null
  /** The `response` search was added from the title, the gap list having listed none. */
  responseFallback: boolean
  searches: {
    slot: ContextSlot
    wanted: string
    query: string
    /** A `response` search's angle; absent on the other slots' and on older records. */
    angle?: 'action' | 'elsewhere'
    recent: boolean
    cached: boolean
    credits: number
    results: number
    kept: string[]
  }[]
  /** Searches not made because an earlier run of the story made them; absent on records from before 2026-11-17. */
  skippedSearches?: { slot: ContextSlot; query: string }[]
  /** `read`: a page an earlier run of the story already read. */
  sourceDrops: { url: string; search: number; reason: 'opt-out' | 'blocklist' | 'known' | 'read' | 'empty' | 'per-query' | 'cap' }[]
  extractionDrops: { url: string; reason: string }[]
  /** `research`: research facts structured this run; `carried`: facts taken over from the story's earlier runs (absent on older records). */
  facts: { research: number; leftOut: number; search: number; reused: number; carried?: number; supported: number; rejected: number; unjudged: number }
  /** Each fact the check rejected or left unjudged, with its problem. */
  droppedFacts: { ref: string; text: string; verdict: 'rejected' | 'unjudged'; problem: string | null }[]
  /** Each figure the figure check removed because its source does not give it (the fact stays); absent on records from before 2026-11-24. */
  removedFigures?: { ref: string; figure: string; counted: string; answer: 'computed' | 'other-thing' | 'not-stated' | 'no-answer' }[]
  /** Each credit and place the record check blanked because its source does not state it (the fact stays); absent on records from before 2026-11-29. */
  blankedFields?: {
    ref: string
    field: 'credited' | 'place'
    value: string
    answer: 'actor' | 'own-voice' | 'other-place' | 'not-a-place' | 'not-stated' | 'no-answer'
  }[]
  boxDrops: { label: string; cause: 'structure' | 'expired' | 'undrawn' | 'check' | 'unjudged' | 'copying' | 'empty'; problem?: string }[]
  numberHints: { label: string; numbers: string[] }[]
  /** `response` was searched for, the story does not report it, and nothing supported answers it: no card says so. */
  responseNotFound: boolean
  tally: { checked: number; failed: number }
  calls: { step: string; outcome: string; costUsd: number; model: string }[]
  optOutChecked: boolean
}

export interface ContextAdminRun {
  id: string
  status: 'running' | 'completed' | 'skipped' | 'failed'
  outcome: 'built' | 'none-kept' | 'no-research' | 'technical' | null
  startedAt: string
  finishedAt: string | null
  costUsd: number
  modelUsd: number
  searchUsd: number
  tavilyCredits: number
  boxes: number
  error: string | null
  /** As stored: absent parts on a run that ended early. */
  result: Partial<ContextRunRecord> | null
}

export interface ContextAdminBox {
  id: string
  type: ContextBoxType
  heading: string
  teaser: string
  status: 'unreviewed' | 'reviewed' | 'demoted'
  /** Demoted: readers don't see it. */
  hidden: boolean
  /**
   * Where the page shows it now: `P<n>`, `W<n>` or `section`. A box the page does not serve (hidden,
   * or nothing in it still shown) has its stored place, or `section`.
   */
  place: string
  /** As stored: the write call's choice or the editor's, null for the section. */
  storedPlace: string | null
  placeByEditor: boolean
  sources: { outlet: string; url: string }[]
  asOf: string | null
  position: number
}

export interface ContextAdminPlace {
  /** `P<n>`, `W<n>` or `section`. */
  place: string
  /** 'Paragraph 1', 'Why This Matters 1', 'More context'. */
  label: string
  /** The paragraph's or point's start; empty for the section. */
  text: string
}

/** `GET /api/admin/stories/:id/context`. */
export interface StoryContextAdmin {
  /** The newest run; null while the story has none, and the section then shows only "Gather context" for an eligible story. */
  run: ContextAdminRun | null
  /** The research pass that wrote the boxes; null (or absent, from an older server) while they are a context run's. */
  pass?: { id: string; number: number; writtenAt: string } | null
  /**
   * Why readers see none of these boxes, whatever each one's status: a research pass's while the card
   * gate is closed. Null (or absent, from an older server) when readers see every box not hidden.
   */
  hiddenFromReaders?: string | null
  /** The boxes the page reads, hidden ones included, in order: the newest pass's, else the newest run's that wrote any. */
  boxes: ContextAdminBox[]
  places: ContextAdminPlace[]
  placement: 'model' | 'random' | 'section'
  /**
   * Whether an editor can gather the story's context: `eligible` (published, with a research run that
   * holds facts), and why the action is closed now, or null. Absent from a server without it.
   */
  gather?: { eligible: boolean; refusal: string | null }
}

/** `POST /api/admin/stories/:id/context/run`: the one-story task to poll, and the run it claimed. */
export interface ContextRunStarted {
  taskId: string
  runId: string
}

// --- Background task types ---

/**
 * `research`: research runs, one story's or a bulk Research's; their stories count as processing while it runs.
 * `context`: an editor's context run of one story.
 */
export type BulkTaskType = 'preassess' | 'assess' | 'select' | 'reclassify' | 'emotion' | 'research' | 'context'
export type BulkTaskStatus = 'running' | 'completed' | 'failed'

/** A story the task left out, with why; neither completed nor failed (server: `TaskSkip` in lib/taskRegistry.ts). */
export interface TaskSkip {
  storyId: string
  reason: string
}

export interface TaskState {
  id: string
  type: BulkTaskType
  status: BulkTaskStatus
  total: number
  completed: number
  failed: number
  errors: string[]
  /** Only a bulk Research skips stories; absent from an older backend. */
  skipped?: TaskSkip[]
  storyIds: string[]
  createdAt: string
  completedAt?: string
}

// --- Ongoing-story overviews, admin (a hand-written mirror of server/src/services/overviewViews.ts; .context/overviews.md, "Admin") ---

export type OverviewScope = 'single' | 'forming' | 'ongoing'
export type OverviewStatus = 'open' | 'quiet' | 'closed'
export type OverviewEntryRole = 'turning_point' | 'routine'
/** A turning point's kind (server: `ROLE_KINDS`). */
export type OverviewRoleKind = 'setback' | 'response' | 'spread' | 'decision' | 'escalation' | 'deescalation' | 'money' | 'science' | 'people' | 'milestone'

/** `GET /api/admin/overviews/state`: the admin shows its overview pages while the step is on or any overview exists. */
export interface OverviewsAdminState {
  on: boolean
  count: number
}

/** One overview in the admin's list. `public`: ongoing and not hidden, so readers see it once the step is on. */
export interface AdminOverviewListItem {
  id: string
  title: string
  slug: string | null
  scope: OverviewScope
  status: OverviewStatus
  /** faded or editor; null unless closed. */
  closedReason: string | null
  frozen: boolean
  hidden: boolean
  public: boolean
  /** Active entries of published stories. */
  entries: number
  foundedAt: string
  lastEntryAt: string | null
  issue: { id: string; name: string } | null
}

export interface OverviewCharter {
  in: string
  out: string[]
  /** Null: no end event. A named one marks the story that reports it as a turning point; no overview closes at it. */
  endEvent: string | null
}

/**
 * `PUT /api/admin/overviews/:id/charter`: an editor's re-center, the title and the whole charter, with
 * the anchor confirmed and the title and charter the form was opened on (`basedOn`): the server
 * refuses the save (409) when either changed since, so a review's OUT addition is never overwritten unseen.
 */
export interface OverviewRecenterBody extends OverviewCharter {
  title: string
  anchorConfirmed: boolean
  basedOn: { title: string; charter: OverviewCharter }
}

/** An anchor entry: a founding one (or an oldest one standing in) or a turning point, which a new charter should still cover. */
export interface OverviewAnchorEntry {
  entryId: string
  storyId: string | null
  title: string | null
  founding: boolean
}

/** One applied re-center, newest first: what it changed of the title and the charter (null for what it left). */
export interface OverviewRecenterRecord {
  id: string
  /** `editor_recenter` (an editor's) or `recenter` (automation's). */
  kind: string
  actor: string
  actorName: string | null
  createdAt: string
  undoneAt: string | null
  /** The editor confirmed the anchor; null for automation's. */
  anchorConfirmed: boolean | null
  title: { from: string; to: string } | null
  charter: { from: OverviewCharter; to: OverviewCharter } | null
}

/** An overview's re-centering (`.context/overviews.md`, "Re-centering"). */
export interface OverviewRecentering {
  /** Applied automated re-centers, not undone, and the limit after which only an editor re-centers it. */
  automated: number
  limit: number
  /** The days an editor's re-center keeps automation from re-centering it. */
  lockDays: number
  /** The last re-center in force (an Undo puts back the one before), and who made it: recenter or editor. */
  recenteredAt: string | null
  recenteredBy: string | null
  /** No automated re-center before this, after an editor's re-center or an Undo of an automated one (`lockedBy`); null when no such lock holds now. */
  lockedUntil: string | null
  lockedBy: 'editor' | 'undo' | null
  /** OUT entries an Undo took out, which no review adds again; naming one in OUT lifts its lock. */
  lockedOut: string[]
  /** Stories linked since the last re-center (since founding before one) that the link call found wider than the charter, or reporting that its center moved. */
  signals: { wider: number; centerMoved: number }
  /** The founding entries first (`standIns` when none is left and the oldest stand in), then the turning points. */
  anchor: { standIns: boolean; entries: OverviewAnchorEntry[] }
  history: OverviewRecenterRecord[]
}

/** One entry of an overview, active or detached, with its judgment record. */
export interface AdminOverviewEntry {
  id: string
  storyId: string | null
  story: { id: string; title: string; status: StoryStatus; datePublished: string | null } | null
  role: OverviewEntryRole
  roleKind: OverviewRoleKind | null
  status: 'active' | 'detached'
  /** pipeline, review or an editor's id. */
  joinedBy: string
  joinedAt: string
  detachedBy: string | null
  /** unpublished, review, editor, undone or recenter. */
  detachReason: string | null
  detachedAt: string | null
  /** An editor attached, detached or set it: automation never reverses it. */
  locked: boolean
  /** The shared cause, place and end, each quoting this entry's story and the other side. */
  shared: Record<'cause' | 'place' | 'end', { story: string; other: string }> | null
  confidence: number | null
  model: string | null
  promptVersion: string | null
  decisionId: string | null
}

/** A pool fact a stands line cites, as it stands now; `gone` when it was deleted since. */
export type AdminStandsFact =
  | {
      id: string
      gone: false
      storyId: string
      statement: string
      supportingSentence: string
      verdict: 'supported' | 'rejected' | 'unjudged'
      status: 'unreviewed' | 'reviewed' | 'demoted'
      slot: string | null
      outlet: string
      url: string
      /** Supported and not demoted: a served line citing an unusable fact is dropped. */
      usable: boolean
    }
  | { id: string; gone: true }

export interface AdminStandsLine {
  text: string
  facts: AdminStandsFact[]
}

/** One version of "Where this stands" with the lines its checks dropped. */
export interface AdminStandsVersion {
  id: string
  number: number
  status: 'current' | 'superseded'
  asOf: string
  writtenAt: string
  model: string
  promptVersion: string
  sentences: AdminStandsLine[]
  doing: AdminStandsLine[]
  drops: { label: string; cause: string; problem?: string }[]
  /** Lines written within the limits, and those any check dropped. */
  checked: number
  failed: number
}

/** One decision of an overview's log, newest first. */
export interface AdminOverviewDecision {
  id: string
  /** link, found, stands, status, review, recenter, editor_attach … editor_close, editor_recenter, undo. */
  kind: string
  outcome: string
  storyId: string | null
  storyTitle: string | null
  /** pipeline, review or an editor's id. */
  actor: string
  /** The editor's name, when the actor is one. */
  actorName: string | null
  createdAt: string
  undoneAt: string | null
  undoneByName: string | null
  costUsd: number
  model: string | null
  confidence: number | null
  /** What a `status` decision moved (the server reads it with the decision's schema); null for other kinds. */
  move: OverviewDecisionMove | null
  inputs: unknown
  answer: unknown
  /** Undo can reverse it (the server still refuses one whose work no longer stands, with the reason). */
  undoable: boolean
}

/** A status move: from and to (a scope or a status), and why; a burst's freeze names neither. */
export interface OverviewDecisionMove {
  from: string | null
  to: string | null
  reason: string | null
}

/** `GET /api/admin/overviews/:id`. `members` are the entries, active first; `entries` the count of active published ones. */
export interface AdminOverviewDetail extends AdminOverviewListItem {
  charter: OverviewCharter
  charterModel: string
  closedAt: string | null
  entriesAtLastReview: number
  reviewedAt: string | null
  recentering: OverviewRecentering
  /** The step is switched on. */
  on: boolean
  members: AdminOverviewEntry[]
  stands: AdminStandsVersion[]
  /** The newest decisions, at most the server's log size, of `decisionsTotal`. */
  decisions: AdminOverviewDecision[]
  decisionsTotal: number
  /** Every status move and editor's close or freeze, newest first, however long the log. */
  statusHistory: AdminOverviewDecision[]
}

export interface OverviewRef {
  id: string
  title: string
  scope: OverviewScope
  status: OverviewStatus
}

/** `GET /api/admin/overviews/stories/:storyId`: the story page's Overview block. */
export interface StoryOverviewBlock extends OverviewsAdminState {
  published: boolean
  membership: {
    entryId: string
    overview: OverviewRef
    role: OverviewEntryRole
    roleKind: OverviewRoleKind | null
    joinedBy: string
    joinedAt: string
    locked: boolean
    confidence: number | null
  } | null
  /** The overviews it left, newest first. */
  left: { entryId: string; overview: OverviewRef; detachReason: string | null; detachedAt: string | null; locked: boolean }[]
  /** Its newest link decision and the candidates that call was shown (`story`: a founding partner), with what the model said of each. */
  lastLink: {
    id: string
    outcome: string
    overviewId: string | null
    createdAt: string
    undoneAt: string | null
    candidates: { kind: 'overview' | 'story'; ref: string; id: string; title: string | null; distance: number; belongs: string | null }[]
    refusals: { id: string; reason: string }[]
  } | null
  /** Overviews it can be attached to; empty while it is in one. */
  attachable: OverviewRef[]
}

/** What every overview action and undo answers. */
export interface OverviewActionResult {
  decisionId: string
}
