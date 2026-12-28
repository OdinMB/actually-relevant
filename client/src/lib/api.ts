import type {
  PublicStory,
  PublicStoryDetail,
  PaginatedResponse,
  PublicPodcastResponse,
  PublicPodcastEpisodeDetail,
  PublicNewsletterIssue,
  PublicNewsletterIssueSummary,
  PublicStoryAppearances,
  StoryContextView,
  NewsletterEdition,
  PodcastEdition,
  PublicOverview,
  PublicOverviewList,
  PublicStoryTimeline,
  PublicStoryGlossary,
  PublicGlossaryList,
  PublicGlossaryPage,
} from '@shared/types'
import type { ServedHomepageOngoing, ServedOverviewListItem } from './ongoing-served'
import { fetchWithResponseTimeout } from './responseTimeout'
import { SITE_PROFILE } from '../siteProfile'

export const API_BASE = (import.meta.env.VITE_API_URL || '') + '/api'

/** RSS feed of the published newsletter issues (server/src/routes/public/newsletters.ts). */
export const NEWSLETTER_FEED_URL = `${API_BASE}/newsletters/feed.xml`

/** The public API's OpenAPI spec as JSON (server/src/routes/public/docs.ts), which the /developers reference renders. */
export const OPENAPI_SPEC_URL = `${API_BASE}/docs/openapi.json`

/**
 * A story's link-preview image (1200x630, served by the API); the site-wide image without a slug.
 * The server's story-page route injects the same URL for crawlers (server/src/lib/storyPreviewUrls.ts).
 */
export function storyOgImageUrl(slug: string | null | undefined): string {
  return slug ? `${API_BASE}/stories/${encodeURIComponent(slug)}/og.png` : `${SITE_PROFILE.siteUrl}/images/og-image.png`
}

/** A link-preview image as `CommonOgTags` (lib/seo.tsx) takes it. */
export interface OgImage {
  image: string
  imageType: string
}

/**
 * The card image of every newsletter issue, podcast transcript page or ongoing story, and of
 * `/newsletter`, `/podcast` and `/ongoing` (1200x630 PNG, the logo and the section's name, the
 * podcast's and the ongoing story's with the website's "AI" badge, served by the API).
 * `newsletter-issue` is the newsletter's with the badge, for an issue titled by its lead story's AI
 * headline. The server's link-preview pages name the same (server/src/services/sectionPreview.ts).
 */
export function sectionOgImage(section: 'newsletter' | 'newsletter-issue' | 'podcast' | 'ongoing' | 'glossary'): OgImage {
  return { image: `${API_BASE}/section-images/${section}.png`, imageType: 'image/png' }
}

/** A topic page's card image: the logo and the topic's name, as `sectionOgImage`. */
export function topicOgImage(slug: string): OgImage {
  return { image: `${API_BASE}/section-images/issues/${encodeURIComponent(slug)}.png`, imageType: 'image/png' }
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** Machine-readable reason from the error body, e.g. `SIGNUPS_PAUSED`. */
    public code?: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

/** The API answered 404: what was asked for does not exist or is not published. Any other failure may pass on a retry. */
export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404
}

/** The API answered 429: this client asked too often, and a retry passes only once its rate-limit window has moved on. */
export function isRateLimited(error: unknown): boolean {
  return error instanceof ApiError && error.status === 429
}

/**
 * How long a public read waits for the API's response to start (its headers) before it gives up,
 * as a failed request: a stalled connection then ends in the page's "couldn't load" state or a
 * form's "can't load" line, after the caller's usual retry, rather than an endless skeleton or
 * "Loading...". Only the wait for the headers is limited, never the body's download.
 * `.context/ui-conventions.md`, "Load failures".
 */
export const READ_RESPONSE_TIMEOUT_MS = 20_000

/**
 * A read (GET) gives up after `READ_RESPONSE_TIMEOUT_MS`. A write waits for as long as the server
 * takes and is sent once: its handler may wait on outside services for longer than that, and
 * giving up would not stop it, so the reader would be told it failed while it went through.
 */
async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const url = `${API_BASE}${path}`
  const isRead = (options?.method ?? 'GET').toUpperCase() === 'GET'
  const res = isRead ? await fetchWithResponseTimeout(url, options, READ_RESPONSE_TIMEOUT_MS) : await fetch(url, options)

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }))
    throw new ApiError(res.status, body.error || res.statusText, typeof body.code === 'string' ? body.code : undefined)
  }

  return res.json()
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

export interface PublicIssue {
  id: string
  name: string
  slug: string
  description: string
  intro: string
  evaluationIntro: string
  evaluationCriteria: string[]
  sourceNames: string[]
  makeADifference: { label: string; url: string }[]
  parentId: string | null
  publishedStoryCount?: number
  children?: PublicIssue[]
  parent?: { id: string; name: string; slug: string } | null
}

/** `GET /api/stories`'s query (`publicStoryQuerySchema` on the server); the date bounds are ISO date-times with a zone. */
export interface StoryListParams {
  page?: number
  pageSize?: number
  issueSlug?: string
  search?: string
  emotionTags?: string
  publishedSince?: string
  publishedBefore?: string
  minRelevance?: number
}

