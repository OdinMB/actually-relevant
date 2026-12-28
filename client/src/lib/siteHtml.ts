import { mastodonHandle, type SiteProfile } from '../siteProfile'

/** The Mastodon byline and the comment above it in index.html, left out when the profile has no Mastodon profile. */
const FEDIVERSE_LINES = /\n[ \t]*<!-- Mastodon author byline[^\n]*-->\n[ \t]*<meta name="fediverse:creator" content="__FEDIVERSE_CREATOR__" \/>/

/**
 * index.html with the site profile's language, name, title and address in place of its placeholders
 * (`__SITE_LANGUAGE__`, `__SITE_NAME__`, `__DEFAULT_TITLE__`, `__SITE_URL__`, `__FEDIVERSE_CREATOR__`):
 * the pre-JS head tags every page starts from. vite.config.ts runs it on every build and in dev.
 */
export function fillSiteHtml(html: string, profile: SiteProfile): string {
  const mastodon = profile.social.mastodon
  const withByline = mastodon ? fill(html, '__FEDIVERSE_CREATOR__', mastodonHandle(mastodon)) : html.replace(FEDIVERSE_LINES, '')
  const titled = fill(fill(withByline, '__DEFAULT_TITLE__', `${profile.name} - ${profile.titleTagline}`), '__SITE_LANGUAGE__', profile.language ?? 'en')
  return fill(fill(titled, '__SITE_NAME__', profile.name), '__SITE_URL__', profile.siteUrl)
}

/** Text safe in an HTML text node or a quoted attribute. */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** The analytics script at the end of index.html's body, with its comment line. */
const ANALYTICS_LINES =
  /\n[ \t]*<!-- 100% privacy-first analytics -->\n[ \t]*<script\s+async\s+src="https:\/\/scripts\.simpleanalyticscdn\.com\/[^"]*"\s*><\/script>/

/**
 * index.html without the Simple Analytics script, for the demo (`demo/start.sh` sets
 * SIMPLE_ANALYTICS_SCRIPT=off for vite.config.ts): a visitor's browser then loads nothing from it.
 */
export function withoutAnalyticsScript(html: string): string {
  return html.replace(ANALYTICS_LINES, '')
}

/** Every occurrence of the placeholder replaced, HTML-escaped (the client's lib target predates replaceAll). */
function fill(html: string, placeholder: string, value: string): string {
  return html.split(placeholder).join(escapeHtml(value))
}
