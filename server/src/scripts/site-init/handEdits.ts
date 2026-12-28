/**
 * The files outside the profile that tests hold to it, rewritten for a new site's profile
 * (`.context/site-profile.md`, "What a fork still edits by hand"): the topic pages of
 * shared/routes.json and client/public's robots.txt, site.webmanifest and widget.js. Each edit
 * changes only its lines and keeps the file's layout; each throws, naming the file, when the line
 * it edits is not where it expects, so the person edits that file by hand. render.yaml is in
 * `renderYaml.ts`.
 */

const TOPIC_PAGE = /^(\s*)\{ "path": "\/issues\/([a-z0-9]+(?:-[a-z0-9]+)*)"(.*)\}(,?)\s*$/
const ISSUES_PAGE = /^(\s*)\{ "path": "\/issues"/

/** shared/routes.json with one `/issues/<slug>` page per topic, where the old topic pages were (else after `/issues`). */
export function rewriteRoutesJson(text: string, slugs: string[]): string {
  const lines = text.split('\n')
  const topicLines = lines.flatMap((line, index) => {
    const match = TOPIC_PAGE.exec(line)
    return match ? [{ index, indent: match[1] as string, rest: match[3] as string }] : []
  })
  const issuesLine = lines.findIndex(line => ISSUES_PAGE.test(line))
  const first = topicLines[0]
  if (!first && issuesLine === -1) throw new Error('shared/routes.json: no topic page and no "/issues" page to put them after; add the topic pages by hand')

  const indent = first ? first.indent : (ISSUES_PAGE.exec(lines[issuesLine] as string)?.[1] as string)
  const rest = first ? first.rest : ', "priority": 0.8, "changefreq": "weekly" '
  const at = first ? first.index : issuesLine + 1
  const removed = new Set(topicLines.map(t => t.index))
  const before = lines.filter((_, i) => i < at && !removed.has(i))
  const after = lines.filter((_, i) => i >= at && !removed.has(i))

  const pages = slugs.map(slug => `${indent}{ "path": "/issues/${slug}"${rest}},`)
  // The entry before needs its comma now that one follows; the last page none if the list ends after it
  const previous = before.length - 1
  if (pages.length > 0 && /\}\s*$/.test(before[previous] ?? '')) before[previous] = (before[previous] as string).replace(/\}\s*$/, '},')
  if (pages.length > 0 && /^\s*\]/.test(after[0] ?? '')) pages[pages.length - 1] = (pages[pages.length - 1] as string).slice(0, -1)
  const result = [...before, ...pages, ...after].join('\n')

  const written = (JSON.parse(result) as { routes: { path: string }[] }).routes.map(r => r.path).filter(path => /^\/issues\/[^/]+$/.test(path))
  if (written.join() !== slugs.map(slug => `/issues/${slug}`).join())
    throw new Error('shared/routes.json: the topic pages could not be rewritten; edit them by hand')
  return result
}

/** client/public/robots.txt with one sitemap line, at the new site, where the first was (field names are case-insensitive). */
export function rewriteRobotsTxt(text: string, siteUrl: string): string {
  const line = `Sitemap: ${siteUrl}/sitemap.xml`
  const lines = text.split('\n')
  const sitemaps = lines.flatMap((l, i) => (/^sitemap:/i.test(l) ? [i] : []))
  if (sitemaps.length === 0) return `${text.replace(/\n*$/, '\n')}\n${line}\n`
  return lines.flatMap((l, i) => (i === sitemaps[0] ? [line] : sitemaps.includes(i) ? [] : [l])).join('\n')
}

/** client/public/site.webmanifest with the site's name as `name` and `short_name`. */
export function rewriteWebmanifest(text: string, name: string): string {
  let result = text
  for (const key of ['name', 'short_name']) {
    const field = new RegExp(`^(\\s*"${key}":\\s*)"(?:[^"\\\\]|\\\\.)*"(,?)[ \\t]*$`, 'gm')
    const found = result.match(field)?.length ?? 0
    if (found !== 1) throw new Error(`client/public/site.webmanifest: expected one "${key}" line of its own, found ${found}; edit it by hand`)
    result = result.replace(field, (_, start: string, comma: string) => `${start}${JSON.stringify(name)}${comma}`)
  }
  JSON.parse(result)
  return result
}

/** A value inside a single-quoted JavaScript string. */
const jsString = (value: string) => value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

/** client/public/widget.js with the site's API and site address, and its name in the header, the footer and the default title. */
export function rewriteWidgetJs(text: string, site: { name: string; siteUrl: string; apiUrl: string }): string {
  const name = jsString(site.name)
  const places: [string, RegExp, (start: string) => string][] = [
    [
      "the default data-title (script.getAttribute('data-title') || '…')",
      /(script\.getAttribute\('data-title'\) \|\| )'(?:[^'\\]|\\.)+'/g,
      start => `${start}'${name}'`,
    ],
    ['var API_BASE', /(var API_BASE = )'[^']*'/g, start => `${start}'${jsString(site.apiUrl)}/api'`],
    ['var SITE_URL', /(var SITE_URL = )'[^']*'/g, start => `${start}'${jsString(site.siteUrl)}'`],
    ['var AI_HEADER', /(var AI_HEADER = 'AI-generated headlines from )(?:[^'\\]|\\.)*'/g, start => `${start}${name}'`],
    ['the "Powered by" link', /(>Powered by )(?:[^<'\\]|\\.)*(?=<\/a>)/g, start => `${start}${name}`],
  ]
  let result = text
  for (const [label, pattern, replacement] of places) {
    const found = result.match(pattern)?.length ?? 0
    if (found !== 1) throw new Error(`client/public/widget.js: expected one ${label}, found ${found}; edit it by hand`)
    result = result.replace(pattern, (_, start: string) => replacement(start))
  }
  return result
}
