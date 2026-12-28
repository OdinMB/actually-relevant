/**
 * The script end to end, into a copy of the files it edits: what it writes must pass the checks
 * CI runs on those files (the profile's validation, lib/siteProfile.test.ts's topic pages,
 * blueprint.test.ts's rewrites and domains, client/src/siteProfile.test.ts's public files).
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { dirname, join, resolve } from 'path'
import { fileURLToPath } from 'url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseSiteProfile, type SiteProfile } from '../../lib/siteProfile.js'
import { blueprintProblems, servicesOf } from '../../lib/renderBlueprint.js'
import { UPSTREAM_IDENTITY } from '../../lib/upstreamSite.js'
import { EDITED_FILES, runSiteInit } from './siteInit.js'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

const flags = [
  '--kit',
  'climate-solutions',
  '--name',
  'Climate Desk',
  '--site-url',
  'https://climatedesk.example',
  '--api-url',
  'https://api.climatedesk.example',
  '--github-repo',
  'https://github.com/example/climate-desk',
]
/** Another site, with another kit and other addresses. */
const other = [
  '--kit',
  'ai-policy',
  '--name',
  'Desk',
  '--site-url',
  'https://desk.example',
  '--api-url',
  'https://api.desk.example',
  '--github-repo',
  'https://github.com/example/desk',
]

let root: string
let lines: string[]
const read = (file: string) => readFileSync(join(root, file), 'utf8')
const run = (argv: string[], upstreamRepository = false, writeFile?: (path: string, text: string) => void) =>
  runSiteInit(argv, { repoRoot: root, upstreamRepository, log: line => lines.push(line), ...(writeFile ? { writeFile } : {}) })
const withFlag = (flag: string, value: string) => flags.map((arg, i) => (flags[i - 1] === flag ? value : arg))
const snapshot = () => Object.fromEntries(EDITED_FILES.map(file => [file, read(file)]))

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'site-init-'))
  for (const file of EDITED_FILES) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    cpSync(join(REPO_ROOT, file), join(root, file))
  }
  lines = []
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

/** Text as it stands inside a single-quoted JavaScript string, as client/src/siteProfile.test.ts reads it. */
const inJsString = (text: string) => text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

/** What CI checks of the files a fork edits, against the profile in the same folder; empty when all pass. */
function ciProblems(): string[] {
  const problems: string[] = []
  let profile: SiteProfile
  try {
    profile = parseSiteProfile(JSON.parse(read('shared/site-profile.json')))
  } catch (err) {
    return [`profile: ${String(err)}`]
  }
  // server/src/lib/siteProfile.test.ts
  const paths = (JSON.parse(read('shared/routes.json')) as { routes: { path: string }[] }).routes.map(r => r.path)
  const topicPages = paths.filter(path => /^\/issues\/[^/]+$/.test(path)).sort()
  if (JSON.stringify(topicPages) !== JSON.stringify(profile.topics.map(t => `/issues/${t.slug}`).sort()))
    problems.push(`routes.json topic pages: ${topicPages}`)
  // server/src/blueprint.test.ts (its checks against routes.json and the profile's addresses)
  problems.push(...blueprintProblems(read('render.yaml'), paths, profile).map(p => `render.yaml: ${p}`))
  // client/src/siteProfile.test.ts, which reads the name as widget.js's single-quoted strings hold it
  if (!read('client/public/robots.txt').includes(`Sitemap: ${profile.siteUrl}/sitemap.xml`)) problems.push('robots.txt')
  if ((JSON.parse(read('client/public/site.webmanifest')) as { name: string }).name !== profile.name) problems.push('site.webmanifest')
  const widget = read('client/public/widget.js')
  const name = inJsString(profile.name)
  for (const expected of [
    `var API_BASE = '${profile.apiUrl}/api'`,
    `var SITE_URL = '${profile.siteUrl}'`,
    `var AI_HEADER = 'AI-generated headlines from ${name}'`,
    `Powered by ${name}`,
    `script.getAttribute('data-title') || '${name}'`,
  ])
    if (!widget.includes(expected)) problems.push(`widget.js: ${expected}`)
  return problems
}