export interface HomepageData {
  issues: PublicIssue[]
  storiesByIssue: Record<string, { uplifting: PublicStory[]; calm: PublicStory[]; negative: PublicStory[] }>
  /** The open ongoing stories the sections may show (absent from a backend before them; empty while off). */
  ongoing?: ServedHomepageOngoing[]
}

export const publicApi = {
  homepage: () => request<HomepageData>('/homepage'),

  stories: {
    list: (params?: StoryListParams) => request<PaginatedResponse<PublicStory>>(`/stories${toQueryString((params || {}) as Record<string, unknown>)}`),
    get: (slug: string) => request<PublicStoryDetail>(`/stories/${slug}`),
    related: (slug: string, limit = 4) => request<PublicStory[]>(`/stories/${slug}/related?limit=${limit}`),
    cluster: (slug: string) => request<{ sources: { feedTitle: string; sourceUrl: string }[] }>(`/stories/${slug}/cluster`),
    /** The newsletter issue and podcast episode the story appeared in, each null when none. */
    appearances: (slug: string) => request<PublicStoryAppearances>(`/stories/${slug}/appearances`),
    /** The story's context cards, each with its place on the page; no boxes for a story without context. */
    context: (slug: string) => request<StoryContextView>(`/stories/${slug}/context`),
    /** The compact timeline of the ongoing story the story is in; `timeline: null` when there is none or overviews are off. */
    timeline: (slug: string) => request<{ timeline: PublicStoryTimeline | null }>(`/stories/${slug}/timeline`),
    /** The glossary entries shown beside the story; none while the glossary is off. */
    glossary: (slug: string) => request<PublicStoryGlossary>(`/stories/${slug}/glossary`),
  },

  /** The glossary (`.context/glossary.md`, "Public"): `on: false` and no entry while switched off. */
  glossary: {
    list: () => request<PublicGlossaryList>('/glossary'),
    /** 404 while switched off, or for an entry not shown. */
    get: (slug: string) => request<PublicGlossaryPage>(`/glossary/${encodeURIComponent(slug)}`),
  },

  issues: {
    list: () => request<PublicIssue[]>(`/issues`),
    get: (slug: string) => request<PublicIssue>(`/issues/${slug}`),
  },

  /** Ongoing stories (`.context/overviews.md`, "Public"): `on: false` and none while switched off. */
  overviews: {
    /** The first `limit` public ongoing stories when given; `0` answers only whether the module is on. */
    list: (limit?: number, issue?: string) =>
      request<Omit<PublicOverviewList, 'overviews'> & { overviews: ServedOverviewListItem[] }>(`/overviews${toQueryString({ limit, issue })}`),
    /** 404 while switched off, or for one that is not public. */
    get: (slug: string) => request<PublicOverview>(`/overviews/${encodeURIComponent(slug)}`),
  },

  /** A podcast show (the main one by default): show information and published episodes, newest first. 404 for a show that is not public. */
  podcast: (edition: PodcastEdition = 'full') => request<PublicPodcastResponse>(`/podcast${edition === 'full' ? '' : toQueryString({ edition })}`),

  /** One published episode with its readable transcript (404 unless published). */
  podcastEpisode: (id: string) => request<PublicPodcastEpisodeDetail>(`/podcast/episodes/${encodeURIComponent(id)}`),

  /** Published newsletter issues, newest first (the web archive): both editions', or one edition's. */
  newsletterArchive: (page = 1, edition?: NewsletterEdition) =>
    request<PaginatedResponse<PublicNewsletterIssueSummary>>(`/newsletters${toQueryString({ page, edition })}`),

  /** One published newsletter issue's web edition; 404 unless published. */
  newsletterIssue: (slug: string) => request<PublicNewsletterIssue>(`/newsletters/${encodeURIComponent(slug)}`),

  sources: () => request<{ byRegion: Record<string, string[]>; byIssue: Record<string, string[]>; totalCount: number }>('/sources'),

  /** `edition`: the edition chosen in the form, sent only when the token offered the choice. */
  subscribe: (data: { email: string; website?: string; formToken?: string; turnstileToken?: string; edition?: NewsletterEdition }) =>
    request<{ success: boolean; message: string }>('/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),

  /** A signup form token; `editionChoice`: the form offers the two editions (the server has them open). */
  getSubscribeToken: () => request<{ token: string; editionChoice?: boolean }>('/subscribe/token'),

  /**
   * Switch a subscriber, named by the contact id of an issue's footer link, to an edition. A refusal
   * is an ApiError whose `code` says why: `closed`, `broken_link`, `unknown_contact`, `not_subscribed`.
   */
  switchEdition: (data: { contactId: string; edition: NewsletterEdition }) =>
    request<{ success: true; edition: NewsletterEdition }>('/subscribe/edition', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),

  confirmSubscription: (data: { token: string; email: string }) =>
    request<{ success: boolean; reason?: string }>('/subscribe/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),

  getFeedbackToken: () => request<{ token: string }>('/feedback/token'),

  /**
   * `success: false` with a message when the human check refuses (`.context/public-website.md`,
   * "Feedback"). A report names the story or the ongoing story it is about, at most one.
   */
  submitFeedback: (data: {
    category: string
    message: string
    email?: string
    website?: string
    storyId?: string
    overviewId?: string
    formToken?: string
    turnstileToken?: string
  }) =>
    request<{ success: boolean; message?: string }>('/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
}
