import { SITE_PROFILE, type SiteProfile } from '../siteProfile'
import { createSiteStats, type SiteStats } from './siteStats'

/**
 * This site's visitor statistics (`.context/public-website.md`, "Usage counting"): page views and the
 * events below, counted with Pirsch through siteStats.ts. Nothing is counted while the site profile
 * names no Pirsch code, which is how a fork or the demo runs.
 */

/**
 * The path a page is counted under. The admin and the iframe embed, which is shown on other people's
 * sites, are not counted. The rest of the public site's paths hold only public slugs and ids; what is
 * private (a confirmation token, an address, a search) sits in the query, which is never sent. A
 * trailing slash is dropped, so a page has one line in the statistics.
 */
export function reportedPath(path: string): string | null {
  if (/^\/(admin|embed)(\/|$)/i.test(path)) return null
  return path.replace(/(.)\/+$/, '$1')
}

const OFF: SiteStats = { start() {}, event() {} }

/** The statistics of the site a profile describes; they do nothing when it names no Pirsch code. */
export function statsFor(profile: Pick<SiteProfile, 'analytics' | 'siteUrl'>, win?: Window & typeof globalThis): SiteStats {
  const code = profile.analytics?.pirschCode
  return code ? createSiteStats({ code, hostname: new URL(profile.siteUrl).hostname, reportedPath }, win) : OFF
}

export const siteStats: SiteStats = statsFor(SITE_PROFILE)

/** Where a donation link was clicked. */
export type SupportPlace = 'home' | 'about' | 'no_ads_page' | 'menu' | 'footer'

/** Count one click on a link to the donation page. */
export function countSupportClick(place: SupportPlace): void {
  siteStats.event('Support click', { place })
}
