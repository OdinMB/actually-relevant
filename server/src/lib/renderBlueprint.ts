/**
 * Reads render.yaml as the blueprint tests do, and the checks that hold its rewrites and domains to
 * shared/routes.json and the site profile's addresses. blueprint.test.ts runs them on the repository's
 * files; `site:init` runs them (`blueprintProblems()`) on the render.yaml it is about to write, and
 * writes nothing when one fails, so it cannot write a blueprint the CI would refuse.
 */
import { PAGE_PREVIEW_MOUNT, PREVIEWED_SECTIONS } from './linkPreviewPaths.js'

export interface EnvVar {
  key: string
  value?: string
  sync?: string
  generateValue?: string
}

export interface Route {
  type: string
  source?: string
  destination?: string
}

export interface Service {
  fields: Record<string, string>
  /** Plain scalar lists under a four-space field, such as `domains:`. */
  lists: Record<string, string[]>
  envVars: EnvVar[]
  /** The static site's redirect and rewrite rules, in file order: Render applies the first that matches. */
  routes: Route[]
}

/** Strip surrounding quotes, or an inline comment from an unquoted scalar. */
export function scalar(raw: string): string {
  const text = raw.trim()
  const quoted = /^(["'])(.*?)\1/.exec(text)
  if (quoted) return quoted[2] as string
  return text.replace(/\s+#.*$/, '').trim()
}

const isBlankOrComment = (line: string) => line.trim() === '' || line.trim().startsWith('#')
const indentOf = (line: string) => line.length - line.trimStart().length

/**
 * A line-by-line reader for the two services. A `  - type:` line starts a service; its
 * four-space fields are recorded; inside `envVars:` each entry is `- key:` with `value:`,
 * `sync:` or `generateValue:`, and inside `routes:` each entry is `- type:` with `source:`
 * and `destination:`. Any other line in those two blocks throws, so a shape this reader
 * cannot read fails loudly instead of being skipped.
 */
export function readBlueprint(text: string): Service[] {
  const services: Service[] = []
  let current: Service | undefined
  let block: 'envVars' | 'routes' | undefined
  let entry: EnvVar | undefined
  let route: Route | undefined
  let list: string[] | undefined

  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (isBlankOrComment(line)) continue
    const fail = (why: string) => new Error(`render.yaml line ${index + 1}: ${why}: ${line}`)

    if (block && indentOf(line) <= 4) {
      block = undefined
      entry = undefined
      route = undefined
    }

    if (block === 'envVars') {
      const key = /^ {6}- key:\s*(.+)$/.exec(line)
      if (key) {
        entry = { key: scalar(key[1] as string) }
        current!.envVars.push(entry)
        continue
      }
      const field = /^ {8}(value|sync|generateValue):\s*(.*)$/.exec(line)
      if (!field || !entry) throw fail('unexpected line in envVars')
      entry[field[1] as 'value' | 'sync' | 'generateValue'] = scalar(field[2] as string)
      continue
    }

    if (block === 'routes') {
      const type = /^ {6}- type:\s*(.+)$/.exec(line)
      if (type) {
        route = { type: scalar(type[1] as string) }
        current!.routes.push(route)
        continue
      }
      const field = /^ {8}(source|destination):\s*(.*)$/.exec(line)
      if (!field || !route) throw fail('unexpected line in routes')
      route[field[1] as 'source' | 'destination'] = scalar(field[2] as string)
      continue
    }

    const start = /^ {2}- type:\s*(.+)$/.exec(line)
    if (start) {
      current = { fields: { type: scalar(start[1] as string) }, lists: {}, envVars: [], routes: [] }
      services.push(current)
      list = undefined
      continue
    }
    const item = /^ {6}- ([^\s:#]+)\s*$/.exec(line)
    if (item && list) {
      list.push(item[1] as string)
      continue
    }
    const field = /^ {4}([A-Za-z]+):\s*(.*)$/.exec(line)
    if (!field || !current) continue
    list = undefined
    const name = field[1] as string
    const value = field[2] as string
    if (name !== 'envVars' && name !== 'routes') {
      current.fields[name] = scalar(value)
      if (value.trim() === '') list = current.lists[name] = []
      continue
    }
    if (value.trim() !== '') throw fail(`${name} must be a block list`)
    block = name as 'envVars' | 'routes'
  }
  return services
}

/** Whether a Render rule's source matches a path: `*` matches the rest of the path, `:name` one segment. */
export function sourceMatches(source: string, path: string): boolean {
  const pattern = source
    .split(/(\*|:[A-Za-z]+)/)
    .map(part => (part === '*' ? '.*' : /^:[A-Za-z]+$/.test(part) ? '[^/]+' : part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')))
    .join('')
  return new RegExp(`^${pattern}$`).test(path)
}

/** The backend (`runtime: node`) and the static site (`runtime: static`) of a blueprint. */
export function servicesOf(text: string): { backend: Service | undefined; staticSite: Service | undefined } {
  const services = readBlueprint(text)
  return { backend: services.find(s => s.fields.runtime === 'node'), staticSite: services.find(s => s.fields.runtime === 'static') }
}

/** Each host a rewrite proxies to (`destination: https://<host>/…`), in file order. */
export function rewriteHosts(text: string): string[] {
  return [...text.matchAll(/destination: https:\/\/([^/\s]+)\//g)].map(m => m[1] as string)
}

/**
 * The sections the backend previews whose rule is missing, wrong, below the catch-all or above a
 * prerendered page of that section; empty when every one is right. `api` is the backend's origin.
 */
export function previewRuleProblems(rules: Route[], api: string): string[] {
  const catchAll = rules.findIndex(r => r.source === '/*')
  return PREVIEWED_SECTIONS.flatMap(section => {
    const at = rules.findIndex(r => r.source === `/${section}/*`)
    const destination = section === 'stories' ? `${api}/api/story-page/*` : `${api}${PAGE_PREVIEW_MOUNT}/${section}/*`
    const rule = rules[at]
    if (!rule || rule.type !== 'rewrite' || rule.destination !== destination) return [`${section}: expected a rewrite of /${section}/* to ${destination}`]
    if (at > catchAll) return [`${section}: below the catch-all`]
    const pagesBelow = rules.slice(at + 1).filter(r => r.source === `/${section}` || r.source?.startsWith(`/${section}/`))
    return pagesBelow.length > 0 ? [`${section}: above ${pagesBelow.map(r => r.source).join(', ')}`] : []
  })
}

/** The rewrite a prerendered page needs: its no-slash address to its own index.html. */
export const pageRule = (path: string): Route => ({ type: 'rewrite', source: path, destination: `${path}/index.html` })
const sameRule = (a: Route | undefined, b: Route) => a?.type === b.type && a.source === b.source && a.destination === b.destination

/** The page rules a prerendered page lacks, or has in the wrong shape or below the catch-all (the root needs none). */
export function missingPageRules(rules: Route[], prerenderedPaths: string[]): Route[] {
  const catchAll = rules.findIndex(r => r.source === '/*')
  return prerenderedPaths
    .filter(path => path !== '/')
    .map(pageRule)
    .filter(expected => {
      const at = rules.findIndex(r => r.source === expected.source)
      return at === -1 || at > catchAll || !sameRule(rules[at], expected)
    })
}

/** Rules that rewrite to a page's index.html for a page the client no longer prerenders. */
export function stalePageRules(rules: Route[], prerenderedPaths: string[]): Route[] {
  return rules
    .filter(r => r.destination !== '/index.html' && r.destination?.startsWith('/') && r.destination.endsWith('/index.html'))
    .filter(r => !prerenderedPaths.includes(r.source ?? '') || !sameRule(r, pageRule(r.source ?? '')))
}

/** Rules below one that already matches their source, which Render would never reach. */
export function shadowedRules(rules: Route[]): Route[] {
  return rules.filter((rule, i) => rules.slice(0, i).some(above => sourceMatches(above.source ?? '', rule.source ?? '')))
}

/**
 * Everything blueprint.test.ts checks of render.yaml against shared/routes.json and the profile's
 * addresses, as one list of problems; empty when the blueprint would pass. Throws when the reader
 * cannot read the file. `serviceNames`, when given, are the names the two services must carry.
 */
export function blueprintProblems(
  text: string,
  prerenderedPaths: string[],
  site: { siteUrl: string; apiUrl: string },
  serviceNames?: { backend: string; staticSite: string },
): string[] {
  const { backend, staticSite } = servicesOf(text)
  if (!backend || !staticSite) return ['render.yaml: expected a service with runtime: node and one with runtime: static']
  const rules = staticSite.routes
  const backendDomains = backend.lists.domains ?? []
  const staticDomains = staticSite.lists.domains ?? []
  const asRule = (r: Route) => `${r.source} -> ${r.destination}`
  const catchAll = rules.findIndex(r => r.source === '/*')
  return [
    ...rewriteHosts(text)
      .filter(host => !backendDomains.includes(host))
      .map(host => `a rewrite proxies to ${host}, which is not a domain of the backend`),
    ...(backendDomains.includes(new URL(site.apiUrl).hostname) ? [] : [`the backend's domains lack the API's host ${new URL(site.apiUrl).hostname}`]),
    ...(staticDomains.includes(new URL(site.siteUrl).hostname) ? [] : [`the static site's domains lack the site's host ${new URL(site.siteUrl).hostname}`]),
    ...(catchAll === rules.length - 1 && catchAll !== -1 ? [] : ['the SPA catch-all (/* -> /index.html) is not the last rule']),
    ...previewRuleProblems(rules, `https://${backendDomains[0]}`),
    ...missingPageRules(rules, prerenderedPaths).map(r => `missing or misplaced page rule ${asRule(r)}`),
    ...stalePageRules(rules, prerenderedPaths).map(r => `page rule for a page not prerendered: ${asRule(r)}`),
    ...shadowedRules(rules).map(r => `rule below one that already matches it: ${asRule(r)}`),
    ...(serviceNames && backend.fields.name !== serviceNames.backend ? [`the backend is named ${backend.fields.name}, not ${serviceNames.backend}`] : []),
    ...(serviceNames && staticSite.fields.name !== serviceNames.staticSite
      ? [`the static site is named ${staticSite.fields.name}, not ${serviceNames.staticSite}`]
      : []),
  ]
}
