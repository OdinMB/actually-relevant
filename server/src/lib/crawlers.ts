/**
 * Which crawler a request comes from, read off its user agent (.context/public-website.md,
 * "Crawlers"). Only crawlers that name themselves are recognized: a scraper posing as a browser
 * reads as a browser here, and only Cloudflare's bot rules can tell it apart.
 *
 * Three kinds, by what throttling may do to them:
 * - `search`: the search engines the site is indexed by. Never throttled, so indexing is untouched.
 * - `preview`: the fetchers that draw a link's card when someone shares it (social networks,
 *   chat apps). Never throttled, so a shared link always previews.
 * - `crawler`: everything else that names itself a crawler, AI crawlers and SEO tools among them.
 *   Throttled per family (middleware/rateLimit.ts, `crawlerLimiter`).
 *
 * A headless browser (`HeadlessChrome`) is not a crawler here: the client build's prerender is one,
 * and it calls the production API.
 */

export type CrawlerKind = 'search' | 'preview' | 'crawler'

export interface Crawler {
  /** A fixed family name from the table below, or `other` for an unlisted one; never the user agent itself. */
  family: string
  kind: CrawlerKind
}

/** Families by user-agent token, matched in order, case-insensitive; the first match wins. */
const FAMILIES: readonly { family: string; kind: CrawlerKind; pattern: RegExp }[] = [
  // Search engines: before the AI table, since `Applebot-Extended` and `Google-Extended` are no user agents
  { family: 'googlebot', kind: 'search', pattern: /googlebot|adsbot-google|google-inspectiontool|mediapartners-google|storebot-google/i },
  { family: 'bingbot', kind: 'search', pattern: /bingbot|bingpreview|msnbot/i },
  { family: 'applebot', kind: 'search', pattern: /applebot/i },
  { family: 'duckduckbot', kind: 'search', pattern: /duckduckbot|duckduckgo-favicons-bot/i },
  { family: 'yandexbot', kind: 'search', pattern: /yandex(bot|images|mobilebot)/i },
  { family: 'qwantbot', kind: 'search', pattern: /qwant(bot|ify)/i },
  { family: 'ecosia', kind: 'search', pattern: /ecosiabot/i },
  // Link previews
  { family: 'facebook', kind: 'preview', pattern: /facebookexternalhit|facebookcatalog|meta-externalfetcher/i },
  { family: 'twitter', kind: 'preview', pattern: /twitterbot/i },
  { family: 'linkedin', kind: 'preview', pattern: /linkedinbot/i },
  { family: 'slack', kind: 'preview', pattern: /slackbot|slack-imgproxy/i },
  { family: 'discord', kind: 'preview', pattern: /discordbot/i },
  { family: 'whatsapp', kind: 'preview', pattern: /whatsapp/i },
  { family: 'telegram', kind: 'preview', pattern: /telegrambot/i },
  { family: 'mastodon', kind: 'preview', pattern: /mastodon|pleroma|akkoma|misskey/i },
  { family: 'bluesky', kind: 'preview', pattern: /bluesky|cardyb/i },
  { family: 'reddit', kind: 'preview', pattern: /redditbot/i },
  { family: 'microsoft', kind: 'preview', pattern: /skypeuripreview|microsoftpreview/i },
  { family: 'pinterest', kind: 'preview', pattern: /pinterestbot/i },
  { family: 'embedly', kind: 'preview', pattern: /embedly|iframely/i },
  // AI crawlers and assistants
  { family: 'openai', kind: 'crawler', pattern: /gptbot|oai-searchbot|chatgpt-user/i },
  { family: 'anthropic', kind: 'crawler', pattern: /claudebot|claude-user|claude-searchbot|anthropic-ai/i },
  { family: 'perplexity', kind: 'crawler', pattern: /perplexitybot|perplexity-user/i },
  { family: 'commoncrawl', kind: 'crawler', pattern: /ccbot/i },
  { family: 'bytedance', kind: 'crawler', pattern: /bytespider|tiktokspider/i },
  { family: 'amazon', kind: 'crawler', pattern: /amazonbot/i },
  { family: 'meta', kind: 'crawler', pattern: /meta-externalagent|facebookbot/i },
  { family: 'google-other', kind: 'crawler', pattern: /googleother|google-cloudvertexbot/i },
  { family: 'cohere', kind: 'crawler', pattern: /cohere-ai|cohere-training/i },
  { family: 'mistral', kind: 'crawler', pattern: /mistralai-user/i },
  { family: 'duckassist', kind: 'crawler', pattern: /duckassistbot/i },
  { family: 'youbot', kind: 'crawler', pattern: /youbot/i },
  { family: 'diffbot', kind: 'crawler', pattern: /diffbot/i },
  { family: 'timpibot', kind: 'crawler', pattern: /timpibot/i },
  { family: 'imagesift', kind: 'crawler', pattern: /imagesiftbot/i },
  { family: 'omgili', kind: 'crawler', pattern: /omgili/i },
  // SEO tools and other named crawlers
  { family: 'ahrefs', kind: 'crawler', pattern: /ahrefs(bot|siteaudit)/i },
  { family: 'semrush', kind: 'crawler', pattern: /semrush/i },
  { family: 'majestic', kind: 'crawler', pattern: /mj12bot/i },
  { family: 'moz', kind: 'crawler', pattern: /dotbot|rogerbot/i },
  { family: 'petalbot', kind: 'crawler', pattern: /petalbot|aspiegelbot/i },
  { family: 'dataforseo', kind: 'crawler', pattern: /dataforseobot/i },
  { family: 'blexbot', kind: 'crawler', pattern: /blexbot/i },
  { family: 'seznam', kind: 'crawler', pattern: /seznambot/i },
  { family: 'baidu', kind: 'crawler', pattern: /baiduspider/i },
  { family: 'scrapy', kind: 'crawler', pattern: /scrapy/i },
]

/**
 * A user agent that calls itself a crawler without being in the table. `bot` must end a word and
 * not be the end of `cubot`, a phone brand that real browsers' user agents carry.
 */
const GENERIC_CRAWLER = /(?<!cu)bot\b|crawl|spider|scrap|slurp/i

/** The crawler a user agent names, or null for a browser, an HTTP library or no user agent. */
export function crawlerOf(userAgent: string | undefined): Crawler | null {
  if (!userAgent) return null
  const known = FAMILIES.find(entry => entry.pattern.test(userAgent))
  if (known) return { family: known.family, kind: known.kind }
  return GENERIC_CRAWLER.test(userAgent) ? { family: 'other', kind: 'crawler' } : null
}
