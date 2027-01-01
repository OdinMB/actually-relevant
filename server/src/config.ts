import { loadCharterLimits } from './lib/charterLimits.js'
import { loadNewsletterChoiceLimits } from './lib/newsletterChoiceLimits.js'
import type { NoticeKind } from './lib/noticeKinds.js'
import { resolveOpenAiEndpoints } from './lib/openaiEndpoints.js'
import { siteDomain, siteProfile } from './lib/siteProfile.js'

/** An overview's title and charter limits, shared with the admin's forms (shared/overviewCharterLimits.json). */
const charterLimits = loadCharterLimits()

/** What an editor may ask of a newsletter's longlist and selection, shared with the admin's forms (shared/newsletterChoiceLimits.json). */
const newsletterChoiceLimits = loadNewsletterChoiceLimits()

/** Every `reasoning_effort` value an OpenAI model accepts; each model accepts a subset (see createChatModel). */
export const REASONING_EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number]

/**
 * Parse a reasoning-effort env value. Unset or empty → fallback; anything
 * outside REASONING_EFFORTS throws at startup, because a typo would otherwise
 * reach the API and fail every call on that tier.
 */
export function parseEffort(value: string | undefined, fallback: ReasoningEffort, varName: string): ReasoningEffort {
  if (value === undefined || value === '') return fallback
  const effort = REASONING_EFFORTS.find(e => e === value)
  if (!effort) {
    throw new Error(`${varName}="${value}" is not a reasoning effort; expected one of ${REASONING_EFFORTS.join(', ')}`)
  }
  return effort
}

/** USD per 1M tokens: uncached input, a cache read, a cache write (instead of `input`), output. */
export interface ModelPrice {
  input: number
  cached: number
  cacheWrite: number
  output: number
}

export const COOKIE_SAME_SITE_VALUES = ['strict', 'lax', 'none'] as const
export type CookieSameSite = (typeof COOKIE_SAME_SITE_VALUES)[number]

/**
 * Parse a cookie SameSite override. Unset or empty → undefined (the caller's
 * environment default applies); anything else outside the three values throws
 * at startup, since a typo would silently break every admin session.
 */
export function parseSameSite(value: string | undefined, varName: string): CookieSameSite | undefined {
  if (value === undefined || value === '') return undefined
  const sameSite = COOKIE_SAME_SITE_VALUES.find(v => v === value.toLowerCase())
  if (!sameSite) {
    throw new Error(`${varName}="${value}" is not a SameSite value; expected one of ${COOKIE_SAME_SITE_VALUES.join(', ')}`)
  }
  return sameSite
}

/**
 * Parse a whole-number env override (a count, a size, a duration in ms or hours). Unset or empty →
 * fallback; anything but plain digits, or a value below `min`, throws at startup. A bare parseInt
 * would turn a typo such as `60s` into NaN (or quietly read `60`), and the setting would misbehave
 * at run time instead of refusing the deploy. `min` is 1 unless 0 is a meaningful value (a delay,
 * a cache max-age, a disabled grace window).
 */
export function parseWholeNumber(value: string | undefined, fallback: number, varName: string, min = 1): number {
  if (value === undefined || value === '') return fallback
  if (!/^\d+$/.test(value) || Number(value) < min) {
    throw new Error(`${varName}="${value}" is not a whole number of at least ${min}`)
  }
  return Number(value)
}

/** Parse a fraction override between 0 and 1 inclusive (a ratio). Unset or empty → fallback; else throws at startup. */
export function parseFraction(value: string | undefined, fallback: number, varName: string): number {
  if (value === undefined || value === '') return fallback
  const n = Number(value)
  if (!/^\d*\.?\d+$/.test(value) || n > 1) {
    throw new Error(`${varName}="${value}" is not a number between 0 and 1`)
  }
  return n
}

/** Parse an override that must be one of a fixed set of values. Unset or empty → fallback; else throws at startup. */
export function parseOneOf<T extends string>(value: string | undefined, fallback: T, allowed: readonly T[], varName: string): T {
  if (value === undefined || value === '') return fallback
  const match = allowed.find(v => v === value)
  if (!match) {
    throw new Error(`${varName}="${value}" is not one of ${allowed.join(', ')}`)
  }
  return match
}

/**
 * Where the chat models and embeddings are sent (`.context/llm-analysis.md`, "Using another
 * provider"); throws at startup on a malformed or unsafe address (lib/openaiEndpoints.ts).
 */
const openAiEndpoints = resolveOpenAiEndpoints({
  OPENAI_BASE_URL: process.env.OPENAI_BASE_URL,
  OPENAI_API_BASE: process.env.OPENAI_API_BASE,
  OPENAI_EMBEDDINGS_BASE_URL: process.env.OPENAI_EMBEDDINGS_BASE_URL,
  OPENAI_EMBEDDINGS_API_KEY: process.env.OPENAI_EMBEDDINGS_API_KEY,
})

export interface EditionSegments {
  /** Plunk segment of the full edition's subscribers ('' while the editions are not open). */
  fullEditionSegmentId: string
  /** Plunk segment of Actually Uplifting's subscribers ('' while the editions are not open). */
  upliftingSegmentId: string
}

/**
 * Parse the two edition segment ids (ADR-0052), which together are the switch that opens the
 * editions: both unset is closed, both set is open. Throws at startup on one without the other, on
 * the same id twice, and on an id equal to the test segment, any of which would send an issue to the
 * wrong people.
 */
export function parseEditionSegments(fullValue: string | undefined, upliftingValue: string | undefined, testSegmentId: string): EditionSegments {
  const full = fullValue?.trim() ?? ''
  const uplifting = upliftingValue?.trim() ?? ''
  if (!full && !uplifting) return { fullEditionSegmentId: '', upliftingSegmentId: '' }
  if (!full || !uplifting) {
    throw new Error('PLUNK_FULL_EDITION_SEGMENT_ID and PLUNK_UPLIFTING_SEGMENT_ID open the editions together: set both or neither')
  }
  if (full === uplifting) throw new Error('PLUNK_FULL_EDITION_SEGMENT_ID and PLUNK_UPLIFTING_SEGMENT_ID name the same segment')
  if (testSegmentId && (full === testSegmentId || uplifting === testSegmentId)) {
    throw new Error('An edition segment id is PLUNK_TEST_SEGMENT_ID: the test segment never receives a live issue')
  }
  return { fullEditionSegmentId: full, upliftingSegmentId: uplifting }
}

const plunkTestSegmentId = process.env.PLUNK_TEST_SEGMENT_ID || ''
const editionSegments = parseEditionSegments(process.env.PLUNK_FULL_EDITION_SEGMENT_ID, process.env.PLUNK_UPLIFTING_SEGMENT_ID, plunkTestSegmentId)

export interface JobLeaseTiming {
  leaseSeconds: number
  leaseRenewMs: number
}

/**
 * Parse TRUST_PROXY, the number of proxy hops Express trusts when deriving
 * req.ip from X-Forwarded-For. Unset or empty → 1; anything but a plain
 * non-negative integer throws at startup, so a typo cannot silently become a
 * different trust level. `true` and address lists are rejected on purpose:
 * `true` trusts every entry a visitor sends.
 */
export function parseTrustProxyHops(value: string | undefined): number {
  if (value === undefined || value === '') return 1
  if (!/^\d+$/.test(value)) {
    throw new Error(`TRUST_PROXY="${value}" is not a hop count; expected a non-negative integer`)
  }
  return Number(value)
}

/**
 * Parse the cross-instance job lease timing (ADR-0020). Defaults: a 2-minute lease renewed every
 * 30 seconds. Throws at startup on a value that is not a positive whole number of seconds, or on a
 * renewal interval longer than half the lease, which would leave a run fewer than two renewal
 * chances before its lease runs out and let another process start the same job mid-run.
 */
export function parseJobLeaseTiming(leaseValue: string | undefined, renewValue: string | undefined): JobLeaseTiming {
  const leaseSeconds = parseWholeNumber(leaseValue, 120, 'JOB_LEASE_SECONDS')
  const renewSeconds = parseWholeNumber(renewValue, 30, 'JOB_LEASE_RENEW_SECONDS')
  if (renewSeconds * 2 > leaseSeconds) {
    throw new Error(`JOB_LEASE_RENEW_SECONDS=${renewSeconds} must be at most half of JOB_LEASE_SECONDS=${leaseSeconds}`)
  }
  return { leaseSeconds, leaseRenewMs: renewSeconds * 1000 }
}

/** Canonical public URL for the site; one default (the site profile's) for every setting built on it. */
const siteUrl = process.env.SITE_URL || siteProfile.siteUrl

/** Public API requests per window and client IP; the keyed limit defaults to ten times it. */
const publicRateLimitMax = parseWholeNumber(process.env.RATE_LIMIT_PUBLIC_MAX, 100, 'RATE_LIMIT_PUBLIC_MAX')

