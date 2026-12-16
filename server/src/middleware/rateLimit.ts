import type { Request } from 'express'
import rateLimit from 'express-rate-limit'
import { config } from '../config.js'
import { crawlerOf } from '../lib/crawlers.js'
import { createLogger } from '../lib/logger.js'
import { hasValidPublicApiKey } from './auth.js'

const log = createLogger('rate-limit')

/** The bucket every request carrying the valid PUBLIC_API_KEY shares, whatever its IP. */
export const PUBLIC_API_KEY_BUCKET = 'public-api-key'

/**
 * General API rate limiter, applied to the public endpoints to prevent abuse:
 * `config.rateLimit.publicMax` requests per window and client IP. A request carrying the valid
 * PUBLIC_API_KEY (`Authorization: Bearer <key>`) counts against the key's own, larger budget
 * instead (`publicApiKeyMax`, one bucket for the key, so a leaked key is still capped). A wrong or
 * missing key is an ordinary request, never an error.
 */
export const apiLimiter = rateLimit({
  windowMs: config.rateLimit.publicWindowMs,
  max: req => (hasValidPublicApiKey(req) ? config.rateLimit.publicApiKeyMax : config.rateLimit.publicMax),
  keyGenerator: req => (hasValidPublicApiKey(req) ? PUBLIC_API_KEY_BUCKET : (req.ip ?? '')),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many requests. Please try again later.',
  },
})

/**
 * The crawler throttle, applied to the public pages and API ahead of the per-IP limiter
 * (.context/public-website.md, "Crawlers"): `config.rateLimit.crawlerMax` requests per public
 * window for each crawler family, shared by all its addresses, so a crawler that spreads over many
 * IPs is held to one budget. An unlisted crawler (`other`) gets that budget per IP instead, so one
 * cannot spend another's. Only self-declared crawlers of kind `crawler` are held: browsers, HTTP
 * libraries, search engines, link previews and requests carrying the PUBLIC_API_KEY pass untouched.
 * The answer past the budget is a 429 with `Retry-After`, which well-behaved crawlers wait out.
 */
export const crawlerLimiter = rateLimit({
  windowMs: config.rateLimit.publicWindowMs,
  max: () => config.rateLimit.crawlerMax,
  skip: req => isFeed(req.path) || throttledCrawler(req) === null || hasValidPublicApiKey(req),
  keyGenerator: req => {
    const family = throttledCrawler(req) ?? 'none'
    return family === 'other' ? `crawler:other:${req.ip ?? ''}` : `crawler:${family}`
  },
  handler: (req, res, _next, options) => {
    noteThrottled(throttledCrawler(req) ?? 'none')
    res.status(options.statusCode).json(options.message)
  },
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many requests from this crawler. Please slow down and try again later.',
  },
})

/**
 * RSS feeds and the sitemap, which the crawler throttle leaves alone: feed readers poll them on a
 * timer and some name themselves bots, and a crawler reads the sitemap once per visit.
 */
function isFeed(path: string): boolean {
  return path === '/feed' || path.startsWith('/feed/') || path.endsWith('.xml')
}

/** The family of a request's crawler when it is one the throttle holds, else null. */
function throttledCrawler(req: Request): string | null {
  const crawler = crawlerOf(req.get('user-agent'))
  return crawler?.kind === 'crawler' ? crawler.family : null
}

/** Families already reported as throttled in the current window, so each is logged once per window. */
const throttledNoted = { windowStart: 0, families: new Set<string>() }

function noteThrottled(family: string): void {
  const now = Date.now()
  if (now - throttledNoted.windowStart >= config.rateLimit.publicWindowMs) Object.assign(throttledNoted, { windowStart: now, families: new Set<string>() })
  if (throttledNoted.families.has(family)) return
  throttledNoted.families.add(family)
  log.info({ crawler: family, max: config.rateLimit.crawlerMax }, 'crawler reached its budget; further requests this window get 429')
}

/**
 * Operational rate limiter for LLM-triggering endpoints.
 * Not a security measure — admins are trusted. This prevents runaway
 * costs by capping the number of LLM operations per hour.
 * Each endpoint tracks its own budget via keyGenerator.
 */
export const expensiveOpLimiter = rateLimit({
  windowMs: config.rateLimit.expensiveWindowMs,
  max: config.rateLimit.expensiveMax,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: req => `${req.ip}-${req.baseUrl}${req.path}`,
  message: {
    error: 'Operational limit reached for this endpoint. Please try again later.',
  },
})

/**
 * Stricter rate limiter for search queries that trigger OpenAI embedding calls.
 * 20 searches per 15 minutes per IP (vs 100 for general API).
 */
export const searchLimiter = rateLimit({
  windowMs: config.rateLimit.searchWindowMs,
  max: config.rateLimit.searchMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many search requests. Please try again later.',
  },
})

/**
 * Strict rate limiter for login endpoint, per IP, against brute-force attacks
 * (config.rateLimit.loginMax per loginWindowMs).
 */
export const authLimiter = rateLimit({
  windowMs: config.rateLimit.loginWindowMs,
  max: config.rateLimit.loginMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many login attempts. Please try again later.',
  },
})

/**
 * Rate limiter for token refresh endpoint.
 * More lenient than login since refresh is called automatically by the client.
 */
export const refreshLimiter = rateLimit({
  windowMs: config.rateLimit.refreshWindowMs,
  max: config.rateLimit.refreshMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many refresh attempts. Please try again later.',
  },
})
