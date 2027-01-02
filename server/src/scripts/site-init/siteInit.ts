/**
 * `npm run site:init`: turns a clone of the engine into a new site in one run. It writes the site
 * profile from the flags and a starter kit's topics, and rewrites the files tests hold to the
 * profile (`handEdits.ts`, `renderYaml.ts`), then prints what is still edited by hand. Every file
 * is computed and checked (the profile by its schema, render.yaml by blueprint.test.ts's checks)
 * before any is written, so a file it cannot edit leaves all of them as they were.
 */
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { blueprintProblems } from '../../lib/renderBlueprint.js'
import { isEnglish, languageName } from '../../lib/siteLanguage.js'
import { parseSiteProfile, type SiteProfile } from '../../lib/siteProfile.js'
import { isUpstreamProfile, UPSTREAM_REPOSITORY } from '../../lib/upstreamSite.js'
import { kitFolderOf } from '../kits/args.js'
import { kitDir, listKitNames, loadKit, type Kit } from '../kits/kit.js'
import { parseSiteInitArgs, USAGE, type SiteInitOptions } from './args.js'
import { rewriteRobotsTxt, rewriteRoutesJson, rewriteWebmanifest, rewriteWidgetJs } from './handEdits.js'
import { serviceName, siteDomains } from './identity.js'
import { addressProblems, nameProblems } from './inputs.js'
import { buildSiteProfile, formatJson, TEXT_FLAGS, type BuiltProfile } from './profile.js'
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
  /** Writes a file; `writeFileSync` unless a test gives another. */
  writeFile?: (path: string, text: string) => void
}

/** Each file's new text, computed from its current text and the new profile, render.yaml checked as CI checks it. */
function plannedFiles(read: (file: EditedFile) => string, built: BuiltProfile, site: SiteProfile): Record<EditedFile, string> {
  const slugs = site.topics.map(t => t.slug)
  const service = serviceName(site.name, site.siteUrl)
  const routes = rewriteRoutesJson(read('shared/routes.json'), slugs)
  const blueprint = rewriteRenderYaml(read('render.yaml'), {
    serviceName: service,
    apiHost: new URL(site.apiUrl).hostname,
    siteDomains: siteDomains(site.siteUrl),
    topicSlugs: slugs,
  })
  const paths = (JSON.parse(routes) as { routes: { path: string }[] }).routes.map(r => r.path)
  const problems = blueprintProblems(blueprint, paths, site, { backend: `${service}-api`, staticSite: service })
  if (problems.length > 0) throw new Error(`render.yaml as it would be written fails the blueprint checks; edit it by hand:\n  - ${problems.join('\n  - ')}`)
  return {
    'shared/site-profile.json': formatJson(built.profile),
    'shared/routes.json': routes,
    'render.yaml': blueprint,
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
    "  - the legal notice and privacy page, written for an operator in Germany under the GDPR with this site's services (client/src/pages/ImprintPage.tsx, PrivacyPage.tsx): rewrite them for yours",
    "  - visitor statistics: none until analytics.pirschCode in shared/site-profile.json holds your own Pirsch site's code; the privacy page describes them either way",
    "  - render.yaml's region and plan; the Render deploy hooks as CI secrets; .github/FUNDING.yml and the README",
    ...(isEnglish(site.language)
      ? []
      : ['  - the interface text, AI labels and fixed copy, which stay English (.context/site-profile.md, "What stays English")']),
  ]
}

/** What the run would write and what to tell the person about it. */
function report(say: (line: string) => void, kit: Kit, built: BuiltProfile, site: SiteProfile, changed: (file: EditedFile) => boolean, dryRun: boolean) {
  say(`${site.name} (${site.siteUrl}, API ${site.apiUrl}), crawler ${site.crawler.productToken}, language ${site.language}`)
  say(`topics from kit "${kit.name}": ${site.topics.map(t => `${t.slug} (${t.color})`).join(', ')}`)
  if (site.topics.length < 3) say('fewer than three topics: the homepage and edition tests lay sections out from at least three')
  const guids = `${site.podcast.feedGuid}, ${site.podcast.uplifting.feedGuid}`
  say(
    built.guidsKept
      ? `podcast feed GUIDs kept from the current profile, as a feed's GUID never changes once it is public, even when its address moves: ${guids}`
      : `podcast feed GUIDs made from ${site.siteUrl}, permanent once a feed is public: ${guids}`,
  )
  for (const file of EDITED_FILES) say(`${changed(file) ? (dryRun ? 'would change' : 'changed') : 'unchanged'}: ${file}`)
  if (built.placeholders.length > 0)
    say(
      `TODO placeholders in shared/site-profile.json, shown on the legal notice: ${built.placeholders.join(', ')} (--operator-name, --operator-address, --operator-email)`,
    )
  say(`defaults to check in shared/site-profile.json: ${built.derived.map(field => `${field} ${JSON.stringify(valueAt(built.profile, field))}`).join(', ')}`)
  const english = isEnglish(site.language) ? [] : built.derived.filter((field): field is keyof typeof TEXT_FLAGS => field in TEXT_FLAGS)
  if (english.length > 0) {
    const language = `${languageName(site.language)} (${site.language})`
    const texts = english.map(field => `${field} ${JSON.stringify(valueAt(built.profile, field))} (${TEXT_FLAGS[field]})`).join(', ')
    say(`written in English, though readers read ${language}: ${texts}; give each in ${languageName(site.language)} with its flag, or edit the profile`)
  }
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

  const refused = [...nameProblems(options.name), ...addressProblems(options.siteUrl, options.apiUrl)]
  if (refused.length > 0) {
    refused.forEach(problem => say(`refused: ${problem}`))
    return 1
  }

  let files: Record<EditedFile, string>
  let site: SiteProfile
  try {
    const current = JSON.parse(read('shared/site-profile.json')) as Record<string, unknown>
    if (isUpstreamProfile({ name: String(current.name), siteUrl: String(current.siteUrl) }) && io.upstreamRepository && !options.force) {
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
    site = parseSiteProfile(built.profile)
    const planned = plannedFiles(read, built, site)
    files = planned
    report(say, kit, built, site, file => planned[file] !== read(file), options.dryRun)
  } catch (err) {
    say(`nothing written: ${err instanceof Error ? err.message : String(err)}`)
    return 1
  }

  byHand(io.repoRoot, site).forEach(line => io.log(line))
  if (options.dryRun) {
    say('dry run: nothing written')
    return 0
  }

  const writeFile = io.writeFile ?? ((path: string, text: string) => writeFileSync(path, text))
  const written: EditedFile[] = []
  for (const file of EDITED_FILES) {
    if (files[file] === read(file)) continue
    try {
      writeFile(join(io.repoRoot, file), files[file])
    } catch (err) {
      say(`writing ${file} failed: ${err instanceof Error ? err.message : String(err)}`)
      say(
        written.length > 0
          ? `already written: ${written.join(', ')}; git checkout -- ${written.join(' ')} restores them, or fix the cause and run again`
          : 'no file was written',
      )
      return 1
    }
    written.push(file)
  }
  if (io.upstreamRepository)
    say(`origin is still ${UPSTREAM_REPOSITORY}: point it at your own repository, or upstreamProfile.test.ts fails (it guards this site's pins)`)
  return 0
}
