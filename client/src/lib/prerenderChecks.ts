/**
 * Checks the build runs on a prerendered page (vite.config.ts, postProcess). They warn, never
 * fail: a build without the API (CI) bakes skeletons on purpose.
 */

/** A year in review baked with no story on it: its static page holds only the skeleton. */
export function prerenderWarning(route: string, html: string): string | null {
  if (!route.startsWith('/year/')) return null
  if (html.includes('href="/stories/')) return null
  return `${route}: the prerendered page links to no story, so its static HTML holds only the loading skeleton (the API was unreachable or slow during the build?)`
}
