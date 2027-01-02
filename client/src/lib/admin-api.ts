import type {
  ApiUsageOverview,
  Story,
  StoryNewerCoverage,
  StoryCluster,
  ClusterStorySearchResult,
  Feed,
  FeedChangesetReport,
  Issue,
  Newsletter,
  NewsletterEdition,
  NewsletterSelection,
  NewsletterLonglist,
  NewsletterLonglistOptions,
  NewsletterSelectOptions,
  NewsletterSend,
  ActivePodcastRun,
  Podcast,
  PodcastEdition,
  PodcastListItem,
  PodcastMode,
  PodcastScriptEdit,
  PodcastStoryCandidate,
  PodcastStoryFilters,
  PodcastStorySearchResult,
  PodcastScriptSaveResult,
  PodcastStoryPool,
  PodcastUsage,
  PodcastWeekSlot,
  JobRun,
  User,
  StoryFilters,
  PaginatedResponse,
  LifetimeStoryStats,
  RecentStoryWindow,
  StoryStatus,
  CrawlResult,
  TaskState,
  BlueskyPost,
  BlueskyFeedResponse,
  MastodonPost,
  MastodonFeedResponse,
  ResearchBulkApplyOutcome,
  ResearchRun,
  ResearchUsage,
  PassUsage,
  StoryPasses,
  SpendScope,
  SpendingOverview,
  StoryContextAdmin,
  ContextRunStarted,
  OverviewsAdminState,
  AdminOverviewListItem,
  AdminOverviewDetail,
  StoryOverviewBlock,
  OverviewActionResult,
  OverviewRecenterBody,
  OverviewEntryRole,
  OverviewRoleKind,
  OverviewScope,
  OverviewStatus,
  AdminGlossary,
  AdminGlossaryMatch,
  NoteOnPage,
  OneOffNote,
  OneOffNoteInput,
  OneOffNoteList,
} from '@shared/types'
import { getAccessToken, setAccessToken, refreshSession, notifySessionExpired } from './session'

export interface FeedbackItem {
  id: string
  /** `correction`: a "Report an error" from a story page */
  category: 'general' | 'bug' | 'suggestion' | 'other' | 'correction'
  message: string
  email: string | null
  status: 'unread' | 'read' | 'archived'
  createdAt: string
  updatedAt: string
  /** The story the report was sent from; null when none was given or the story was deleted */
  storyId: string | null
  story: { id: string; slug: string | null; title: string | null; sourceTitle: string; status: string } | null
  /** The ongoing story whose page the report was sent from; null when none, or the overview was deleted. Absent from a backend before overviews. */
  overview?: { id: string; title: string } | null
  /** The report queued the overview's review (at most one per overview a week; `.context/overviews.md`, "Reviews") */
  queuesReview?: boolean
}

export const ADMIN_NOTICE_SOURCES = ['jobs', 'newsletter', 'podcast', 'subscriptions', 'plunk', 'feedback'] as const
export type AdminNoticeSource = (typeof ADMIN_NOTICE_SOURCES)[number]
export type AdminNoticeSeverity = 'critical' | 'warning' | 'info'

export interface AdminNotice {
  id: string
  source: AdminNoticeSource
  severity: AdminNoticeSeverity
  title: string
  message: string
  /** A relative admin path, rendered as a router link. */
  link: string | null
  dedupeKey: string | null
  count: number
  firstOccurredAt: string
  lastOccurredAt: string
  seenAt: string | null
}

/** ntfy's priorities: 1 min, 2 low, 3 default, 4 high, 5 urgent. */
export type PushPriority = 1 | 2 | 3 | 4 | 5

/** Pushed as it happens, or counted into the week's one digest notification (`bundled`). */
export type PushDelivery = 'now' | 'bundled'

/** One kind of notice on the push settings page: what it is and how it pushes (its override, or the default). */
export interface NoticePushKind {
  kind: string
  group: AdminNoticeSource
  label: string
  description: string
  enabled: boolean
  priority: PushPriority
  delivery: PushDelivery
  /** The highest priority the server accepts for it (2 for a kind the public can raise). */
  maxPriority: PushPriority
  /** Its first registrations and milestones push at priority 2 whatever its own priority says. */
  goodNews: boolean
  /** No override: the kind's default. */
  isDefault: boolean
  updatedBy: { name: string } | null
  updatedAt: string | null
}

/** The push settings (admins only; .context/admin-notices.md, "Push"). The topic and token are never sent. */
export interface NoticePushSettings {
  configured: boolean
  /** Pushes sent today (UTC) against the daily cap. */
  cap: { sent: number; limit: number }
  /** The newest failed push within a week. */
  lastFailure: { at: string; reason: string } | null
  kinds: NoticePushKind[]
}

