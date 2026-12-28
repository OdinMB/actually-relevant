/**
 * render.yaml rewritten for a new site (`.context/site-profile.md`, "What a fork still edits by
 * hand"): both services' names and custom domains, every mention of the API's old host (the
 * rewrites that proxy to it and the comments that name it), and the static site's topic page
 * rules. Everything else, comments and order included, stays as it is. Throws naming what it could
 * not find, so the person edits the file by hand. `site:init` then runs blueprint.test.ts's checks
 * (`blueprintProblems()`) on the result before it writes anything.
 */
import { scalar } from '../../lib/renderBlueprint.js'

export interface BlueprintChange {
  /** The static site's service name; the backend's is this with `-api`. */
  serviceName: string
  apiHost: string
  siteDomains: string[]
  topicSlugs: string[]
}

const TOPIC_PAGE = /^\/issues\/[a-z0-9]+(?:-[a-z0-9]+)*$/

/** One service's lines with its name and domain list replaced, and the domains it listed before. */
function editService(lines: string[], runtime: string, name: string, domains: string[]): { lines: string[]; oldDomains: string[] } {
  const listAt = lines.findIndex(line => /^ {4}domains:\s*$/.test(line))
  if (listAt === -1) throw new Error(`render.yaml: the ${runtime} service has no domains: list; edit it by hand`)
  let end = listAt + 1
  while (end < lines.length && /^ {6}- \S+\s*$/.test(lines[end] as string)) end++
  const oldDomains = lines.slice(listAt + 1, end).map(line => scalar(line.trim().slice(2)))
  const withDomains = [...lines.slice(0, listAt + 1), ...domains.map(domain => `      - ${domain}`), ...lines.slice(end)]
  const nameAt = withDomains.findIndex(line => /^ {4}name:/.test(line))
  if (nameAt !== -1) withDomains[nameAt] = `    name: ${name}`
  else withDomains.splice(withDomains.findIndex(line => /^ {4}runtime:/.test(line)) + 1, 0, `    name: ${name}`)
  return { lines: withDomains, oldDomains }
}

interface RuleBlock {
  /** Its `- type:` line and the field lines under it. */
  start: number
  end: number
  source?: string
  destination?: string
}

/** The static site's rules: each `      - type:` line with the deeper lines that follow it. */
function ruleBlocks(lines: string[]): RuleBlock[] {
  const blocks: RuleBlock[] = []
  lines.forEach((line, i) => {
    if (!/^ {6}- type:/.test(line)) return
    const block: RuleBlock = { start: i, end: i + 1 }
    while (block.end < lines.length && /^ {8}\S/.test(lines[block.end] as string)) {
      const field = /^ {8}(source|destination):\s*(.*)$/.exec(lines[block.end] as string)
      if (field) block[field[1] as 'source' | 'destination'] = scalar(field[2] as string)
      block.end++
    }
    blocks.push(block)
  })
  return blocks
}

/** The static site's lines with one page rule per topic, where the old topic page rules were (else after `/issues`'s). */
function editTopicRules(lines: string[], slugs: string[]): string[] {
  const blocks = ruleBlocks(lines)
  const topicRules = blocks.filter(b => b.source !== undefined && TOPIC_PAGE.test(b.source) && b.destination === `${b.source}/index.html`)
  const issuesRule = blocks.find(b => b.source === '/issues')
  const at = topicRules[0]?.start ?? issuesRule?.end
  if (at === undefined) throw new Error('render.yaml: no topic page rule and no /issues rule to put them after; edit it by hand')
  const removed = new Set(topicRules.flatMap(b => Array.from({ length: b.end - b.start }, (_, k) => b.start + k)))
  const rules = slugs.flatMap(slug => ['      - type: rewrite', `        source: /issues/${slug}`, `        destination: /issues/${slug}/index.html`])
  return [...lines.filter((_, i) => i < at && !removed.has(i)), ...rules, ...lines.filter((_, i) => i >= at && !removed.has(i))]
}

/** A host as a whole name: not part of a longer host or word. */
const hostPattern = (host: string) => new RegExp(`(?<![A-Za-z0-9.-])${host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9-]|\\.[A-Za-z0-9])`, 'g')

export function rewriteRenderYaml(text: string, change: BlueprintChange): string {
  const lines = text.split('\n')
  const starts = lines.flatMap((line, i) => (/^ {2}- type:/.test(line) ? [i] : []))
  const services = starts.map((start, k) => {
    const block = lines.slice(start, starts[k + 1] ?? lines.length)
    const runtime = block.map(line => /^ {4}runtime:\s*(\S+)/.exec(line)?.[1]).find(r => r !== undefined)
    return { block, runtime: runtime === undefined ? undefined : scalar(runtime) }
  })
  for (const runtime of ['node', 'static']) {
    if (services.filter(s => s.runtime === runtime).length !== 1) throw new Error(`render.yaml: expected one service with runtime: ${runtime}; edit it by hand`)
  }

  let oldApiHosts: string[] = []
  const edited = services.flatMap(({ block, runtime }) => {
    if (runtime === 'node') {
      const backend = editService(block, runtime, `${change.serviceName}-api`, [change.apiHost])
      oldApiHosts = backend.oldDomains
      return backend.lines
    }
    if (runtime === 'static') return editTopicRules(editService(block, runtime, change.serviceName, change.siteDomains).lines, change.topicSlugs)
    return block
  })

  let result = [...lines.slice(0, starts[0]), ...edited].join('\n')
  for (const host of oldApiHosts) if (host !== change.apiHost) result = result.replace(hostPattern(host), () => change.apiHost)
  return result
}