describe('runSiteInit', () => {
  it("writes a fork's profile and hand edits that pass every check CI runs on them", () => {
    expect(run(flags)).toBe(0)
    expect(ciProblems()).toEqual([])
    const profile = parseSiteProfile(JSON.parse(read('shared/site-profile.json')))
    expect(profile.topics.map(t => t.slug)).toEqual(['decarbonization', 'adaptation-resilience', 'nature-carbon', 'policy-finance'])
    const { backend, staticSite } = servicesOf(read('render.yaml'))
    expect(backend?.lists.domains).toEqual(['api.climatedesk.example'])
    expect(staticSite?.lists.domains).toEqual(['climatedesk.example', 'www.climatedesk.example'])
    expect([backend?.fields.name, staticSite?.fields.name]).toEqual(['climate-desk-api', 'climate-desk'])
    // Nothing of this site's addresses left in the files it edited
    for (const file of EDITED_FILES) expect(read(file), file).not.toMatch(/actuallyrelevant\.news|Actually Relevant/)
  })

  it('fails those same checks when any one file is left as it was for another site (so the checks can fail)', () => {
    expect(run(other)).toBe(0)
    const previous = snapshot()
    expect(run(flags)).toBe(0)
    const written = snapshot()
    for (const file of EDITED_FILES.filter(f => f !== 'shared/site-profile.json')) {
      writeFileSync(join(root, file), previous[file] as string)
      expect(ciProblems().join('\n'), file).toContain(file.split('/').pop())
      writeFileSync(join(root, file), written[file] as string)
    }
    expect(ciProblems()).toEqual([])
  })

  it('gives the same files when run again, and moves a fork to its new values when run with others', () => {
    expect(run(flags)).toBe(0)
    const once = snapshot()
    expect(run(flags)).toBe(0)
    expect(snapshot()).toEqual(once)
    expect(run(other)).toBe(0)
    expect(ciProblems()).toEqual([])
    for (const file of EDITED_FILES) expect(read(file), file).not.toMatch(/climatedesk|Climate Desk|decarbonization/)
  })

  it('writes nothing on a dry run, and says what it would change', () => {
    const before = snapshot()
    expect(run([...flags, '--dry-run'])).toBe(0)
    expect(snapshot()).toEqual(before)
    expect(lines.join('\n')).toMatch(/dry run/)
    expect(lines.filter(line => EDITED_FILES.some(file => line.includes(file))).length).toBeGreaterThanOrEqual(EDITED_FILES.length)
  })

  it('names the English texts it wrote for a site in another language, with the flag for each, and only those', () => {
    const englishLine = () => lines.find(line => /in English/.test(line))
    expect(run([...flags, '--language', 'es', '--claim', 'Noticias del clima.', '--dry-run'])).toBe(0)
    const line = englishLine()
    expect(line).toBeDefined()
    for (const flag of ['--tagline', '--claim-support', '--uplifting-name']) expect(line).toContain(flag)
    expect(line).not.toMatch(/--claim(?!-)/)
    expect(line).toContain('"Curated by AI."')

    lines = []
    expect(run([...flags, '--language', 'en-GB', '--dry-run'])).toBe(0)
    expect(englishLine()).toBeUndefined()

    lines = []
    const translated = ['--tagline', 'Clima', '--claim', 'Noticias.', '--claim-support', 'Por IA.', '--uplifting-name', 'Buenas noticias']
    expect(run([...flags, '--language', 'es', ...translated, '--dry-run'])).toBe(0)
    expect(englishLine()).toBeUndefined()
  })

  it("refuses this site's own repository while it has this site's profile, unless forced", () => {
    // This site's identity, whichever profile the repository running the test has
    const profile = JSON.parse(read('shared/site-profile.json')) as Record<string, unknown>
    writeFileSync(join(root, 'shared/site-profile.json'), JSON.stringify({ ...profile, ...UPSTREAM_IDENTITY }))
    const before = snapshot()
    expect(run(flags, true)).toBe(1)
    expect(snapshot()).toEqual(before)
    expect(lines.join('\n')).toMatch(/--force/)
    // A dry run writes nothing anyway, so it goes ahead and says the real run would be refused
    lines = []
    expect(run([...flags, '--dry-run'], true)).toBe(0)
    expect(snapshot()).toEqual(before)
    expect(lines.join('\n')).toMatch(/would be refused/)
    expect(run([...flags, '--force'], true)).toBe(0)
    expect(ciProblems()).toEqual([])
    // Once the profile is the fork's, a second run needs no --force
    expect(run(flags, true)).toBe(0)
  })

  it('writes nothing when one file cannot be edited, and names it', () => {
    const widget = join(root, 'client/public/widget.js')
    cpSync(join(REPO_ROOT, 'client/public/robots.txt'), widget)
    const before = snapshot()
    expect(run(flags)).toBe(1)
    expect(snapshot()).toEqual(before)
    expect(lines.join('\n')).toMatch(/widget\.js/)
  })

  it('writes a name with an apostrophe so that widget.js stays valid and the checks still pass', () => {
    expect(run(withFlag('--name', "The People's Brief"))).toBe(0)
    expect(ciProblems()).toEqual([])
    expect(read('client/public/widget.js')).toContain("Powered by The People\\'s Brief")
    expect(parseSiteProfile(JSON.parse(read('shared/site-profile.json'))).crawler.productToken).toBe('ThePeoplesBrief')
  })

  it("refuses, writing nothing, a render.yaml it would write that CI's blueprint checks refuse", () => {
    // A page rule it does not write (only topic pages) is gone, so the blueprint would miss /about
    const text = read('render.yaml').replace('      - type: rewrite\n        source: /about\n        destination: /about/index.html\n', '')
    writeFileSync(join(root, 'render.yaml'), text)
    const before = snapshot()
    expect(run(flags)).toBe(1)
    expect(snapshot()).toEqual(before)
    expect(lines.join('\n')).toMatch(/render\.yaml[\s\S]*page rule \/about/)
  })

  it('refuses an onrender.com address and a name with markup in it, writing nothing', () => {
    const before = snapshot()
    expect(run(withFlag('--site-url', 'https://climatedesk.onrender.com'))).toBe(1)
    expect(run(withFlag('--name', 'Climate <Desk>'))).toBe(1)
    expect(run(withFlag('--api-url', 'https://api.climatedesk.example/v1'))).toBe(1)
    expect(snapshot()).toEqual(before)
    expect(lines.join('\n')).toMatch(/onrender\.com/)
  })

  it("keeps a fork's podcast feed GUIDs when its address changes, and says so", () => {
    expect(run(flags)).toBe(0)
    const guid = parseSiteProfile(JSON.parse(read('shared/site-profile.json'))).podcast.feedGuid
    lines = []
    expect(run(withFlag('--site-url', 'https://desk.example'))).toBe(0)
    expect(parseSiteProfile(JSON.parse(read('shared/site-profile.json'))).podcast.feedGuid).toBe(guid)
    expect(lines.join('\n')).toMatch(/GUIDs kept/)
  })

  it('names the files already written when a write fails partway', () => {
    let writes = 0
    const failingThird = (path: string, text: string) => {
      if (++writes === 3) throw new Error('disk full')
      writeFileSync(path, text)
    }
    // Another site than the files are for, whichever profile the repository running the test has, so every file changes
    const target = parseSiteProfile(JSON.parse(read('shared/site-profile.json'))).name === 'Climate Desk' ? other : flags
    expect(run(target, false, failingThird)).toBe(1)
    const report = lines.join('\n')
    expect(report).toMatch(/disk full/)
    expect(report).toMatch(/already written: shared\/site-profile\.json, shared\/routes\.json/)
    expect(report).not.toMatch(/nothing written/)
  })

  it('lists the topic illustrations the site still lacks', () => {
    mkdirSync(join(root, 'client/public/illustrations'), { recursive: true })
    cpSync(join(REPO_ROOT, 'client/public/robots.txt'), join(root, 'client/public/illustrations/decarbonization.png'))
    expect(run(flags)).toBe(0)
    const report = lines.join('\n')
    expect(report).not.toContain('illustrations/decarbonization.png')
    expect(report).toContain('illustrations/policy-finance.png')
    expect(existsSync(join(root, 'client/public/illustrations/policy-finance.png'))).toBe(false)
  })

  it('refuses an unknown kit and a bad flag, writing nothing', () => {
    const before = snapshot()
    expect(run(['--kit', 'no-such-kit', ...flags.slice(2)])).toBe(1)
    expect(run([...flags, '--language', 'Spanish'])).toBe(1)
    expect(run([...flags, '--bogus'])).toBe(1)
    expect(snapshot()).toEqual(before)
  })
})
