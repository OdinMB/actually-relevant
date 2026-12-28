/**
 * `npm run site:init`: turns a clone of the engine into a new site in one run. It writes the site
 * profile from the flags and a starter kit's topics, and rewrites the files tests hold to the
 * profile (`handEdits.ts`, `renderYaml.ts`), then prints what is still edited by hand. Every file
 * is computed before any is written, so a file it cannot edit leaves all of them as they were.
 */
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { parseSiteProfile, type SiteProfile } from '../../lib/siteProfile.js'
import { isUpstreamProfile, UPSTREAM_REPOSITORY } from '../../test/upstreamProfile.js'
import { kitFolderOf } from '../kits/args.js'
import { kitDir, listKitNames, loadKit } from '../kits/kit.js'
import { parseSiteInitArgs, USAGE, type SiteInitOptions } from './args.js'
import { rewriteRobotsTxt, rewriteRoutesJson, rewriteWebmanifest, rewriteWidgetJs } from './handEdits.js'
import { serviceSlug, siteDomains } from './identity.js'
import { buildSiteProfile, formatJson, type BuiltProfile } from './profile.js'
import { rewriteRenderYaml } from './renderYaml.js'

/** The files the script writes, relative to the repository's root. */
export const EDITED_FILES = [
  'shared/site-profile.json',
  'shared/routes.json',
  'render.yaml',
  'client/public/robots.txt',
  'client/public/site.webmanifest',
  'client/public/widget.js',
] as const

type EditedFile = (typeof EDITED_FILES)[number]

export interface SiteInitIo {
  /** The repository's root folder. */
  repoRoot: string
  /** Whether this clone is this site's own repository (`isUpstreamRepository()`). */
  upstreamRepository: boolean
  log: (line: string) => void
}

/** Each file's new text, computed from its current text and the new profile. */
function plannedFiles(read: (file: EditedFile) => string, built: BuiltProfile, site: SiteProfile): Record<EditedFile, string> {
  const slugs = site.topics.map(t => t.slug)
  const service = serviceSlug(site.name) ?? (new URL(site.siteUrl).hostname.split('.')[0] as string)
  return {
    'shared/site-profile.json': formatJson(built.profile),
    'shared/routes.json': rewriteRoutesJson(read('shared/routes.json'), slugs),
    'render.yaml': rewriteRenderYaml(read('render.yaml'), {
      serviceName: service,
      apiHost: new URL(site.apiUrl).hostname,
      siteDomains: siteDomains(site.siteUrl),
      topicSlugs: slugs,
    }),
    'client/public/robots.txt': rewriteRobotsTxt(read('client/public/robots.txt'), site.siteUrl),
    'client/public/site.webmanifest': rewriteWebmanifest(read('client/public/site.webmanifest'), site.name),
    'client/public/widget.js': rewriteWidgetJs(read('client/public/widget.js'), site),
  }
}

/** A field of the profile by its dotted path ("podcast.audioBaseUrl"). */
const valueAt = (profile: Record<string, unknown>, path: string): unknown =>
  path.split('.').reduce<unknown>((value, key) => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined), profile)

function kitFolder(kit: SiteInitOptions['kit']): string {
  if ('dir' in kit) return kitFolderOf(kit.dir)
  if (!listKitNames().includes(kit.name)) throw new Error(`no kit named "${kit.name}"; the kits are: ${listKitNames().join(', ')} (or pass --kit-dir <folder>)`)
  return kitDir(kit.name)
}