export type TestPushResult = { ok: true } | { ok: false; reason: string }

export interface FeedQualityMetrics {
  /** Lifetime: includes the stories the monthly cleanup deleted */
  totalCrawled: number
  archivedCount: number
  avgRelevancePre: number | null
  publishedCount: number
  publishRate: number
  avgRelevance: number | null
  extractionMethods: Record<string, number>
}

export type SubscriberDbStatus = 'confirmed' | 'pending'
export type SubscriberPlunkStatus = 'subscribed' | 'unsubscribed'

export interface SubscriberRow {
  email: string
  dbStatus: SubscriberDbStatus | null
  dbConfirmedAt: string | null
  dbCreatedAt: string | null
  plunkStatus: SubscriberPlunkStatus | null
  plunkContactId: string | null
  /** The edition the Plunk contact gets (no `edition` field counts as full); null without a contact. */
  plunkEdition: NewsletterEdition | null
  mismatch: boolean
}

export interface SubscriberReconciliation {
  db: { total: number; confirmed: number; pending: number }
  plunk: {
    available: boolean
    partial: boolean
    truncated: boolean
    total: number | null
    subscribed: number | null
    /** Subscribed contacts per edition, to compare with the two segments' counts in Plunk */
    subscribedByEdition: Record<NewsletterEdition, number> | null
    unsubscribed: number | null
    unsubscribedNotInDb: number | null
    error: string | null
  }
  mismatches: number
  rows: SubscriberRow[]
}

const API_BASE = (import.meta.env.VITE_API_URL || '') + '/api'
const ADMIN_BASE = `${API_BASE}/admin`
const AUTH_BASE = `${API_BASE}/auth`

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** The error response's JSON body, for answers that carry details (e.g. a 422's `errors`). */
    public body?: unknown,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

function getAuthHeaders(): HeadersInit {
  const accessToken = getAccessToken()
  return {
    'Content-Type': 'application/json',
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
  }
}

/**
 * Fetch with the access token; on a 401, refresh the session once and retry.
 * A refresh the server rejects ends the session (the auth context sends the
 * person to login, keeping their URL); an unreachable server does not.
 */
async function fetchWithSession(url: string, options: RequestInit): Promise<Response> {
  const send = () =>
    fetch(url, {
      ...options,
      credentials: 'include',
      headers: {
        ...getAuthHeaders(),
        ...(options.headers || {}),
      },
    })

  const res = await send()
  if (res.status !== 401) return res

  const outcome = await refreshSession()
  if (outcome.status === 'ok') return send()
  if (outcome.status === 'unauthorized') notifySessionExpired()
  return res
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const url = path.startsWith('/auth') ? `${API_BASE}${path}` : `${ADMIN_BASE}${path}`

  const res = await fetchWithSession(url, options)

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }))
    throw new ApiError(res.status, body.error || res.statusText, body)
  }

  if (res.status === 204) return undefined as T
  return res.json()
}

async function requestBlob(path: string, options: RequestInit = {}): Promise<Blob> {
  const res = await fetchWithSession(`${ADMIN_BASE}${path}`, options)

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }))
    throw new ApiError(res.status, body.error || res.statusText)
  }

  return res.blob()
}

function toQueryString(params: Record<string, unknown>): string {
  const searchParams = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, String(value))
    }
  }
  const qs = searchParams.toString()
  return qs ? `?${qs}` : ''
}

// Auth API (public routes, no admin middleware)
export const authApi = {
  login: async (email: string, password: string) => {
    const res = await fetch(`${AUTH_BASE}/login`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: 'Login failed' }))
      throw new ApiError(res.status, body.error || 'Login failed')
    }
    return res.json() as Promise<{
      accessToken: string
      user: { id: string; email: string; name: string; role: string }
    }>
  },

  refresh: refreshSession,

  logout: async () => {
    try {
      await fetch(`${AUTH_BASE}/logout`, {
        method: 'POST',
        credentials: 'include',
      })
    } catch {
      // Ignore network errors on logout
    }
    setAccessToken(null)
  },

  me: () => request<User>('/auth/me'),
}

