/** The command line of `npm run site:init` (`index.ts`). */

export interface SiteInitOptions {
  /** A kit of `kits/` by name, or a kit folder (relative to where npm was run, as `db:seed:kit --dir`). */
  kit: { name: string } | { dir: string }
  name: string
  siteUrl: string
  apiUrl: string
  /** The public repository of the site's code, which the AGPL asks it to offer. */
  githubRepo: string
  language?: string
  tagline?: string
  claim?: string
  /** The line under the claim ("Curated by AI." unless given). */
  claimSupport?: string
  /** The second edition's name, of its newsletter and podcast ("<name> Good News" unless given). */
  upliftingName?: string
  crawlerToken?: string
  operator: { name?: string; email?: string; address: string[] }
  dryRun: boolean
  force: boolean
}

export type SiteInitArgs = { command: 'init'; options: SiteInitOptions } | { command: 'help' } | { command: 'error'; message: string }

export const USAGE = [
  'npm run site:init --prefix server -- --kit <kit> --name <site name> --site-url <https://…> --api-url <https://…> --github-repo <https://…>',
  '  [--kit-dir <folder> instead of --kit] [--language <BCP 47 tag>] [--tagline <text>] [--claim <text>] [--claim-support <text>]',
  '  [--uplifting-name <name>] [--crawler-token <token>]',
  '  [--operator-name <name>] [--operator-email <address>] [--operator-address <line>]... [--dry-run] [--force]',
]

/** The flags that take a value, and the option each sets. */
const VALUE_FLAGS = {
  '--kit': 'kit',
  '--kit-dir': 'kitDir',
  '--name': 'name',
  '--site-url': 'siteUrl',
  '--api-url': 'apiUrl',
  '--github-repo': 'githubRepo',
  '--language': 'language',
  '--tagline': 'tagline',
  '--claim': 'claim',
  '--claim-support': 'claimSupport',
  '--uplifting-name': 'upliftingName',
  '--crawler-token': 'crawlerToken',
  '--operator-name': 'operatorName',
  '--operator-email': 'operatorEmail',
  '--operator-address': 'operatorAddress',
} as const

type ValueKey = (typeof VALUE_FLAGS)[keyof typeof VALUE_FLAGS]

const REQUIRED: [ValueKey, string][] = [
  ['name', '--name'],
  ['siteUrl', '--site-url'],
  ['apiUrl', '--api-url'],
  ['githubRepo', '--github-repo'],
]

/** An address as the profile takes it: the code appends paths, so no trailing slash. */
const withoutTrailingSlash = (url: string) => url.replace(/\/+$/, '')

export function parseSiteInitArgs(argv: string[]): SiteInitArgs {
  if (argv.length === 0) return { command: 'help' }
  const values: Partial<Record<ValueKey, string>> = {}
  const address: string[] = []
  const kits: SiteInitOptions['kit'][] = []
  let dryRun = false
  let force = false

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string
    if (arg === '--help' || arg === '-h') return { command: 'help' }
    if (arg === '--dry-run') dryRun = true
    else if (arg === '--force') force = true
    else if (arg in VALUE_FLAGS) {
      const value = argv[++i]
      if (value === undefined || value.startsWith('--')) return { command: 'error', message: `${arg} needs a value` }
      const key = VALUE_FLAGS[arg as keyof typeof VALUE_FLAGS]
      if (key === 'kit') kits.push({ name: value })
      else if (key === 'kitDir') kits.push({ dir: value })
      else if (key === 'operatorAddress') address.push(value)
      else values[key] = value
    } else return { command: 'error', message: `unknown option ${arg}` }
  }

  if (kits.length > 1) return { command: 'error', message: 'name one kit: --kit or --kit-dir, once' }
  const missing = [...(kits.length === 0 ? ['--kit'] : []), ...REQUIRED.filter(([key]) => values[key] === undefined).map(([, flag]) => flag)]
  if (missing.length > 0) return { command: 'error', message: `missing ${missing.join(', ')}` }

  const options: SiteInitOptions = {
    kit: kits[0] as SiteInitOptions['kit'],
    name: values.name as string,
    siteUrl: withoutTrailingSlash(values.siteUrl as string),
    apiUrl: withoutTrailingSlash(values.apiUrl as string),
    githubRepo: values.githubRepo as string,
    operator: { address },
    dryRun,
    force,
  }
  if (values.language !== undefined) options.language = values.language
  if (values.tagline !== undefined) options.tagline = values.tagline
  if (values.claim !== undefined) options.claim = values.claim
  if (values.claimSupport !== undefined) options.claimSupport = values.claimSupport
  if (values.upliftingName !== undefined) options.upliftingName = values.upliftingName
  if (values.crawlerToken !== undefined) options.crawlerToken = values.crawlerToken
  if (values.operatorName !== undefined) options.operator.name = values.operatorName
  if (values.operatorEmail !== undefined) options.operator.email = values.operatorEmail
  return { command: 'init', options }
}