// The `get` settings below read the environment when used, not when config.ts loads, as their
// callers did before they moved here: tests set these variables after import.
export const config = {
  /** NODE_ENV is `production` (Render). */
  get isProduction(): boolean {
    return process.env.NODE_ENV === 'production'
  },
  /** Port the server listens on; Render sets PORT. */
  port: parseWholeNumber(process.env.PORT, 3001, 'PORT'),
  /** The admin and public site's origin, allowed by CORS beside the local dev origins ('' = none). */
  get frontendUrl(): string {
    return process.env.FRONTEND_URL || ''
  },
  log: {
    dir: process.env.LOG_DIR || 'logs',
    retentionDays: parseWholeNumber(process.env.LOG_RETENTION_DAYS, 14, 'LOG_RETENTION_DAYS'),
    /** Unset: `info` in production, `debug` elsewhere. */
    level: process.env.LOG_LEVEL || '',
  },
  /**
   * Proxy hops between the visitor and the server (Cloudflare, then Render's proxies).
   * Too low: req.ip is a proxy address and visitors share every rate-limit bucket.
   * Too high: a visitor picks their own bucket via X-Forwarded-For, bypassing limits.
   * Set it to the count `GET /health/client-ip` confirms; see .context/deployment.md.
   */
  trustProxyHops: parseTrustProxyHops(process.env.TRUST_PROXY),
  auth: {
    /**
     * A refresh token presented again within this long after it was rotated is
     * treated as a lost response (reload mid-refresh, two tabs, network drop) and
     * gets a fresh token in the same family; later reuse still revokes the family.
     */
    refreshReuseGraceMs: parseWholeNumber(process.env.AUTH_REFRESH_REUSE_GRACE_MS, 60_000, 'AUTH_REFRESH_REUSE_GRACE_MS', 0),
    /**
     * SameSite for the refresh cookie. Unset: 'none' in production (API on a
     * different site from the admin), 'strict' in development. Set 'strict' once
     * the API is served from the same site as the admin (see .context/authentication.md).
     */
    cookieSameSite: parseSameSite(process.env.AUTH_COOKIE_SAMESITE, 'AUTH_COOKIE_SAMESITE'),
    /** Signs access tokens; signing and verifying throw while it is unset. */
    get jwtSecret(): string {
      return process.env.JWT_SECRET || ''
    },
    /**
     * Static key for public API consumers ('' = no key accepted). Sent as `Authorization: Bearer
     * <key>`, it raises the public API's rate limit (`rateLimit.publicApiKeyMax`); it grants no access.
     */
    get publicApiKey(): string {
      return process.env.PUBLIC_API_KEY || ''
    },
    // The settings below are security choices with no env override on purpose: changing one is a
    // reviewed code change (.context/authentication.md), not a dashboard edit.
    /** Lifetime of an access token (jsonwebtoken `expiresIn`). */
    accessTokenExpiry: '15m',
    /** Lifetime of a refresh token, and the refresh cookie's maxAge. */
    refreshTokenLifetimeMs: 24 * 60 * 60 * 1000,
    /** bcrypt cost for stored password hashes. */
    bcryptRounds: 12,
  },
  /**
   * Who this site is (shared/site-profile.json, `.context/site-profile.md`): its name, operator,
   * crawler identity, donation page, social profiles, podcast identity and topic areas. Code reads
   * it here; the settings below that take a value from it keep their environment overrides.
   */
  site: siteProfile,
  /** The site profile's address as copy writes it, without the scheme ("actuallyrelevant.news"); never SITE_URL's. */
  siteDomain: siteDomain(siteProfile),
  /** Canonical public URL for the site — used in social media posts, RSS feeds, sitemaps, etc. */
  siteUrl,
  /** Public API origin: the OpenAPI spec's server and absolute og:image URLs (crawlers need them absolute). */
  apiUrl: process.env.API_URL || siteProfile.apiUrl,
  /**
   * The project's donation page and social profiles, linked from the newsletter email, from the site
   * profile (shared/site-profile.json), which the client reads too. '' = none: the link, and for
   * `kofi` the whole donation ask, is left out.
   */
  links: {
    kofi: siteProfile.support?.url ?? '',
    // This site's profile names the Bluesky account by its DID, which never changes, so the link survives a
    // handle change (.context/bluesky.md, "Domain handle")
    blueskyProfile: siteProfile.social.bluesky ?? '',
    mastodonProfile: siteProfile.social.mastodon ?? '',
  },
  /**
   * Donation ask, one wording for the newsletter email, the podcast show notes and the feed's funding
   * label (owner-approved, 2026-11-01: no specific cost figures), from the site profile; shown only
   * while `links.kofi` is set. The site's own buttons keep their copy in the client.
   */
  donation: {
    cta: siteProfile.support?.cta ?? '',
    pitch: siteProfile.support?.pitch ?? '',
  },
  /**
   * AI usage preference (IETF AIPREF draft vocabulary): AI search may use the content, AI model
   * training may not (owner, 2026-10-25). Sent as the Content-Usage header on every API response;
   * client/public/robots.txt and the static site's headers in render.yaml state the same (app.test.ts).
   */
  contentUsage: 'train-ai=n, search=y',
  /** Public client (frontend) URL — used to build links the visitor clicks, e.g. the subscription confirmation page. */
  clientUrl: process.env.CLIENT_URL || siteProfile.siteUrl,
  database: {
    // Interactive-transaction execution timeout. Prisma's default is 5000ms, which the
    // bulk publish path exceeded on the remote DB when the `selected` backlog was large.
    // 15s is generous headroom for the (now single-statement) slug + status writes while
    // still failing fast rather than pinning a connection from the small pool for too long.
    transactionTimeoutMs: parseWholeNumber(process.env.DB_TRANSACTION_TIMEOUT_MS, 15_000, 'DB_TRANSACTION_TIMEOUT_MS'),
    // How long a transaction waits for a pooled connection before failing (Prisma's default is
    // 2s). Concurrent analysis workers share a small pool, so a brief wait is normal, not an error.
    transactionMaxWaitMs: 10_000,
    // Status moves other than publishing run in transactions of at most this many stories, so
    // one move never holds a transaction over a whole backlog (the selection job's
    // below-threshold rejection). The vectors live in `story_embeddings`, so a status write no
    // longer re-inserts them into the HNSW index (ADR-0051, `.context/embeddings.md`).
    moveChunkSize: 100,
  },
  llm: {
    // GPT-6 defaults from the 2026-09-24 model eval (.context/model-eval.md). The
    // rating, dedup, social, assessment and selection prompts are tuned for these
    // models: overriding a tier back to a gpt-5 model without the matching prompts
    // shifts ratings and dedup (.context/llm-analysis.md). The large tier moved from
    // gpt-6-sol to gpt-6.1-sol on 2026-10-27, pending the owner's large-tier eval.
    models: {
      small: {
        name: process.env.OPENAI_MODEL_SMALL || 'gpt-6-luna',
        reasoningEffort: parseEffort(process.env.OPENAI_EFFORT_SMALL, 'low', 'OPENAI_EFFORT_SMALL'),
      },
      medium: {
        name: process.env.OPENAI_MODEL_MEDIUM || 'gpt-6-luna',
        reasoningEffort: parseEffort(process.env.OPENAI_EFFORT_MEDIUM, 'medium', 'OPENAI_EFFORT_MEDIUM'),
      },
      large: {
        name: process.env.OPENAI_MODEL_LARGE || 'gpt-6.1-sol',
        reasoningEffort: parseEffort(process.env.OPENAI_EFFORT_LARGE, 'medium', 'OPENAI_EFFORT_LARGE'),
      },
    },
    /**
     * An OpenAI-compatible server the chat models go to instead of OpenAI (OPENAI_BASE_URL, else
     * OPENAI_API_BASE: OpenRouter, Azure OpenAI's v1 endpoint, Ollama, vLLM, LM Studio, LiteLLM);
     * undefined, as production is assumed to run (open question q5, `.context/ai-transparency.md`), is
     * OpenAI's own API. `.context/llm-analysis.md`, "Using another provider".
     */
    baseUrl: openAiEndpoints.chatBaseUrl,
    delayMs: parseWholeNumber(process.env.LLM_DELAY_MS, 500, 'LLM_DELAY_MS', 0),
    /**
     * USD per 1M tokens at standard pricing, from the eval's verified table (scripts/eval/models.ts).
     * A job's cost on the Jobs page (lib/runUsage.ts) and story research's cost both read it; a model
     * without a row is counted as an unpriced call. `cacheWrite` is what an input token written to
     * the prompt cache costs instead of `input`: 1.25 times it from GPT-5.6 on (30-minute lifetime).
     * Check the live pricing page before budgeting.
     */
    modelPrices: {
      'gpt-6-luna': { input: 0.1, cached: 0.01, cacheWrite: 0.125, output: 0.5 },
      'gpt-6-sol': { input: 2.0, cached: 0.2, cacheWrite: 2.5, output: 10.0 },
      'gpt-6.1-sol': { input: 2.0, cached: 0.2, cacheWrite: 2.5, output: 10.0 },
      'text-embedding-3-small': { input: 0.02, cached: 0.02, cacheWrite: 0.02, output: 0 },
    } as Record<string, ModelPrice | undefined>,
    /**
     * OpenAI flex processing (.context/llm-analysis.md, "Flex processing"), used by a job whose Flex
     * switch is on: half the token price, slower answers, and calls OpenAI may refuse with 429 when
     * busy (not charged). A refused call is tried at flex `attempts` times in all, waiting
     * `retryDelaysMs` between tries, then sent at standard price. Every model call waits up to
     * `timeoutMs` for its answer, the 15 minutes OpenAI's flex guide uses.
     */
    flex: {
      /** Flex is OpenAI's own service tier: asked for only while the chat models go to api.openai.com, by default or by name. */
      offered: openAiEndpoints.chatAtOpenAi,
      priceFactor: 0.5,
      attempts: 3,
      retryDelaysMs: [5_000, 30_000],
      timeoutMs: 15 * 60_000,
    },
  },
  preassess: {
    batchSize: 10,
    contentMaxLength: 1200,
    modelTier: 'medium' as const,
  },
  assess: {
    contentMaxLength: 4000,
    fullAssessmentThreshold: 5,
    modelTier: 'medium' as const,
  },
  selection: {
    maxGroupSize: parseWholeNumber(process.env.SELECT_MAX_GROUP_SIZE, 20, 'SELECT_MAX_GROUP_SIZE'),
    ratio: parseFraction(process.env.SELECT_RATIO, 0.5, 'SELECT_RATIO'),
    relevanceMin: parseWholeNumber(process.env.SELECT_RELEVANCE_MIN, 5, 'SELECT_RELEVANCE_MIN', 0),
    modelTier: 'large' as const,
  },
  publish: {
    // Bulk publish processes the `selected` backlog in chunks of this size so the
    // per-chunk embedding fetch and slug-locked transaction stay bounded — a large
    // backlog publishes over several bounded passes rather than one unbounded one.
    chunkSize: parseWholeNumber(process.env.PUBLISH_CHUNK_SIZE, 100, 'PUBLISH_CHUNK_SIZE'),
  },
  /** Story research: the admin action and the pipeline step (.context/story-research.md). */
  research: {
    /**
     * Tavily's key, and the switch: research is off while it is empty. Read at call time. It is the
     * only switch: with it set, runs may be applied and the research step applies its verdicts
     * (owner decision 2026-11-14: no apply gate and no shadow mode).
     */
    get tavilyApiKey(): string {
      return process.env.TAVILY_API_KEY || ''
    },
    /** USD all runs started in a UTC month may cost together (runs of deleted stories included). */
    monthlyCapUsd: parseWholeNumber(process.env.RESEARCH_MONTHLY_CAP_USD, 30, 'RESEARCH_MONTHLY_CAP_USD'),
    /** A run's ceiling, reserved against the cap when it starts (about five times the expected cost). */
    maxRunUsd: 0.25,
    /**
     * The reasoning effort of the steps that only copy what a source states into fields (research's
     * extraction, a pass's gap-search extraction and its structure call), on their tier's model in
     * place of the tier's own effort (`passStepEffort`). The other steps keep their tier's. `low`
     * since 2026-11-25: on the eval's tune half, facts the judge called changed against their source
     * fell from 79 of 300 at `none` to 57 at `low`, and a pass's extraction call cost $0.00063
     * instead of $0.00047 (.context/prompting.md). It was `none` from 2026-11-18, a research cost
     * change. A model that does not take the effort set here fails the call.
     */
    extractionEffort: parseEffort(process.env.RESEARCH_EXTRACTION_EFFORT, 'low', 'RESEARCH_EXTRACTION_EFFORT'),
    /**
     * What an extraction reads of a source, and how many of the facts it answers are kept. The story's
     * own article (S0) is read further and may give more facts (owner decision 2026-11-25): two thirds
     * of own articles are longer than 4,000 characters (median 5,416, 90th percentile 12,477); of
     * those cut, 31% already gave 8 facts, and in 69% the last fact came from the final quarter of the
     * text read. `other` is every other source: cluster members, neighbours and search results, whose
     * search service already returns the matched passages. Our own stored texts end at a sentence end
     * (`cutAtSentenceEnd`), a search result's text keeps its hard cut (`selectedText`). See
     * `.context/story-research.md`, "What the extraction records".
     */
    sourceLimits: {
      original: { textChars: 12_000, facts: 12 },
      other: { textChars: 4_000, facts: 8 },
    },
    /**
     * The copying check flags a run of this many consecutive words or more that a draft's item shares
     * with one outside source's wording or with one of its fact statements (`checkCopying`). Shorter
     * runs collide with the scope rule, which has a figure repeated exactly as its fact states it; a
     * lower bar is the legal reviewer's call, read against the runs' recorded `longestRuns`.
     */
    copiedRunWords: 12,
    /**
     * Repair rounds after the first check (owner decision 2026-11-13): each rewrites only the items
     * still failing and checks them again; what still fails after the last is dropped, or ends the run.
     */
    repairRounds: 2,
    /** Pay-as-you-go price per credit; Tavily's free credits are counted as paid. */
    tavilyUsdPerCredit: 0.008,
    /**
     * USD per 1M tokens: `config.llm.modelPrices`, at standard pricing even for a call made at flex, so
     * the research cost stays an upper bound. A step whose model has no row is refused before the run
     * starts, so a tier override never runs uncounted.
     */
    get modelPrices(): Record<string, ModelPrice | undefined> {
      return config.llm.modelPrices
    },
    /**
     * A call to a model without the cache controls (`lib/promptCache.ts`) counts its uncached input at
     * this factor, an upper bound: OpenAI's default may write it to the cache unasked. A call with the
     * controls is priced as billed, its cache writes at their own price (`researchCost.ts`).
     */
    cacheWriteFactor: 1.25,
    /**
     * A `running` run older than this was cut off by a restart, and is marked failed. Above a live run's
     * worst case (model calls at flex, which may wait up to `config.llm.flex.timeoutMs` each and are
     * retried, Tavily with its retries), so a slow run is never marked interrupted while it still works.
     */
    staleRunMinutes: 120,
    /** Runs the admin lists per story, newest first. */
    runsListed: 10,
    /**
     * Stories one bulk research action from the stories list takes. A bulk Research
     * (services/researchBatch.ts) researches them `pipeline.concurrency` at a time, each reserved when
     * its turn comes; 50 runs cost at most $12.50 at their ceiling. A bulk "Use researched versions"
     * (services/researchApplyBatch.ts) applies them one at a time in the request, one embedding call each.
     */
    bulkMaxStories: 50,
    /** The research step, the `research_stories` job (jobs/researchStories.ts; .context/story-research.md, "The pipeline step"). */
    pipeline: {
      /** Selected stories one run of the job researches. */
      perRun: parseWholeNumber(process.env.RESEARCH_PIPELINE_PER_RUN, 20, 'RESEARCH_PIPELINE_PER_RUN'),
      /**
       * Stories one run researches at once, so a day's selection is done well before publishing
       * (daily at 02:20 and 02:45 UTC). Each run reserves its ceiling under the advisory lock, one
       * after another, so runs side by side never pass the monthly cap.
       */
      concurrency: 4,
      /**
       * While the job is enabled, the publish gate's longest hold: it holds a selected story for its research
       * only this long after the story entered `selected` (`selectedAt`); after that the next publish
       * run takes it single-source. With both jobs daily, a story the 02:45 publish holds goes out at
       * the next day's run, researched or not: a hold lasts one publish cycle at most. The gate's hold
       * for context cards (`awaitingContext`, while `build_story_context` is enabled) has the same bound,
       * in a publish run on its own only.
       */
      maxWaitMinutes: 120,
    },
    /**
     * The research pass, one repeatable step over one evidence pool per story, which replaces the
     * research step and story context once the owner switches on `research_pass`
     * (services/researchPass.ts; .context/research-passes.md). Its spend counts against `monthlyCapUsd`.
     */
    pass: {
      /** A pass's ceiling, reserved against the cap when it starts: about twice a pass's target ($0.16 first, $0.12 later). */
      firstPassUsd: 0.4,
      laterPassUsd: 0.25,
      /** Selected stories one run of the job takes, and how many at once (an editor's bulk pass too). */
      perRun: parseWholeNumber(process.env.RESEARCH_PASS_PER_RUN, 20, 'RESEARCH_PASS_PER_RUN'),
      concurrency: parseWholeNumber(process.env.RESEARCH_PASS_CONCURRENCY, 4, 'RESEARCH_PASS_CONCURRENCY'),
      /**
       * The step records the failed-stories notice when more than `jobs.failureShare.share` of the
       * stories a run took failed technically, from this many stories on (`jobs/researchPass.ts`).
       */
      failedStoriesMin: 5,
      /**
       * A `running` pass older than this was cut off by a restart, and is marked failed; in the
       * scheduling process, so is one started before the process did (`lib/runCutOff.ts`). A pass makes
       * research's calls and then context's, each worst case within its own stale limit
       * (`research.staleRunMinutes`, `storyContext.staleRunMinutes`), and may try a second time under
       * the same row: twice both.
       */
      staleRunMinutes: parseWholeNumber(process.env.RESEARCH_PASS_STALE_RUN_MINUTES, 480, 'RESEARCH_PASS_STALE_RUN_MINUTES'),
    },
  },
  /**
   * Story context, the `build_story_context` step between research and publishing
   * (jobs/buildStoryContext.ts; .context/story-context.md). Web search goes through research's Tavily
   * key and price. A run takes every story it owes, with no limit: the night's stories bound it; the
   * publish gate holds a story for its cards at most `research.pipeline.maxWaitMinutes`.
   */
  storyContext: {
    /** Stories published this many days back or fewer, without a context run, are filled in after publishing (the step's second part). */
    lookbackDays: 3,
    /** Stories one run builds at once. */
    concurrency: 3,
    searchDepth: 'basic' as const,
    resultsPerSearch: 5,
    /** Sources one query adds at most, and one story at most in all. */
    perQuerySources: 2,
    maxNewSources: 5,
    /** A query asked this many days ago or fewer is answered from `context_search_cache`, at no credit cost. */
    searchReuseDays: 7,
    /** A search that wants recent data starts this many days before the story's day. */
    recentDays: 30,
    /** How long a `fast` and a `slow` fact stay current from their as-of date (a `fixed` one always does). */
    fastValidDays: 14,
    slowValidDays: 365,
    /**
     * A `running` run older than this was cut off by a restart, and is marked failed, as research's are;
     * in the scheduling process, so is one started before the process did (`storyContextStale.ts`).
     */
    staleRunMinutes: 120,
    /**
     * The step records the failed-stories notice when more than `jobs.failureShare.share` of the
     * stories a run took failed technically, from this many stories on (`jobs/buildStoryContext.ts`).
     */
    failedStoriesMin: 5,
    /** Fact-check items per call. */
    checkBatchSize: 25,
    /**
     * What the write may return, held in code as its prompt states it (`structuralBoxes`): boxes,
     * one per slot; sentences a box; tiles a box.
     */
    maxBoxes: 6,
    maxSentences: 3,
    maxTiles: 4,
    /** Earlier stories' facts offered again at most, newest first, so the prompts stay their size. */
    maxReusedFacts: 30,
    /**
     * Where a box without an editor's place goes when a page is served (`placeBoxes`): `model`, the
     * place the write call chose; `random`, a seeded draw among the paragraphs and points citing one of
     * its sources; `section`, all in More context. Read when served, so a change reaches every story.
     */
    placement: parseOneOf(process.env.STORY_CONTEXT_PLACEMENT, 'model', ['model', 'random', 'section'] as const, 'STORY_CONTEXT_PLACEMENT'),
    /** Notes beside story paragraphs and beside Why This Matters points at most, one per paragraph or point. */
    notesInText: 2,
    notesByPoints: 2,
  },
  /**
   * Ongoing-story overviews, the `link_overviews` step after publishing (jobs/linkOverviews.ts;
   * .context/overviews.md). Code constants: the evals tune them (`eval:overviews --steps link`), and
   * the step runs only while its gate is open and its job enabled (services/overviewGate.ts; the stands
   * also wait for their own gate, services/overviewStandsGate.ts). Every window counts back from
   * the story's own publication date.
   */
  overviews: {
    /** The farthest cosine distance at which a published story counts as a neighbour. */
    maxDistance: 0.45,
    /** Neighbours read per story, nearest first, before grouping. */
    neighbourLimit: 40,
    /**
     * Candidate overviews the link call sees at most, ranked by their nearest member, each with its
     * `candidateEntries` newest entries published by the story's date: the one count of an overview's
     * newest entries a prompt shows, the link call's and the sandbox's alike.
     */
    candidateOverviews: 5,
    candidateEntries: 5,
    /** A story's usable pool facts the link call reads as context, at most. */
    linkFacts: 10,
    /** Unlinked neighbours offered as founding partners at most, and how many days before the story they may be. */
    foundingCandidates: 3,
    foundingWindowDays: 30,
    /** An overview whose newest entry is older than this, before the story, is no candidate; neighbours are read over the same days. */
    memberLookbackDays: 180,
    /** Stories of the night (published within `nightHours`) linked per run, and older owed stories (the backfill) on top. */
    perRun: 60,
    backfillPerRun: 300,
    nightHours: 24,
    /** Published stories this many days back or fewer are owed a link decision (the backfill window). */
    backfillDays: 183,
    /**
     * A story whose link failed or ended in a conflict is linked again this many days (UTC days) after
     * each such attempt in a row, then given up; one held by a frozen overview waits, with no call,
     * until the freeze lifts (`services/overviewOwed.ts`).
     */
    retryAfterDays: [1, 3, 7] as readonly number[],
    /** Link calls in flight at once; writes go one story at a time, oldest first. */
    concurrency: 3,
    /** The step records the failed-stories notice when more than `jobs.failureShare.share` of a run's stories failed technically, from this many stories on. */
    failedStoriesMin: 5,
    /** An open overview with no new entry for this many days is quiet; quiet this long, it closes as faded (owner, 2026-11-18), and reopens when a story belongs. */
    quietAfterDays: 21,
    fadeAfterDays: 120,
    /** More joins than this to one overview, in one night, of stories published within `nightHours`, freeze it and queue a review (a backfill's old stories never count). */
    burstLimit: 5,
    /** A review is due each time the active entries reach one of these counts, and every `reviewEveryDays` while public and not closed. */
    reviewAt: [3, 6, 12, 25, 50] as readonly number[],
    reviewEveryDays: 30,
    /** A reader's "Report an error" from the overview page queues a review at most once per overview in this many days; later reports are stored only. */
    reportReviewEveryDays: 7,
    /** The monthly audit: this many random public overviews reviewed at high effort every `auditEveryDays`, logged and never applied; a failed one waits `failedAuditHours` before it is tried again. */
    auditSize: 5,
    auditEveryDays: 30,
    failedAuditHours: 24,
    /**
     * What an overview's title and charter may hold, whoever writes it (a founding, a review, a
     * re-center, an editor; `services/overviewCharterRules.ts`): a title's, an IN's, each OUT entry's and
     * an END_EVENT's characters, and the OUT entries in all, which every link prompt copies. From
     * shared/overviewCharterLimits.json, which the admin's forms read too.
     */
    maxTitleChars: charterLimits.titleChars,
    maxInChars: charterLimits.inChars,
    maxOutEntries: charterLimits.outEntries,
    maxOutChars: charterLimits.outChars,
    maxEndEventChars: charterLimits.endEventChars,
    /** "Where this stands": facts offered at most (response facts on top), the fewest it is written from, and its sentences and "What's being done" lines at most. */
    maxStandsFacts: 60,
    minStandsFacts: 3,
    maxStandsSentences: 4,
    maxDoingSentences: 2,
    /** `GET /api/overviews` (the layout's "Ongoing" switch and the `/ongoing` index): kept this long in memory, and as the browser's max-age. */
    listCacheSeconds: 300,
    /** The window of an overview's `activity` (services/overviewActivity.ts), the site's activity strip: its stories of this many days back, the rest only counted. */
    activityDays: 183,
    /** `GET /api/overviews/:slug`: a public overview's page, kept this long in memory and as the browser's max-age (a 404 is never cached). */
    pageCacheSeconds: 60,
    /** Whether the step is on (`overviewStepOn`), kept this long in memory so public reads add no query each; a switch change forgets it at once. */
    stepOnCacheSeconds: 30,
    /** The admin's overview page: its newest decisions shown at most (the status history keeps every move), and the overviews the attach picker lists. */
    logSize: 100,
    attachChoices: 200,
    /**
     * Re-centering (`.context/overviews.md`, "Re-centering"; D-RC14, the owner's): every re-center must
     * still cover the anchor, every founding entry and this share of the turning points (rounded up),
     * with the oldest `anchorStandIns` active entries standing in once no founding entry is left; after
     * `maxAutomatedRecenters` applied automated re-centers only an editor re-centers; and an editor's or
     * an Undo's re-center keeps automation off for `editorRecenterLockDays` (D-RC7).
     */
    anchorTurningShare: 2 / 3,
    anchorStandIns: 2,
    maxAutomatedRecenters: 2,
    editorRecenterLockDays: 180,
    /**
     * The automated re-center (D-RC3, D-RC4, D-RC6): an attempt fires on `recenterWiderSignal` stories
     * linked `wider` than the charter, or one reporting that its center moved, since the last attempt;
     * it offers the newest `maxRecenterStories` of the stories flagged or detached by a review in the
     * `recenterLookbackDays` before the development clock; it applies only when both calls keep
     * `recenterKeepShare` of the entries and take in at least `recenterMinJoins` of those stories.
     */
    recenterWiderSignal: 2,
    recenterLookbackDays: 90,
    maxRecenterStories: 10,
    recenterKeepShare: 0.75,
    recenterMinJoins: 2,
    /** The newest active entries whose neighbours name the overviews a re-center must not swallow (`groupCandidates` at the development clock). */
    recenterNeighbourEntries: 3,
    /**
     * A story that points past an open overview waits for its re-center only when the overview has at
     * least this many active entries (ADR-0078, the owner's of 2026-11-23): against a younger one it links
     * as before and may found, so a two-story precursor never stalls a new development (`holdsForRecenter`).
     */
    recenterHoldMinEntries: 3,
    tiers: {
      link: 'small' as const,
      found: 'large' as const,
      foundCheck: 'large' as const,
      stands: 'medium' as const,
      standsCheck: 'small' as const,
      review: 'large' as const,
      recenter: 'large' as const,
      recenterCheck: 'large' as const,
    },
  },
  /** The glossary of recurring terms, the `build_glossary` step (.context/glossary.md). */
  glossary: {
    /** Stories named per call, and named per run at most (the backfill drains at this pace, oldest first). */
    namingBatch: 12,
    namingPerRun: 600,
    /** Terms named in this many stories or more go to the merge call; at most `mergeKeysPerCall` a call, `mergeCallsPerRun` calls a run, and the `mergeHeadwords` most frequent headwords shown. */
    mergeMinStories: 2,
    mergeKeysPerCall: 150,
    mergeCallsPerRun: 4,
    mergeHeadwords: 600,
    /** An entry is written once a term's stories reach `entryMinStories` within `entryWindowDays` (the owner's of 2026-12-03). */
    entryMinStories: 3,
    entryWindowDays: 90,
    /** Entries written per run at most: about $0.03 each, so a run spends about $1.20 at most on them. */
    entriesPerRun: 40,
    /** The web search's sources read per entry, and the facts each may give. */
    sourcesPerEntry: 4,
    factsPerSource: 6,
    /** An entry is shown only when at least this many of its sentences pass the checks. */
    minSentences: 2,
    /** "Helps" calls per run at most; a story with no candidate costs nothing and is not counted. */
    placementCallsPerRun: 800,
    /** Entries beside one story at most, and calls in flight at once. */
    maxPerStory: 3,
    concurrency: 4,
    /** An entry judged in at least `retireMinJudged` stories with "helps" in under `retireHelpsShare` of them retires. */
    retireMinJudged: 12,
    retireHelpsShare: 0.2,
    /** An entry links the public ongoing story that holds at least this many of the stories it helps. */
    timelineMinStories: 3,
    /** Stories an entry's page lists, newest first. */
    pageStories: 20,
    /** How long the job's enabled flag, an entry's page and the list are kept in memory. */
    stepOnCacheSeconds: 30,
    pageCacheSeconds: 60,
    listCacheSeconds: 300,
    /** The step records the failed-items notice when more than `jobs.failureShare.share` of a run's entries or calls failed technically, from this many on. */
    failedItemsMin: 5,
    tiers: {
      naming: 'small' as const,
      merge: 'medium' as const,
      extract: 'small' as const,
      entry: 'large' as const,
      check: 'small' as const,
      helps: 'small' as const,
    },
    /** The measured efforts (2026-12-02): naming and merge at low, the strict "helps" call at medium. */
    efforts: {
      naming: 'low' as const,
      merge: 'low' as const,
      helps: 'medium' as const,
    },
  },
  embedding: {
    model: process.env.EMBEDDING_MODEL || 'text-embedding-3-small',
    // Changing dimensions requires a DB migration to alter the vector(1536) column and rebuild the index.
    // Every request asks for this many and services/embedding.ts refuses a vector of any other length,
    // so EMBEDDING_MODEL must be one that returns 1536 (or shortens to it on request).
    dimensions: 1536,
    /** Where embeddings are sent (OPENAI_EMBEDDINGS_BASE_URL), by default where the chat models go; undefined is OpenAI. */
    baseUrl: openAiEndpoints.embeddingBaseUrl,
    /**
     * A key of their own for that server ('' = OPENAI_API_KEY, which the SDK reads itself); startup is
     * refused without one when embeddings go to another host than the chat models.
     */
    get apiKey(): string {
      return process.env.OPENAI_EMBEDDINGS_API_KEY || ''
    },
    batchSize: parseWholeNumber(process.env.EMBEDDING_BATCH_SIZE, 100, 'EMBEDDING_BATCH_SIZE'),
    concurrency: parseWholeNumber(process.env.EMBEDDING_CONCURRENCY, 5, 'EMBEDDING_CONCURRENCY'),
    delayMs: parseWholeNumber(process.env.EMBEDDING_DELAY_MS, 100, 'EMBEDDING_DELAY_MS', 0),
    // HNSW first candidate batch for filtered vector queries (pgvector's default is 40). The
    // filters run after the index scan, so with 40 a search asking for 50 got 15 back when 30% of
    // embedded stories were published. pgvector 0.8's iterative scan then keeps going until the
    // limit is filled; on older versions this batch is all there is (.context/embeddings.md)
    efSearch: 400,
  },
  crawl: {
    rssItemLimit: parseWholeNumber(process.env.RSS_ITEM_LIMIT, 30, 'RSS_ITEM_LIMIT'),
    httpTimeoutMs: parseWholeNumber(process.env.HTTP_TIMEOUT_MS, 10_000, 'HTTP_TIMEOUT_MS'),
    minContentLength: parseWholeNumber(process.env.MIN_CONTENT_LENGTH, 300, 'MIN_CONTENT_LENGTH', 0),
    // Skip local JSDOM/cheerio parsing for pages larger than this (bytes) and defer
    // to the API extraction tier. A multi-MB HTML string expands ~10-20x as a DOM,
    // and that native memory counts against Render's RSS limit — so a single huge
    // page can OOM the crawl regardless of concurrency. The HTTP fetch is separately
    // capped at 5 MB; this bounds what we hand to the parser. Default 2 MB.
    maxParseBytes: parseWholeNumber(process.env.MAX_PARSE_BYTES, 2 * 1024 * 1024, 'MAX_PARSE_BYTES'),
    // A feed counts as due this long before its interval is up: a crawl ends a few seconds after the
    // run started, so without it a daily feed would miss the next day's run by those seconds, wait
    // for the run after, and drift through the day (crawled every ~30 hours instead of 24)
    dueGraceMinutes: 30,
    staleAfterEmptyCrawls: parseWholeNumber(process.env.STALE_AFTER_EMPTY_CRAWLS, 5, 'STALE_AFTER_EMPTY_CRAWLS'),
    extractionApi: parseOneOf(process.env.EXTRACTION_API, 'diffbot', ['diffbot', 'pipfeed'] as const, 'EXTRACTION_API'),
    diffbotTimeoutMs: parseWholeNumber(process.env.DIFFBOT_TIMEOUT_MS, 15_000, 'DIFFBOT_TIMEOUT_MS'),
    diffbotRateLimit: parseWholeNumber(process.env.DIFFBOT_RATE_LIMIT, 5, 'DIFFBOT_RATE_LIMIT'),
    pipfeedTimeoutMs: parseWholeNumber(process.env.PIPFEED_TIMEOUT_MS, 15_000, 'PIPFEED_TIMEOUT_MS'),
    maxConcurrencyPerDomain: parseWholeNumber(process.env.MAX_CONCURRENCY_PER_DOMAIN, 2, 'MAX_CONCURRENCY_PER_DOMAIN'),
    minDelayPerDomainMs: parseWholeNumber(process.env.MIN_DELAY_PER_DOMAIN_MS, 200, 'MIN_DELAY_PER_DOMAIN_MS', 0),
    localFailThreshold: parseWholeNumber(process.env.LOCAL_FAIL_THRESHOLD, 3, 'LOCAL_FAIL_THRESHOLD'),
    totalFailThreshold: parseWholeNumber(process.env.TOTAL_FAIL_THRESHOLD, 3, 'TOTAL_FAIL_THRESHOLD'),
    /** Extraction API credentials ('' = that tier is skipped). */
    get diffbotToken(): string {
      return process.env.DIFFBOT_TOKEN || ''
    },
    get pipfeedApiKey(): string {
      return process.env.PIPFEED_API_KEY || ''
    },
  },
  /**
   * The publisher opt-out check the crawler runs before it reads an article (services/publisherOptOut.ts;
   * .context/content-extraction.md, "Publisher opt-out check"): each host's robots.txt and tdmrep.json,
   * read once and kept in memory.
   */
  publisherOptOut: {
    /** How long a host's files are trusted once read. */
    cacheHours: 24,
    /** A host whose robots.txt or tdmrep.json could not be read is asked again this soon; meanwhile an unreadable robots.txt skips its articles. */
    retryMinutes: 60,
    /** Hosts kept at once. */
    cacheEntries: 5000,
    /** Each fetch as a whole, body included. */
    fetchTimeoutMs: 5_000,
    /** RFC 9309: a crawler reads at least the first 500 KiB of robots.txt; the rest of a larger file (or tdmrep.json) is ignored. */
    maxFileBytes: 500 * 1024,
  },
  /** Feed favicons, stored in the database and served by GET /api/feeds/:id/favicon (.context/feed-management.md). */
  favicon: {
    /** HTTP cache lifetime of a served favicon, in browsers and mail clients' image proxies. */
    httpCacheSeconds: 86400,
    /** In-memory copies of stored favicons (a few kB each), so page views do not each query the database. */
    memoryCacheMinutes: 60,
    memoryCacheEntries: 1000,
    /** A research source's host where no favicon was found is not looked up again for this long (services/sourceFavicons.ts). */
    sourceNegativeCacheDays: 30,
  },
  // Access classification at extraction (.context/content-extraction.md, "Access classification").
  // A page the publisher marks as not free is `locked` only with evidence of truncation: the
  // extracted words fall below minWordRatio x the page's JSON-LD wordCount, or the extracted text
  // (whitespace collapsed) is shorter than lockedMaxChars. Otherwise it is `metered`.
  paywall: {
    lockedMaxChars: parseWholeNumber(process.env.PAYWALL_LOCKED_MAX_CHARS, 1500, 'PAYWALL_LOCKED_MAX_CHARS', 0),
    minWordRatio: parseFraction(process.env.PAYWALL_MIN_WORD_RATIO, 0.3, 'PAYWALL_MIN_WORD_RATIO'),
  },
  content: {
    storyAssignmentDays: parseWholeNumber(process.env.STORY_ASSIGNMENT_DAYS, 7, 'STORY_ASSIGNMENT_DAYS'),
  },
  newsletter: {
    storiesPerIssue: parseWholeNumber(process.env.NEWSLETTER_STORIES_PER_ISSUE, 2, 'NEWSLETTER_STORIES_PER_ISSUE'),
    selectModelTier: 'large' as const,
    // Weekly job guard: a built automatic issue newer than this blocks the next run.
    // 156 h (6.5 days) covers a Sunday catch-up as early as 00:00 (148 h before the
    // next Saturday 04:00 cron) yet lets a Saturday run started up to 16:00 (>= 156 h
    // before the next one, e.g. a 12:00 retry at 160 h) not block next week's issue.
    minHoursBetweenIssues: 156,
    // An unbuilt automatic draft for this week older than this is a run that was
    // killed mid-pipeline; the next run deletes it and rebuilds.
    abandonedDraftMinutes: 30,
    /**
     * The editions are open (ADR-0052): both Plunk edition segments are set. Until then everything
     * is as before the editions: no choice at signup, no switch link, the full issue goes to all.
     * Read from `plunk` when used, so the two can never disagree.
     */
    get editionsOpen(): boolean {
      return Boolean(config.plunk.fullEditionSegmentId && config.plunk.upliftingSegmentId)
    },
    // An editor's longlist and selection options (services/newsletterLonglist.ts, .context/newsletter-podcast.md,
    // "Story selection"), from shared/newsletterChoiceLimits.json, which the admin's forms read too.
    // maxLonglist bounds the selection prompt and the admin's story list request (its ids travel in
    // one URL); the rest bound what an editor can ask the selection for.
    choice: { ...newsletterChoiceLimits },
    // Actually Uplifting's issue (services/upliftingIssue.ts). Code-only, no env overrides: up to
    // maxStories uplifting stories of the week are all taken; more, and the model picks maxStories.
    uplifting: {
      maxStories: 10,
    },
  },
  // Weekly two-speaker podcast (.context/podcast.md). Constants changed in code, no environment
  // overrides (one exception: `uplifting.enabled`, the second show's switch); on/off is the
  // generate_podcast / publish_podcast job rows in the admin Jobs page.
  podcast: {
    // Derived, never set: dev always runs a dry run, production never does.
    dryRun: process.env.NODE_ENV !== 'production',
    maxStories: 5,
    minStories: 4,
    // "Suggest stories" for a standalone episode: the most relevant published stories matching the
    // finder's filters, at most this many, go to the selection call (the weekly pool is the 7-day window).
    suggestPoolMax: 60,
    selectModelTier: 'large' as const,
    scriptModelTier: 'large' as const,
    // Spoken characters of the whole episode, code-added opener and sign-off and audio tags included.
    // Also the per-episode TTS ceiling. Top raised to 6200 (about 6.5 minutes; owner, 2026-10-06)
    // to fit how long gpt-6-sol writes. Validation only; the prompt states spokenCharAim.
    spokenCharBand: [4200, 6200] as const,
    // The whole-episode length the prompt states (about 4,700 for the model's own turns), set below
    // the band's middle on purpose: gpt-6-sol writes about 20% over its stated aim, so aiming at the
    // middle (5,000 own) overshot the top in 2 of 3 drafts (.context/prompting.md). Measured on
    // gpt-6-sol only; gpt-6.1-sol (the large tier since 2026-10-27) has not been measured yet.
    spokenCharAim: 4900,
    maxTurnChars: 400,
    maxTagsPerTurn: 2,
    maxTitleChars: 80,
    // A segment's opening turn must carry a spoken bridge of at least this many characters.
    minBridgeChars: 40,
    // Automatic (cron) failures in one ISO week before the episode is blocked with an alert.
    maxAttemptsPerWeek: 3,
    // Lease on the stage machine, renewed at every stage (database clock).
    leaseMinutes: 30,
    // Phase 0 outcomes (2026-10-06), used from the audio phase on.
    voiceIdA: 'gOupLcAkjEnguROwi4oS', // Darian – Warm Grounded Storyteller (HOST_A)
    voiceIdB: 'OZ0L6eISlOejga3XjDFt', // Talia – Warm Soft Guide (HOST_B)
    ttsModelId: 'eleven_v4',
    continuityMode: 'text' as const,
    segmentPauseMs: 700,
    chunkMaxChars: 1800,
    // Five Fridays at the band's top (6,200) plus a re-voice and a standalone episode (owner,
    // 2026-10-28; was 32,000). The ElevenLabs balance covers it even at 1 credit per character.
    // The podcast key's own monthly limit in ElevenLabs must be at least this.
    monthlyTtsCharCap: 44000,
    // The show's identity (owner email, audio host, titles, feed GUIDs, artwork, categories, listen
    // links) is the site profile's (shared/site-profile.json, its `podcast` block)
    ownerEmail: siteProfile.podcast.ownerEmail,
    // Audio (phase 2). ElevenLabs returns CBR MP3 at this format; the episode is re-encoded at the bitrate.
    ttsOutputFormat: 'mp3_44100_128',
    ttsSeed: 412026,
    // previous_text / future_text context per side between chunks (ElevenLabs' limit).
    continuityChars: 100,
    audioBitrateKbps: 128,
    loudnessLufs: -16,
    // Dry-run stub voice: silence as long as the characters would take to speak (~6,200 chars ≈ 6.5 min).
    stubCharsPerSecond: 16,
    // Public base URL of the Bunny pull zone (custom hostname, S4). Uploads use a fresh file name per
    // render: the CDN caches a deleted file for up to 30 days, so a path is never reused.
    audioBaseUrl: siteProfile.podcast.audioBaseUrl,
    showTitle: siteProfile.podcast.showTitle,
    // Publishing (phase 3). The feed's public URL is the Render rewrite of /podcast.xml to
    // /api/podcast/feed.xml (.context/seo.md); the API host is not used for it.
    feedPath: '/podcast.xml',
    // podcast:guid, fixed for good: UUIDv5 (Podcasting 2.0 namespace ead4c236-…) of
    // "actuallyrelevant.news/podcast.xml". Never change it, even if the feed moves.
    feedGuid: siteProfile.podcast.feedGuid,
    showAuthor: siteProfile.podcast.showAuthor,
    // podcast:updateFrequency: an RFC 5545 rule for the weekly Saturday episode, and its display text.
    updateFrequency: { rrule: 'FREQ=WEEKLY', label: 'Weekly' },
    // Apple Podcasts categories (owner decision, 2026-10-07): Apple's exact names, a subcategory
    // nested in its parent; the feed escapes them. "Government" replaced "Society & Culture" and
    // "Technology" replaced "Science" (owner, 2026-10-07): Apple wants a subcategory for both, none
    // of which fits the show; Government and Technology have none.
    categories: siteProfile.podcast.categories as { name: string; subcategory?: string }[],
    // Show artwork (itunes:image, required by Apple): 3000x3000 JPEG on Bunny under show/, built
    // deterministically from the brand logo (not AI-generated). A new image gets a new file name,
    // because the CDN caches the old one for up to 30 days.
    artworkUrl: siteProfile.podcast.artworkUrl,
    // Directory listings, in the owner's priority order: Apple, Spotify, YouTube Music, Amazon Music,
    // Pocket Casts, then the rest. Add each as it is listed (Spotify since October, Amazon Music
    // since 2026-12-13; YouTube Music not yet).
    listenLinks: siteProfile.podcast.listenLinks as { name: string; url: string }[],
    // The automatic publish job only takes an episode that has been ready this long: one finished by
    // Friday evening still goes out on Saturday morning, and the owner has the evening to listen.
    autoPublishMinAgeHours: 8,
    // publish_podcast runs on this zone's clock (cron 07:00 Saturday, and its Saturday-only guard),
    // so it follows summer and winter time. Every other job runs on the server's clock (ADR-0013).
    publishTimeZone: 'Europe/Berlin',
    // generate_podcast's window (UTC): Friday from 00:00 until this hour. Outside it the job does
    // nothing, so a boot catch-up on another day never starts an episode (ADR-0013).
    generateWindowEndHourUtc: 20,
    // The UTC hour of Friday's last scheduled generation run (the podcast chain's one run since
    // 2026-11-16, 02:00): from it an interactive episode still waiting for its person gets the one
    // reminder, a short Actually Uplifting week is noted, and the Podcasts page stops promising a run.
    reminderFromHourUtc: 2,
    // Friday's run tries a failed episode again after this pause, until it is ready or blocked at
    // maxAttemptsPerWeek (jobs/generatePodcast.ts)
    retryDelayMs: 10 * 60_000,
    // The second show, Actually Uplifting (services/podcastEdition.ts, .context/podcast.md). Built and
    // closed: it opens only when `enabled` is on, the owner has confirmed its show description
    // (PODCAST_UPLIFTING_COPY_CONFIRMED in lib/aiLabelCopy.ts) and `artworkUrl` is set.
    uplifting: {
      // The one switch, and the podcast config's one environment value: the owner flips it on the
      // API service in Render, and back, with no deploy. "true" opens; unset or "false" keeps closed.
      enabled: parseOneOf(process.env.PODCAST_UPLIFTING_ENABLED, 'false', ['true', 'false'] as const, 'PODCAST_UPLIFTING_ENABLED') === 'true',
      showTitle: siteProfile.podcast.uplifting.showTitle,
      pagePath: '/podcast/uplifting',
      // Render rewrite of /podcast-uplifting.xml to /api/podcast/uplifting/feed.xml (.context/seo.md).
      feedPath: '/podcast-uplifting.xml',
      // podcast:guid, fixed for good: UUIDv5 (Podcasting 2.0 namespace ead4c236-…) of
      // "actuallyrelevant.news/podcast-uplifting.xml". Never change it, even if the feed moves.
      feedGuid: siteProfile.podcast.uplifting.feedGuid,
      // 3000x3000 JPEG of the edition's wordmark, made by the owner (Nexa licence) and uploaded to
      // Bunny under a new name; empty keeps the show closed (Apple requires artwork).
      artworkUrl: siteProfile.podcast.uplifting.artworkUrl,
      // Directory listings, added as each one lists the show.
      listenLinks: siteProfile.podcast.uplifting.listenLinks as { name: string; url: string }[],
    },
  },
  elevenlabs: {
    apiKey: process.env.ELEVENLABS_API_KEY || '',
    baseUrl: 'https://api.elevenlabs.io',
    timeoutMs: 120_000,
    maxResponseBytes: 20 * 1024 * 1024,
  },
  bunny: {
    storageZone: process.env.BUNNY_STORAGE_ZONE || '',
    storagePassword: process.env.BUNNY_STORAGE_PASSWORD || '',
    storageHost: 'storage.bunnycdn.com',
    timeoutMs: 60_000,
  },
  scheduler: {
    // Boot retry when initScheduler fails (e.g. database down at restart):
    // delay starts at initRetryBaseMs and doubles up to initRetryMaxMs, forever.
    initRetryBaseMs: 5_000,
    initRetryMaxMs: 5 * 60_000,
    // One critical notice (notify) after this many failed attempts. The 7th fails about 5 minutes
    // after boot (5+10+20+40+80+160 s between tries), so a database blip at a restart that heals
    // within that time stays silent.
    initAlertAfterAttempts: 7,
    // SCHEDULER_ENABLED=false (or 0/no/off) schedules nothing in this process, e.g. a second
    // process against the production database; the admin Run button still works there.
    enabled: !['false', '0', 'no', 'off'].includes((process.env.SCHEDULER_ENABLED ?? '').trim().toLowerCase()),
    // Cross-instance job lease (ADR-0017, timing ADR-0020): held for leaseSeconds, renewed every
    // leaseRenewMs while the handler runs, so a crashed holder blocks its job for at most
    // leaseSeconds. JOB_LEASE_SECONDS (default 120) and JOB_LEASE_RENEW_SECONDS (default 30).
    ...parseJobLeaseTiming(process.env.JOB_LEASE_SECONDS, process.env.JOB_LEASE_RENEW_SECONDS),
    // Interrupted runs (jobs/interruptedRuns.ts): a resumable job is rerun automatically while it has
    // been interrupted at most this many times in a row, so a run that kills the server each time
    // (out of memory) stops after this many reruns.
    maxResumes: 2,
    // The second interrupted-run sweep comes this long after a lease live at the scheduler's start
    // would have run out (leaseSeconds), so a holder that died has stopped renewing by then.
    interruptedRecheckSlackMs: 30_000,
  },
  /** Chains: jobs run as ordered steps from one start time (jobs/chains.ts, .context/scheduler.md, "Chains"). */
  chains: {
    // A step already running when its chain reaches it (a run by hand) is waited for this long,
    // checking every stepWaitPollMs, before the chain stops at that step.
    stepWaitMinutes: 120,
    stepWaitPollMs: 15_000,
  },
  /** A job run's own checks (lib/runUsage.ts `recordItems`, .context/scheduler.md, "Spending"). */
  jobs: {
    // The Jobs page warns under a job whose last run checked at least minItems items and saw more
    // than this share of them fail, and the run's finish records a notice (jobs/failureShare.ts).
    // Story context's failed-stories notice uses the same share. Nothing pauses on either.
    failureShare: { share: 0.2, minItems: 20 },
  },
  /** The Dashboard's monthly spending overview and its warning levels (services/spending.ts). */
  spending: {
    // From this day of the UTC month on, a month heading past a warning level at its pace records
    // its notice; before it, only a level already passed does (a few days' pace says little).
    paceFromDay: 8,
  },
  feed: {
    size: parseWholeNumber(process.env.RSS_FEED_SIZE, 50, 'RSS_FEED_SIZE'),
    cacheMaxAge: parseWholeNumber(process.env.RSS_CACHE_MAX_AGE, 900, 'RSS_CACHE_MAX_AGE', 0),
  },
  sitemap: {
    cacheMaxAge: parseWholeNumber(process.env.SITEMAP_CACHE_MAX_AGE, 3600, 'SITEMAP_CACHE_MAX_AGE', 0),
  },
  rateLimit: {
    publicWindowMs: parseWholeNumber(process.env.RATE_LIMIT_PUBLIC_WINDOW_MS, 15 * 60 * 1000, 'RATE_LIMIT_PUBLIC_WINDOW_MS'),
    publicMax: publicRateLimitMax,
    // Requests carrying the valid PUBLIC_API_KEY: one shared budget for the key, whatever the IP
    // (middleware/rateLimit.ts, .context/authentication.md)
    publicApiKeyMax: parseWholeNumber(process.env.RATE_LIMIT_PUBLIC_API_KEY_MAX, publicRateLimitMax * 10, 'RATE_LIMIT_PUBLIC_API_KEY_MAX'),
    expensiveWindowMs: parseWholeNumber(process.env.RATE_LIMIT_EXPENSIVE_WINDOW_MS, 60 * 60 * 1000, 'RATE_LIMIT_EXPENSIVE_WINDOW_MS'),
    expensiveMax: parseWholeNumber(process.env.RATE_LIMIT_EXPENSIVE_MAX, 1000, 'RATE_LIMIT_EXPENSIVE_MAX'),
    searchWindowMs: parseWholeNumber(process.env.RATE_LIMIT_SEARCH_WINDOW_MS, 15 * 60 * 1000, 'RATE_LIMIT_SEARCH_WINDOW_MS'),
    searchMax: parseWholeNumber(process.env.RATE_LIMIT_SEARCH_MAX, 20, 'RATE_LIMIT_SEARCH_MAX'),
    // Login and token refresh, per IP. Brute-force protection, so no env override (see config.auth).
    loginWindowMs: 15 * 60 * 1000,
    loginMax: 5,
    // More lenient: the admin client refreshes automatically
    refreshWindowMs: 15 * 60 * 1000,
    refreshMax: 30,
  },
  concurrency: {
    preassess: parseWholeNumber(process.env.CONCURRENCY_PREASSESS, 10, 'CONCURRENCY_PREASSESS'),
    assess: parseWholeNumber(process.env.CONCURRENCY_ASSESS, 10, 'CONCURRENCY_ASSESS'),
    select: parseWholeNumber(process.env.CONCURRENCY_SELECT, 10, 'CONCURRENCY_SELECT'),
    reclassify: parseWholeNumber(process.env.CONCURRENCY_RECLASSIFY, 10, 'CONCURRENCY_RECLASSIFY'),
    // Post-assessment dedup runs detached from the assess workers; this caps how many run at
    // once, so a large assess run can't queue a cluster-locking transaction per story at once
    dedup: 2,
    // Heavy: each concurrent crawl runs a JSDOM parse, which both saturates the
    // 0.5 vCPU AND makes ~100 MB of short-lived heap garbage per news page, which
    // pushes RSS toward Render's ~512 MiB limit (.context/content-extraction.md,
    // "CPU & Memory Budget"). Peak concurrent
    // parses = crawlFeeds * crawlArticles; keep it <= 2. Production runs 2 x 1 and
    // the defaults mirror that. The extractor's maxParseBytes guard bounds each
    // parse's peak so a single oversized page can't blow RSS on its own.
    crawlFeeds: parseWholeNumber(process.env.CONCURRENCY_CRAWL_FEEDS, 2, 'CONCURRENCY_CRAWL_FEEDS'),
    crawlArticles: parseWholeNumber(process.env.CONCURRENCY_CRAWL_ARTICLES, 1, 'CONCURRENCY_CRAWL_ARTICLES'),
  },
  plunk: {
    secretKey: process.env.PLUNK_SECRET_KEY || '',
    publicKey: process.env.PLUNK_PUBLIC_KEY || '',
    fromEmail: process.env.PLUNK_FROM_EMAIL || '',
    fromName: process.env.PLUNK_FROM_NAME || siteProfile.name,
    testSegmentId: plunkTestSegmentId,
    // The editions' audiences (ADR-0052), segments the owner creates in Plunk's dashboard
    ...editionSegments,

    baseUrl: 'https://next-api.useplunk.com',
    // The poll_plunk_activity job (ADR-0029): every run reads this trailing window of complaints
    // and bounces, whatever earlier runs saw; each event is recorded once by its activity id.
    activityLookbackDays: 30,
    activityPageLimit: 20,
    activityMaxPages: 20,
    // Activity items carry the email's body in metadata, so a page is far larger than the client's 1 MB cap.
    activityMaxResponseBytes: 5 * 1024 * 1024,
    // The returning-reader check (findContactsByEmail, hasComplaintOrBounce) runs inside the signup
    // request, so each of its reads gets this timeout and one retry instead of the clients' 15 s and
    // three: a slow Plunk holds the reply about 11 s per read (two attempts and a 1 s backoff).
    contactCheckTimeoutMs: 5_000,
    contactCheckRetries: 1,
  },
  storyRetention: {
    // The cleanup_old_stories job (.context/story-retention.md): stories crawled longer ago than this
    // are deleted (unkept statuses only) or lose their embedding (every other unpublished story).
    // Named in the job's note on the admin Jobs page (jobs/jobNotes.ts). Owner-set (ADR-0042), so
    // deliberately no env override: what the site deletes is a reviewed decision, not a deploy setting.
    maxAgeMonths: 6,
    // Rows per statement; each delete batch and its roll-up commit together.
    batchSize: 500,
  },
  notices: {
    // Seen admin notices older than this (by last occurrence) are deleted; unseen ones are kept.
    retentionDays: 90,
    /** Optional forward of every notice to a chat webhook ('' = none). */
    get webhookUrl(): string {
      return process.env.WEBHOOK_URL || ''
    },
    /**
     * Push to the owner's phone and desktop through ntfy (services/noticePush.ts). Off without a
     * topic; which kinds push, how loudly and whether one by one or in the weekly digest, is set per
     * kind in the admin, not here.
     */
    push: {
      /** The ntfy server; hosted ntfy.sh unless self-hosted. */
      url: (process.env.NTFY_URL || 'https://ntfy.sh').replace(/\/+$/, ''),
      /**
       * The topic ('' = push off): an unreserved, unguessable one on the owner's Supporter account
       * (until 2027-12-12), safe because a push carries only its catalog template. Never logged or returned.
       */
      get topic(): string {
        return process.env.NTFY_TOPIC || ''
      },
      /** The account's access token, sent as a Bearer header; without it the topic publishes anonymously. */
      get token(): string {
        return process.env.NTFY_TOKEN || ''
      },
      /**
       * Pushes per UTC day, the weekly digest included; past it one push says "paused until
       * tomorrow" and the rest are skipped. Pushes at priority 3 and above count but are never
       * turned away.
       */
      dailyCap: 50,
      /**
       * publish_push_digest runs on this zone's clock (Monday 08:00), so it follows summer and winter
       * time; the weeks it publishes are UTC weeks, Monday to Sunday (services/noticePushWeeks.ts).
       */
      digestTimeZone: 'Europe/Berlin',
      /**
       * Pushes per UTC day for the kinds the public can raise, within the cap, so a burst of feedback
       * or signups cannot use it up and silence the other alerts. A push turned away by its kind's cap
       * takes no shared slot. Each kind's description in `lib/noticeKinds.ts` names its number.
       */
      kindDailyCaps: { reader_feedback: 10, newsletter_signup: 20 } satisfies Partial<Record<NoticeKind, number>>,
      /** A repeat of a notice still unseen pushes again only this long after its last push. */
      repushAfterHours: 24,
      /**
       * A crash's push decision (recording, setting, claim, cap) waits at most this long on the
       * database, then publishes by the setting last read: the process exits 3 s after a crash.
       */
      crashDecisionMs: 500,
      timeoutMs: 5000,
      /** ntfy's title limit (a longer one is refused with HTTP 400); cut, never split mid-character. */
      maxTitleBytes: 1024,
      /** ntfy's message limit; a longer message is cut, never split mid-character. */
      maxMessageBytes: 4096,
    },
  },
  subscribe: {
    confirmTokenExpiryHours: parseWholeNumber(process.env.SUBSCRIBE_TOKEN_EXPIRY_HOURS, 24, 'SUBSCRIBE_TOKEN_EXPIRY_HOURS'),
    // Burst limiter: requests per short window per IP.
    rateLimitWindowMs: parseWholeNumber(process.env.SUBSCRIBE_RATE_LIMIT_WINDOW_MS, 60 * 1000, 'SUBSCRIBE_RATE_LIMIT_WINDOW_MS'),
    rateLimitMax: parseWholeNumber(process.env.SUBSCRIBE_RATE_LIMIT_MAX, 3, 'SUBSCRIBE_RATE_LIMIT_MAX'),
    // Sustained limiter: caps signups per IP over a long window (blunts rotating-burst bots).
    rateLimitDailyWindowMs: parseWholeNumber(process.env.SUBSCRIBE_RATE_LIMIT_DAILY_WINDOW_MS, 24 * 60 * 60 * 1000, 'SUBSCRIBE_RATE_LIMIT_DAILY_WINDOW_MS'),
    rateLimitDailyMax: parseWholeNumber(process.env.SUBSCRIBE_RATE_LIMIT_DAILY_MAX, 20, 'SUBSCRIBE_RATE_LIMIT_DAILY_MAX'),
    // Form-token anti-bot gate. Min fill time trips instant submitters; max age bounds replay.
    // The forms time their tokens by these two defaults (client/src/lib/formToken.ts; lib/formToken.test.ts
    // fails when they differ). An override that raises the minimum, or lowers the maximum below the
    // 25 minutes up to which a form still posts a token, drops real submissions while answering success.
    minFormFillMs: parseWholeNumber(process.env.SUBSCRIBE_MIN_FORM_FILL_MS, 1500, 'SUBSCRIBE_MIN_FORM_FILL_MS', 0),
    formTokenMaxAgeMs: parseWholeNumber(process.env.SUBSCRIBE_FORM_TOKEN_MAX_AGE_MS, 30 * 60 * 1000, 'SUBSCRIBE_FORM_TOKEN_MAX_AGE_MS'),
    // HMAC key for form tokens. Dedicated secret, falling back to JWT_SECRET so it works out of the box.
    formTokenSecret: process.env.FORM_TOKEN_SECRET || process.env.JWT_SECRET || '',
    // The one signup switch. Closed unless explicitly 'true': a missing value means paused.
    enabled: process.env.SUBSCRIPTIONS_ENABLED === 'true',
    // Cloudflare Turnstile secret. Missing in production refuses every signup (fail closed).
    turnstileSecretKey: process.env.TURNSTILE_SECRET_KEY || '',
    // At most one confirmation email per normalized address within this window.
    perAddressWindowHours: parseWholeNumber(process.env.SUBSCRIBE_PER_ADDRESS_WINDOW_HOURS, 24, 'SUBSCRIBE_PER_ADDRESS_WINDOW_HOURS'),
    // At most this many confirmation emails per rolling hour across all addresses.
    globalHourlyMax: parseWholeNumber(process.env.SUBSCRIBE_GLOBAL_HOURLY_MAX, 30, 'SUBSCRIBE_GLOBAL_HOURLY_MAX'),
    // A signup queued behind waiting ones warns the owner when send_queued_confirmations has not
    // completed a run for this long: three of its 10-minute intervals (failed runs count as completed).
    queueStalledAfterMinutes: 30,
  },
  relatedStories: {
    displayCount: 4,
    candidateMultiplier: 3, // fetch 12 candidates for 4 results
    cacheHours: 72, // 3 days in-memory
    httpCacheSeconds: 259200, // 3 days
    modelTier: 'small' as const,
  },
  feedQuality: {
    cacheMinutes: 10,
  },
  dedup: {
    maxCandidates: parseWholeNumber(process.env.DEDUP_MAX_CANDIDATES, 6, 'DEDUP_MAX_CANDIDATES'),
    timeWindowDays: parseWholeNumber(process.env.DEDUP_TIME_WINDOW_DAYS, 14, 'DEDUP_TIME_WINDOW_DAYS'),
    enabled: process.env.DEDUP_ENABLED !== 'false',
    modelTier: 'small' as const,
  },
  // Newer coverage of a chosen story (services/storyFreshness.ts), with no model call: later stories
  // that may have overtaken a newsletter pick. Selection swaps a pick for a later story of the same
  // event the issue can carry, in the pick's section; the issue page flags the rest.
  freshness: {
    // A later story in the chosen one's dedup cluster counts only this long after it, so other
    // outlets' same-day reports of the same event are not flagged.
    sameEventMinGapHours: 24,
    // A later headline from the same feed counts when it shares at least this many words with the
    // chosen story's headline and at least this share of both headlines' words (Dice, 0 to 1).
    sameSourceMinSharedWords: 3,
    sameSourceMinSimilarity: 0.7,
    // Newer stories the issue page lists per chosen story, newest first (the swap looks at them all).
    maxNewerPerStory: 3,
  },
  bluesky: {
    handle: process.env.BLUESKY_HANDLE || '',
    appPassword: process.env.BLUESKY_APP_PASSWORD || '',
    serviceUrl: process.env.BLUESKY_SERVICE_URL || 'https://bsky.social',
    autoPost: {
      enabled: process.env.BLUESKY_AUTO_POST_ENABLED === 'true',
    },
    metrics: {
      maxAgeDays: parseWholeNumber(process.env.BLUESKY_METRICS_MAX_AGE_DAYS, 30, 'BLUESKY_METRICS_MAX_AGE_DAYS'),
    },
    postDelayMs: parseWholeNumber(process.env.BLUESKY_POST_DELAY_MS, 2000, 'BLUESKY_POST_DELAY_MS', 0),
    postModelTier: 'medium' as const,
    /**
     * The weekly posts of newsletter issues and podcast episodes (`bluesky_weekly_post`, .context/bluesky.md,
     * "Weekly posts"): an item published longer ago than this is never posted, so switching the job on
     * does not post the archive. Two days longer than the weekly interval, so an item published just
     * before a run that was late, cut off or skipped is still caught by the next; the claim rows keep
     * the overlap from posting anything twice.
     */
    weeklyPost: {
      lookbackDays: 9,
    },
  },
  mastodon: {
    instanceUrl: process.env.MASTODON_URL || '',
    accessToken: process.env.MASTODON_TOKEN || '',
    autoPost: {
      enabled: process.env.MASTODON_AUTO_POST_ENABLED === 'true',
    },
    metrics: {
      maxAgeDays: parseWholeNumber(process.env.MASTODON_METRICS_MAX_AGE_DAYS, 30, 'MASTODON_METRICS_MAX_AGE_DAYS'),
    },
    postDelayMs: parseWholeNumber(process.env.MASTODON_POST_DELAY_MS, 2000, 'MASTODON_POST_DELAY_MS', 0),
    postModelTier: 'medium' as const,
    visibility: parseOneOf(process.env.MASTODON_VISIBILITY, 'unlisted', ['public', 'unlisted', 'private'] as const, 'MASTODON_VISIBILITY'),
    charLimit: parseWholeNumber(process.env.MASTODON_CHAR_LIMIT, 500, 'MASTODON_CHAR_LIMIT'),
  },
  feedback: {
    rateLimitWindowMs: parseWholeNumber(process.env.FEEDBACK_RATE_LIMIT_WINDOW_MS, 60 * 60 * 1000, 'FEEDBACK_RATE_LIMIT_WINDOW_MS'),
    rateLimitMax: parseWholeNumber(process.env.FEEDBACK_RATE_LIMIT_MAX, 3, 'FEEDBACK_RATE_LIMIT_MAX'),
    messageMaxLength: 2000,
    /**
     * Key for the HMAC of the visitor IP stored with feedback (ADR-0037). Unset: every
     * feedback submission is refused with 503, in every environment.
     */
    ipHashSecret: process.env.FEEDBACK_IP_HASH_SECRET || '',
  },
  socialAutoPost: {
    lookbackHours: parseWholeNumber(
      process.env.SOCIAL_LOOKBACK_HOURS || process.env.BLUESKY_LOOKBACK_HOURS,
      25,
      process.env.SOCIAL_LOOKBACK_HOURS ? 'SOCIAL_LOOKBACK_HOURS' : 'BLUESKY_LOOKBACK_HOURS',
    ),
    pickModelTier: 'medium' as const,
  },
  /**
   * Link previews (.context/seo.md): the story og:image endpoint, and the shell and page settings
   * every link-preview page shares (story pages and `/api/page`, `services/linkPreview.ts`). The
   * section images (`/api/section-images`) use the image settings too.
   */
  storyPreview: {
    /**
     * The built client's app shell on the static site, its index.html as built before the homepage is
     * prerendered into it (an empty app root, no homepage head; client/vite.config.ts writes it); the
     * link-preview pages inject their head tags into it. Until a client build has written it, the static
     * site's catch-all answers this address with the prerendered homepage, which still works as a shell.
     */
    shellUrl: `${siteUrl}/index-shell.html`,
    /** How long the fetched shell is reused before it is revalidated (short: it names the build's hashed assets). */
    shellCacheSeconds: parseWholeNumber(process.env.STORY_PAGE_SHELL_CACHE_SECONDS, 60, 'STORY_PAGE_SHELL_CACHE_SECONDS', 0),
    shellFetchTimeoutMs: 5000,
    /** Browser and CDN cache of a link-preview page's HTML. */
    pageCacheSeconds: 60,
    /** In-memory cache of rendered link-preview pages, per site path, shared by every kind of page. */
    pageCacheEntries: 200,
    /** HTTP cache lifetime of a story's og.png and of a section image. */
    imageCacheSeconds: parseWholeNumber(process.env.STORY_OG_IMAGE_CACHE_SECONDS, 86400, 'STORY_OG_IMAGE_CACHE_SECONDS', 0),
    /** In-memory cache of rendered og.png images (about 50-150 KB each). */
    imageCacheEntries: 50,
    imageCacheTtlSeconds: 6 * 60 * 60,
    /** In-memory cache of section images (about 75-100 KB each): the newsletter, the podcast and every topic, about a dozen today. */
    sectionImageCacheEntries: 30,
  },
  /**
   * IndexNow (.context/seo.md, "IndexNow"): newly public story, issue and episode pages are submitted
   * to Bing, Yandex and the other IndexNow engines as they are published. On by default only in
   * production (NODE_ENV), so local and test runs never submit; INDEXNOW_ENABLED=false switches it off.
   * The key is public by design: the engines fetch it from `client/public/<key>.txt`, which must
   * hold the same value (indexNow.test.ts).
   */
  indexNow: {
    enabled:
      parseOneOf(process.env.INDEXNOW_ENABLED, process.env.NODE_ENV === 'production' ? 'true' : 'false', ['true', 'false'] as const, 'INDEXNOW_ENABLED') ===
      'true',
    endpoint: 'https://api.indexnow.org/indexnow',
    key: 'c8f0d8e07dedf5f7d7fc91cd890e9bbf',
    /** The protocol's limit per request. */
    maxUrlsPerRequest: 10_000,
    timeoutMs: 10_000,
  },
  /** Public newsletter archive (the issue list on `/newsletter`, `.context/newsletter-podcast.md`). */
  newsletterArchive: {
    cacheMaxAge: 300,
  },
  /**
   * One-off notes (.context/newsletter-podcast.md, "One-off notes"): a person's short note for the
   * next issue or episode. Code-only, no env overrides.
   */
  oneOffNotes: {
    maxBodyChars: 1000,
    maxSignedByChars: 60,
    /** Prefilled in the admin form; the person may change it */
    defaultSignedBy: 'Odin',
    /** The admin list shows the newest this many notes */
    listLimit: 100,
  },
  /**
   * Usage counting (.context/public-website.md, "Usage counting"): an anonymous Simple Analytics
   * event per widget load and per outside call of the public API. Off unless
   * SIMPLE_ANALYTICS_EVENTS_ENABLED is `true`; render.yaml turns it on in production.
   */
  simpleAnalytics: {
    eventsEnabled: parseOneOf(process.env.SIMPLE_ANALYTICS_EVENTS_ENABLED, 'false', ['true', 'false'] as const, 'SIMPLE_ANALYTICS_EVENTS_ENABLED') === 'true',
    /** The Simple Analytics site the events count toward: the site's own, where its page views are. */
    hostname: new URL(siteUrl).hostname,
    eventsUrl: 'https://queue.simpleanalyticscdn.com/events',
    timeoutMs: 3000,
    /**
     * At most this many events per process and hour; the rest are dropped. Every public API call can
     * cause one, so the cap keeps a caller looping on the API from using up the plan's data points.
     */
    maxEventsPerHour: 200,
  },
  /**
   * Process memory log (lib/memoryMonitor.ts, .context/logging.md "Memory"). Render's starter
   * instance is killed at about 512 MiB of RSS, which counts native memory (canvas, the Prisma
   * engine, the pino worker) on top of the V8 heap that --max-old-space-size caps (JSDOM's parses
   * are heap, collected early by the start script's --max-semi-space-size).
   */
  memory: {
    logIntervalMs: 5 * 60 * 1000,
    /** At or above this RSS the periodic line is a warn, so it stands out before the kill. */
    warnRssMb: 400,
  },
  homepage: {
    // The server rebuilds the homepage data this often in the background and at startup, and
    // serves the last copy meanwhile, so no visitor waits for the database (.context/public-website.md)
    refreshMs: 60 * 1000,
  },
} as const