export const adminApi = {
  // Stories
  stories: {
    recentStats: () => request<RecentStoryWindow[]>('/stories/recent-stats'),
    lifetimeStats: () => request<LifetimeStoryStats>('/stories/lifetime-stats'),
    list: (filters: StoryFilters = {}) => request<PaginatedResponse<Story>>(`/stories${toQueryString(filters as Record<string, unknown>)}`),
    get: (id: string) => request<Story>(`/stories/${id}`),
    create: (data: Partial<Story>) => request<Story>('/stories', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: Partial<Story>) => request<Story>(`/stories/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    updateStatus: (id: string, status: StoryStatus) => request<Story>(`/stories/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) }),
    bulkStatus: (ids: string[], status: StoryStatus) =>
      // skipped: ids already at that status, or no longer existing
      request<{ updated: number; skipped: string[] }>('/stories/bulk-status', { method: 'POST', body: JSON.stringify({ ids, status }) }),
    preassess: (storyIds?: string[]) => request<{ processed: number }>('/stories/preassess', { method: 'POST', body: JSON.stringify({ storyIds }) }),
    assess: (id: string) => request<Story>(`/stories/${id}/assess`, { method: 'POST' }),
    select: (storyIds: string[]) => request<{ selected: number }>('/stories/select', { method: 'POST', body: JSON.stringify({ storyIds }) }),
    publish: (id: string) => request<Story>(`/stories/${id}/publish`, { method: 'POST' }),
    reject: (id: string) => request<Story>(`/stories/${id}/reject`, { method: 'POST' }),
    dissolveCluster: (id: string) => request<Story>(`/stories/${id}/dissolve-cluster`, { method: 'POST' }),
    delete: (id: string) => request<void>(`/stories/${id}`, { method: 'DELETE' }),
    crawlUrl: (url: string, feedId: string) => request<Story>('/stories/crawl-url', { method: 'POST', body: JSON.stringify({ url, feedId }) }),
    batch: (ids: string[]) => request<Story[]>(`/stories/batch?ids=${ids.join(',')}`),
    newerCoverage: (ids: string[]) => request<StoryNewerCoverage[]>(`/stories/newer-coverage?ids=${ids.join(',')}`),
    bulkPreassess: (storyIds: string[]) => request<{ taskId: string }>('/stories/bulk-preassess', { method: 'POST', body: JSON.stringify({ storyIds }) }),
    bulkReclassify: (storyIds: string[]) => request<{ taskId: string }>('/stories/bulk-reclassify', { method: 'POST', body: JSON.stringify({ storyIds }) }),
    bulkAssess: (storyIds: string[]) => request<{ taskId: string }>('/stories/bulk-assess', { method: 'POST', body: JSON.stringify({ storyIds }) }),
    bulkSelect: (storyIds: string[]) => request<{ taskId: string }>('/stories/bulk-select', { method: 'POST', body: JSON.stringify({ storyIds }) }),
    taskStatus: (taskId: string) => request<TaskState>(`/stories/tasks/${taskId}`),
    processing: () => request<{ storyIds: string[] }>('/stories/processing'),
  },

  // Feeds
  feeds: {
    list: (params?: { issueId?: string; active?: boolean }) => request<Feed[]>(`/feeds${toQueryString((params || {}) as Record<string, unknown>)}`),
    get: (id: string) => request<Feed>(`/feeds/${id}`),
    create: (data: Partial<Feed>) => request<Feed>('/feeds', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: Partial<Feed>) => request<Feed>(`/feeds/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: string) => request<{ action: string; message: string }>(`/feeds/${id}`, { method: 'DELETE' }),
    crawl: (id: string) => request<CrawlResult>(`/feeds/${id}/crawl`, { method: 'POST' }),
    crawlAll: () => request<CrawlResult[]>('/feeds/crawl-all', { method: 'POST' }),
    fetchFavicon: (id: string) => request<{ success: boolean; message: string }>(`/feeds/${id}/favicon`, { method: 'POST' }),
    fetchAllFavicons: () => request<{ succeeded: number; failed: number; skipped: number; errors: string[] }>('/feeds/fetch-favicons', { method: 'POST' }),
    quality: () => request<Record<string, FeedQualityMetrics>>('/feeds/quality'),
    /** Resolve an uploaded changeset file without writing; per-change results. */
    previewChangeset: (changeset: unknown) => request<FeedChangesetReport>('/feeds/changesets/preview', { method: 'POST', body: JSON.stringify(changeset) }),
    /** Apply it whole, or nothing (a 400 whose body is the preview) when any change has an error. */
    applyChangeset: (changeset: unknown) => request<FeedChangesetReport>('/feeds/changesets/apply', { method: 'POST', body: JSON.stringify(changeset) }),
  },

  // Issues
  issues: {
    list: () => request<Issue[]>('/issues'),
    get: (id: string) => request<Issue>(`/issues/${id}`),
    create: (data: Partial<Issue>) => request<Issue>('/issues', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: Partial<Issue>) => request<Issue>(`/issues/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: string) => request<void>(`/issues/${id}`, { method: 'DELETE' }),
  },

  // Newsletters
  newsletters: {
    list: (params?: { status?: string }) => request<PaginatedResponse<Newsletter>>(`/newsletters${toQueryString((params || {}) as Record<string, unknown>)}`),
    get: (id: string) => request<Newsletter>(`/newsletters/${id}`),
    create: (data: { title: string; edition?: NewsletterEdition }) => request<Newsletter>('/newsletters', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: Partial<Newsletter>) => request<Newsletter>(`/newsletters/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: string) => request<void>(`/newsletters/${id}`, { method: 'DELETE' }),
    /** The longlist, replacing the issue's; no options is the weekly one. */
    assign: (id: string, options: NewsletterLonglistOptions = {}) =>
      request<NewsletterLonglist>(`/newsletters/${id}/assign`, { method: 'POST', body: JSON.stringify(options) }),
    /** The AI's shortlist from the longlist; no options is the weekly selection. */
    select: (id: string, options: NewsletterSelectOptions = {}) =>
      request<NewsletterSelection>(`/newsletters/${id}/select`, { method: 'POST', body: JSON.stringify(options) }),
    generate: (id: string) => request<Newsletter>(`/newsletters/${id}/generate`, { method: 'POST' }),
    carousel: (id: string) => requestBlob(`/newsletters/${id}/carousel`, { method: 'POST' }),
    generateHtml: (id: string) => request<{ html: string }>(`/newsletters/${id}/html`, { method: 'POST' }),
    sendTest: (id: string) => request<NewsletterSend>(`/newsletters/${id}/send-test`, { method: 'POST' }),
    sendLive: (id: string, scheduledFor?: string) =>
      request<NewsletterSend>(`/newsletters/${id}/send-live`, { method: 'POST', body: JSON.stringify({ scheduledFor }) }),
    listSends: (id: string) => request<NewsletterSend[]>(`/newsletters/${id}/sends`),
    refreshStats: (id: string, sendId: string) => request<NewsletterSend>(`/newsletters/${id}/sends/${sendId}/refresh-stats`, { method: 'POST' }),
    /** An unconfirmed live send did not go out (checked in Plunk): marks it failed, so the issue can be sent. 409 for any other send. */
    markSendFailed: (id: string, sendId: string) => request<NewsletterSend>(`/newsletters/${id}/sends/${sendId}/mark-failed`, { method: 'POST' }),
    /** The one-off note the issue carries, the waiting ones of its edition, and why it cannot change. */
    note: (id: string) => request<NoteOnPage>(`/newsletters/${id}/note`),
    /** Give the draft a waiting note; a built email is rendered again (409 once published or sent, or while it carries one). */
    attachNote: (id: string, noteId: string) => request<Newsletter>(`/newsletters/${id}/note`, { method: 'PUT', body: JSON.stringify({ noteId }) }),
    /** The draft's note goes back to waiting; a built email is rendered again (409 once published or sent). */
    detachNote: (id: string) => request<Newsletter>(`/newsletters/${id}/note`, { method: 'DELETE' }),
  },

  // One-off notes for the next issue or episode (both admin pages link here)
  notes: {
    list: () => request<OneOffNoteList>('/notes'),
    create: (data: OneOffNoteInput) => request<OneOffNote>('/notes', { method: 'POST', body: JSON.stringify(data) }),
    /** 409 once an issue or episode took it. */
    update: (id: string, data: OneOffNoteInput) => request<OneOffNote>(`/notes/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    /** Removes its waiting places; the note goes too unless an issue or episode took one. 409 when nothing waits. */
    delete: (id: string) => request<{ deleted: boolean }>(`/notes/${id}`, { method: 'DELETE' }),
  },

  // Podcasts
  podcasts: {
    list: (params?: { status?: string; stage?: string }) =>
      request<PaginatedResponse<PodcastListItem>>(`/podcasts${toQueryString((params || {}) as Record<string, unknown>)}`),
    get: (id: string) => request<Podcast>(`/podcasts/${id}`),
    /** The title and the "edited by a person" flag. */
    update: (id: string, data: { title?: string; humanEdited?: boolean }) => request<Podcast>(`/podcasts/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: string) => request<void>(`/podcasts/${id}`, { method: 'DELETE' }),
    /** A show's slot this week (its episode or none, what Friday's automatic run will do); creates nothing. */
    weekSlot: (edition: PodcastEdition) => request<PodcastWeekSlot>(`/podcasts/weekly${toQueryString({ edition })}`),
    /** Finds or creates the show's episode this week; nothing runs until a mode is chosen on its page. 409 while the show is switched off. */
    startWeekly: (edition: PodcastEdition) => request<Podcast>('/podcasts/weekly', { method: 'POST', body: JSON.stringify({ edition }) }),
    /** Creates a standalone episode at `created`; a person then chooses its stories on its page. */
    createStandalone: () => request<Podcast>('/podcasts/standalone', { method: 'POST' }),
    /** Published stories of any date for a standalone episode's story finder, most relevant first. */
    storySearch: (filters: PodcastStoryFilters, page: number, pageSize: number) =>
      request<PodcastStorySearchResult>(`/podcasts/story-search${toQueryString({ ...filters, page, pageSize } as Record<string, unknown>)}`),
    /** The selection model's 4-5 stories for a standalone episode; writes nothing. 422 (`{ errors }`) when too few match. */
    suggestStories: (id: string, filters: PodcastStoryFilters) =>
      request<{ stories: PodcastStoryCandidate[] }>(`/podcasts/${id}/suggest-stories`, { method: 'POST', body: JSON.stringify(filters) }),
    /** Episodes a process is working on right now. */
    active: () => request<ActivePodcastRun[]>('/podcasts/active'),
    /** Start (with a mode), approve, finish automatically or resume; the work continues in the background (202). */
    resume: (id: string, mode?: PodcastMode) => request<Podcast>(`/podcasts/${id}/resume`, { method: 'POST', body: JSON.stringify(mode ? { mode } : {}) }),
    /** Back to an earlier stage; with `advance` the episode continues in the background (202). 409 once published. */
    rewind: (id: string, to: 'created' | 'selected' | 'scripted', advance: boolean) =>
      request<Podcast>(`/podcasts/${id}/rewind`, { method: 'POST', body: JSON.stringify({ to, advance }) }),
    storyPool: (id: string) => request<PodcastStoryPool>(`/podcasts/${id}/story-pool`),
    saveStories: (id: string, storyIds: string[]) => request<Podcast>(`/podcasts/${id}/stories`, { method: 'PUT', body: JSON.stringify({ storyIds }) }),
    /** 422 (`ApiError.body`: `{ errors, warnings }`) when the edit breaks a rule; nothing is saved then. */
    saveScript: (id: string, edit: PodcastScriptEdit) =>
      request<PodcastScriptSaveResult>(`/podcasts/${id}/script`, { method: 'PUT', body: JSON.stringify(edit) }),
    usage: () => request<PodcastUsage>('/podcasts/usage'),
    /** List a ready, non-dry-run episode in the feed and on /podcast (409 otherwise). */
    publish: (id: string) => request<Podcast>(`/podcasts/${id}/publish`, { method: 'POST' }),
    /** Take an episode out of the feed and off /podcast; its files stay on the CDN. */
    unpublish: (id: string) => request<Podcast>(`/podcasts/${id}/unpublish`, { method: 'POST' }),
    /** The one-off note the episode's show notes carry, the waiting ones of its show, and why it cannot change. */
    note: (id: string) => request<NoteOnPage>(`/podcasts/${id}/note`),
    /** Give the episode a waiting note; written show notes are rebuilt (409 once published, in progress, or while it carries one). */
    attachNote: (id: string, noteId: string) => request<Podcast>(`/podcasts/${id}/note`, { method: 'PUT', body: JSON.stringify({ noteId }) }),
    /** The episode's note goes back to waiting (409 once published or in progress). */
    detachNote: (id: string) => request<Podcast>(`/podcasts/${id}/note`, { method: 'DELETE' }),
  },

  // Story research (admin only; a run reaches readers only through apply). A backend without it answers 404.
  research: {
    usage: () => request<ResearchUsage>('/research/usage'),
    runs: (storyId: string) => request<ResearchRun[]>(`/research/stories/${storyId}/runs`),
    /** 409 when switched off, at the cap, for an ineligible story or while a run of it is in progress. */
    start: (storyId: string) => request<{ taskId: string; runId: string }>(`/research/stories/${storyId}/runs`, { method: 'POST' }),
    /** Research up to 50 stories as one task (poll `stories.taskStatus`); a story that can't be researched is skipped there with the reason. 409 when switched off. */
    startBulk: (storyIds: string[]) => request<{ taskId: string }>('/research/runs', { method: 'POST', body: JSON.stringify({ storyIds }) }),
    /** Put the run's researched version on the story (published at once on a published story); 409 for a run or status that cannot take it. */
    apply: (storyId: string, runId: string) => request<void>(`/research/stories/${storyId}/runs/${runId}/apply`, { method: 'POST' }),
    /** Put each of up to 50 stories' newest run on it, as `apply` does, one at a time; each story's outcome. 409 while no run can be applied. */
    applyBulk: (storyIds: string[]) =>
      request<{ outcomes: ResearchBulkApplyOutcome[] }>('/research/apply', { method: 'POST', body: JSON.stringify({ storyIds }) }),
    /** Give the story its single-source analysis back; 409 without a researched version or on a trashed story. */
    revert: (storyId: string) => request<void>(`/research/stories/${storyId}/revert`, { method: 'POST' }),
  },

  // Research passes (.context/research-passes.md, "Admin routes"): a pass applies itself; every start is refused while the step is off. A backend without them answers 404.
  researchPasses: {
    usage: () => request<PassUsage>('/research-passes/usage'),
    /** The story's passes, versions, evidence pool and legacy runs; 404 for an unknown story. */
    story: (storyId: string) => request<StoryPasses>(`/research-passes/stories/${storyId}`),
    /** "Research again": one pass of the story, a task to poll; 409 with the reason when it cannot start now. */
    start: (storyId: string) => request<{ taskId: string; passId: string }>(`/research-passes/stories/${storyId}/passes`, { method: 'POST' }),
    /** A pass of each of up to 50 stories as one task (poll `stories.taskStatus`); a story that can't take one is skipped there with the reason. */
    startBulk: (storyIds: string[]) => request<{ taskId: string }>('/research-passes/passes', { method: 'POST', body: JSON.stringify({ storyIds }) }),
    /** "Undo this update": the version before the current update goes back on the story; 409 when there is no update to undo or the story changed. */
    undo: (storyId: string) => request<void>(`/research-passes/stories/${storyId}/undo`, { method: 'POST' }),
  },

  // A story's context cards (.context/story-context.md, "Admin"): hiding or moving one is the one way a person changes them
  storyContext: {
    /** The newest run, its boxes (hidden ones too), the story's places, whether context can be gathered. 404 for an unknown story, and from a backend without context. */
    get: (storyId: string) => request<StoryContextAdmin>(`/stories/${storyId}/context`),
    /** Start an editor's context run of the story, a task to poll; 409 with the reason when it cannot start now ("On demand"). */
    gather: (storyId: string) => request<ContextRunStarted>(`/stories/${storyId}/context/run`, { method: 'POST' }),
    /** Hide every card, or show the hidden ones again; nothing is deleted. */
    setHidden: (storyId: string, hidden: boolean) => request<void>(`/stories/${storyId}/context`, { method: 'PUT', body: JSON.stringify({ hidden }) }),
    /** Hide, show or move one card; 400 for a place the story lacks. */
    updateBox: (storyId: string, boxId: string, change: { hidden?: boolean; place?: string }) =>
      request<void>(`/stories/${storyId}/context/boxes/${boxId}`, { method: 'PATCH', body: JSON.stringify(change) }),
  },

  // Ongoing-story overviews (.context/overviews.md, "Admin"): every action and undo is logged as the editor's decision; 409 with the reason when it would change nothing or the rows changed since
  overviews: {
    state: () => request<OverviewsAdminState>('/overviews/state'),
    list: (filters: { scope?: OverviewScope; status?: OverviewStatus; frozen?: boolean; hidden?: boolean } = {}) =>
      request<AdminOverviewListItem[]>(`/overviews${toQueryString(filters)}`),
    get: (id: string) => request<AdminOverviewDetail>(`/overviews/${id}`),
    story: (storyId: string) => request<StoryOverviewBlock>(`/overviews/stories/${storyId}`),
    attach: (id: string, storyId: string) => request<OverviewActionResult>(`/overviews/${id}/entries`, { method: 'POST', body: JSON.stringify({ storyId }) }),
    detach: (id: string, entryId: string) => request<OverviewActionResult>(`/overviews/${id}/entries/${entryId}/detach`, { method: 'POST' }),
    setRole: (id: string, entryId: string, role: OverviewEntryRole, roleKind: OverviewRoleKind | null) =>
      request<OverviewActionResult>(`/overviews/${id}/entries/${entryId}/role`, { method: 'PUT', body: JSON.stringify({ role, roleKind }) }),
    retitle: (id: string, title: string) => request<OverviewActionResult>(`/overviews/${id}/title`, { method: 'PUT', body: JSON.stringify({ title }) }),
    /** An editor's re-center: the title and the whole charter (`endEvent` null for none), with the anchor confirmed. */
    recenter: (id: string, body: OverviewRecenterBody) =>
      request<OverviewActionResult>(`/overviews/${id}/charter`, { method: 'PUT', body: JSON.stringify(body) }),
    setFrozen: (id: string, frozen: boolean) => request<OverviewActionResult>(`/overviews/${id}/frozen`, { method: 'PUT', body: JSON.stringify({ frozen }) }),
    setHidden: (id: string, hidden: boolean) => request<OverviewActionResult>(`/overviews/${id}/hidden`, { method: 'PUT', body: JSON.stringify({ hidden }) }),
    setClosed: (id: string, closed: boolean) => request<OverviewActionResult>(`/overviews/${id}/closed`, { method: 'PUT', body: JSON.stringify({ closed }) }),
    undo: (decisionId: string) => request<OverviewActionResult>(`/overviews/decisions/${decisionId}/undo`, { method: 'POST' }),
  },

  // The automatic glossary (.context/glossary.md, "Admin"): nothing waits on an editor; a removal is after the fact and final
  glossary: {
    get: () => request<AdminGlossary>('/glossary'),
    matches: (entryId: string) => request<AdminGlossaryMatch[]>(`/glossary/${entryId}/matches`),
    removeEntry: (entryId: string) => request<void>(`/glossary/${entryId}/remove`, { method: 'POST' }),
    removeMatch: (matchId: string) => request<void>(`/glossary/matches/${matchId}/remove`, { method: 'POST' }),
  },

  // Jobs
  jobs: {
    list: () => request<JobRun[]>('/jobs'),
    update: (jobName: string, data: Partial<JobRun>) => request<JobRun>(`/jobs/${jobName}`, { method: 'PUT', body: JSON.stringify(data) }),
    run: (jobName: string) => request<{ message: string }>(`/jobs/${jobName}/run`, { method: 'POST' }),
    continueChain: (jobName: string) => request<{ message: string }>(`/jobs/${jobName}/continue`, { method: 'POST' }),
    serverTime: () => request<{ time: string; timezone: string }>('/jobs/server-time'),
  },

  // The Dashboard's spending overview: this month per job with the two before, and the warning levels
  spending: {
    overview: () => request<SpendingOverview>('/spending'),
    /** A whole number of dollars of at least 1, or null to clear the level; 400 otherwise. */
    setLevel: (scope: SpendScope, levelUsd: number | null) =>
      request<{ scope: SpendScope; levelUsd: number | null }>(`/spending/warnings/${scope}`, { method: 'PUT', body: JSON.stringify({ levelUsd }) }),
  },

  // Outside calls of the public API and widget views, as daily totals
  apiUsage: (days: number) => request<ApiUsageOverview>(`/api-usage?days=${days}`),

  // Public caches: empty the server's in-memory copies so visitors' next requests read the database
  cache: {
    clear: () => request<{ caches: { name: string; entries: number }[]; entries: number }>('/cache/clear', { method: 'POST' }),
  },

  // Clusters
  clusters: {
    list: () => request<StoryCluster[]>('/clusters'),
    get: (id: string) => request<StoryCluster>(`/clusters/${id}`),
    create: (storyIds: string[], primaryStoryId: string) =>
      request<StoryCluster>('/clusters', { method: 'POST', body: JSON.stringify({ storyIds, primaryStoryId }) }),
    searchStories: (q: string, limit?: number) =>
      request<ClusterStorySearchResult[]>(`/clusters/search-stories?q=${encodeURIComponent(q)}${limit ? `&limit=${limit}` : ''}`),
    setPrimary: (id: string, storyId: string) => request<StoryCluster>(`/clusters/${id}/primary`, { method: 'PUT', body: JSON.stringify({ storyId }) }),
    removeMember: (id: string, storyId: string) =>
      request<StoryCluster | { dissolved: true }>(`/clusters/${id}/remove-member`, { method: 'POST', body: JSON.stringify({ storyId }) }),
    merge: (targetId: string, sourceId: string) => request<StoryCluster>(`/clusters/${targetId}/merge`, { method: 'POST', body: JSON.stringify({ sourceId }) }),
    dissolve: (id: string) => request<void>(`/clusters/${id}`, { method: 'DELETE' }),
  },

  // Bluesky
  bluesky: {
    listPosts: (params?: { status?: string; page?: number; limit?: number }) =>
      request<{ posts: BlueskyPost[]; total: number; page: number; limit: number }>(
        `/bluesky/posts${toQueryString((params || {}) as Record<string, unknown>)}`,
      ),
    getPost: (id: string) => request<BlueskyPost>(`/bluesky/posts/${id}`),
    generateDraft: (storyId: string) => request<BlueskyPost>('/bluesky/posts/generate', { method: 'POST', body: JSON.stringify({ storyId }) }),
    pickAndDraft: (storyIds: string[]) => request<BlueskyPost>('/bluesky/posts/pick-and-draft', { method: 'POST', body: JSON.stringify({ storyIds }) }),
    updateDraft: (id: string, postText: string) => request<BlueskyPost>(`/bluesky/posts/${id}`, { method: 'PUT', body: JSON.stringify({ postText }) }),
    publishPost: (id: string) => request<BlueskyPost>(`/bluesky/posts/${id}/publish`, { method: 'POST' }),
    deletePost: (id: string) => request<void>(`/bluesky/posts/${id}`, { method: 'DELETE' }),
    refreshMetrics: () => request<{ success: boolean }>('/bluesky/metrics/refresh', { method: 'POST' }),
    getFeed: (params?: { cursor?: string; limit?: number }) =>
      request<BlueskyFeedResponse>(`/bluesky/feed${toQueryString((params || {}) as Record<string, unknown>)}`),
  },

  // Mastodon
  mastodon: {
    listPosts: (params?: { status?: string; page?: number; limit?: number }) =>
      request<{ posts: MastodonPost[]; total: number; page: number; limit: number }>(
        `/mastodon/posts${toQueryString((params || {}) as Record<string, unknown>)}`,
      ),
    getPost: (id: string) => request<MastodonPost>(`/mastodon/posts/${id}`),
    generateDraft: (storyId: string) => request<MastodonPost>('/mastodon/posts/generate', { method: 'POST', body: JSON.stringify({ storyId }) }),
    pickAndDraft: (storyIds: string[]) => request<MastodonPost>('/mastodon/posts/pick-and-draft', { method: 'POST', body: JSON.stringify({ storyIds }) }),
    updateDraft: (id: string, postText: string) => request<MastodonPost>(`/mastodon/posts/${id}`, { method: 'PUT', body: JSON.stringify({ postText }) }),
    publishPost: (id: string) => request<MastodonPost>(`/mastodon/posts/${id}/publish`, { method: 'POST' }),
    deletePost: (id: string) => request<void>(`/mastodon/posts/${id}`, { method: 'DELETE' }),
    refreshMetrics: () => request<{ success: boolean }>('/mastodon/metrics/refresh', { method: 'POST' }),
    getFeed: (params?: { maxId?: string; limit?: number }) =>
      request<MastodonFeedResponse>(`/mastodon/feed${toQueryString((params || {}) as Record<string, unknown>)}`),
  },

  // Feedback
  feedback: {
    list: (params?: { status?: string; category?: string; page?: number; limit?: number }) =>
      request<{ items: FeedbackItem[]; total: number; page: number; limit: number; unreadCount: number }>(
        `/feedback${toQueryString((params || {}) as Record<string, unknown>)}`,
      ),
    count: () => request<{ unreadCount: number }>('/feedback/count'),
    updateStatus: (id: string, status: string) => request<FeedbackItem>(`/feedback/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    delete: (id: string) => request<void>(`/feedback/${id}`, { method: 'DELETE' }),
    bulk: (ids: string[], action: string) => request<{ affected: number }>('/feedback/bulk', { method: 'POST', body: JSON.stringify({ ids, action }) }),
  },

  // Notices (owner alerts; .context/admin-notices.md)
  notices: {
    list: (params?: { source?: AdminNoticeSource; show?: 'unseen' | 'all'; page?: number; limit?: number }) =>
      request<{ items: AdminNotice[]; total: number; page: number; limit: number; unseenCount: number }>(
        `/notices${toQueryString((params || {}) as Record<string, unknown>)}`,
      ),
    count: () => request<{ unseen: number; unseenCritical: number }>('/notices/count'),
    markSeen: (id: string) => request<AdminNotice>(`/notices/${id}/seen`, { method: 'POST' }),
    markAllSeen: (source?: AdminNoticeSource) =>
      request<{ affected: number }>('/notices/seen', { method: 'POST', body: JSON.stringify(source ? { source } : {}) }),
  },

  // Push notifications to the owner's devices (admins only; .context/admin-notices.md, "Push")
  noticePush: {
    get: () => request<NoticePushSettings>('/notice-push'),
    updateKind: (kind: string, data: { enabled: boolean; priority: PushPriority; delivery: PushDelivery }) =>
      request<NoticePushKind>(`/notice-push/kinds/${encodeURIComponent(kind)}`, { method: 'PUT', body: JSON.stringify(data) }),
    test: () => request<TestPushResult>('/notice-push/test', { method: 'POST' }),
  },

  // Users
  users: {
    list: () => request<User[]>('/users'),
    get: (id: string) => request<User>(`/users/${id}`),
    create: (data: { email: string; name: string; password: string; role?: string }) => request<User>('/users', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: { email?: string; name?: string; role?: string }) =>
      request<User>(`/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: string) => request<void>(`/users/${id}`, { method: 'DELETE' }),
    resetPassword: (id: string, password: string) =>
      request<{ message: string }>(`/users/${id}/password`, {
        method: 'PUT',
        body: JSON.stringify({ password }),
      }),
  },

  // Subscribers (read-only: local DB vs Plunk reconciliation)
  subscribers: {
    list: () => request<SubscriberReconciliation>('/subscribers'),
  },
}