/** What the person still does by hand, with where the docs say how. */
function byHand(root: string, site: SiteProfile): string[] {
  const missing = site.topics.map(t => `client/public/illustrations/${t.slug}.png`).filter(file => !existsSync(join(root, file)))
  return [
    'Still by hand (docs/run-your-own.md, "Before you go public"; the full list: .context/site-profile.md, "What a fork still edits by hand"):',
    '  - logos, favicons and app icons (client/public/images/logo-*, the uplifting wordmark in BrandLogo.tsx); then npm run images:og --prefix client for og-image.png',
    ...(missing.length > 0 ? [`  - the homepage's topic illustrations, missing: ${missing.join(', ')} (a topic without one shows none)`] : []),
    "  - the pages in this site's founder's own voice: /about, /stewardship, /compare, /news-fatigue, /no-ads-no-tracking, /methodology, /thank-you (rewrite or remove)",
    "  - the newsletter banner's tagline (client/src/components/NewsletterBanner.tsx)",
    '  - the Simple Analytics script in client/index.html (or build with SIMPLE_ANALYTICS_SCRIPT=off), the footer credit and the privacy page on it',
    "  - render.yaml's region and plan; the Render deploy hooks as CI secrets; .github/FUNDING.yml and the README",
    ...(site.language.startsWith('en')
      ? []
      : ['  - the interface text, AI labels and fixed copy, which stay English (.context/site-profile.md, "What stays English")']),
  ]
}

/** Runs the command; returns the exit code. */
export function runSiteInit(argv: string[], io: SiteInitIo): number {
  const say = (line: string) => io.log(`[site:init] ${line}`)
  const args = parseSiteInitArgs(argv)
  if (args.command !== 'init') {
    if (args.command === 'error') say(args.message)
    USAGE.forEach(line => io.log(line))
    return args.command === 'error' ? 1 : 0
  }
  const { options } = args
  const read = (file: EditedFile) => readFileSync(join(io.repoRoot, file), 'utf8')

  try {
    const current = JSON.parse(read('shared/site-profile.json')) as Record<string, unknown>
    const currentIdentity = { name: String(current.name), siteUrl: String(current.siteUrl) }
    if (isUpstreamProfile(currentIdentity) && io.upstreamRepository && !options.force) {
      const why = `this clone is ${UPSTREAM_REPOSITORY} itself, with its own site profile, which this would overwrite`
      const fix = 'point origin at your own repository first (git remote set-url origin <your repository>), which your tests need too, or pass --force'
      if (!options.dryRun) {
        say(`refused: ${why}; ${fix}.`)
        return 1
      }
      say(`without --force the real run would be refused: ${why}; ${fix}.`)
    }

    const kit = loadKit(kitFolder(options.kit))
    const built = buildSiteProfile(options, kit, current)
    const site = parseSiteProfile(built.profile)
    const files = plannedFiles(read, built, site)

    say(`${site.name} (${site.siteUrl}, API ${site.apiUrl}), crawler ${site.crawler.productToken}, language ${site.language}`)
    say(`topics from kit "${kit.name}": ${site.topics.map(t => `${t.slug} (${t.color})`).join(', ')}`)
    if (site.topics.length < 3) say('fewer than three topics: the homepage and edition tests lay sections out from at least three')
    say(`podcast feed GUIDs, permanent once a feed is public: ${site.podcast.feedGuid}, ${site.podcast.uplifting.feedGuid}`)
    for (const file of EDITED_FILES) say(`${files[file] === read(file) ? 'unchanged' : options.dryRun ? 'would change' : 'changed'}: ${file}`)
    if (built.placeholders.length > 0)
      say(
        `TODO placeholders in shared/site-profile.json, shown on the legal notice: ${built.placeholders.join(', ')} (--operator-name, --operator-address, --operator-email)`,
      )
    say(`defaults to check in shared/site-profile.json: ${built.derived.map(field => `${field} ${JSON.stringify(valueAt(built.profile, field))}`).join(', ')}`)
    byHand(io.repoRoot, site).forEach(line => io.log(line))
    if (options.dryRun) {
      say('dry run: nothing written')
      return 0
    }

    for (const file of EDITED_FILES) if (files[file] !== read(file)) writeFileSync(join(io.repoRoot, file), files[file])
    if (io.upstreamRepository)
      say(`origin is still ${UPSTREAM_REPOSITORY}: point it at your own repository, or upstreamProfile.test.ts fails (it guards this site's pins)`)
    return 0
  } catch (err) {
    say(`nothing written: ${err instanceof Error ? err.message : String(err)}`)
    return 1
  }
}
