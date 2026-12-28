import { config } from '../config.js'

/**
 * How the crawler names itself: the product token publishers address it by in robots.txt, and the
 * user agent every crawler request sends (article pages, RSS feeds, favicons, robots.txt and
 * tdmrep.json). Both come from the site profile's `crawler` block (shared/site-profile.json), so a
 * fork crawls under its own name. `.context/content-extraction.md`, "Publisher opt-out check".
 */
export const CRAWLER_PRODUCT_TOKEN = config.site.crawler.productToken

export const CRAWLER_USER_AGENT = `${CRAWLER_PRODUCT_TOKEN}/1.0 (news curation bot; +${config.site.crawler.infoUrl})`
