/**
 * Whether the tests run with this site's own profile (.context/site-profile.md, "A fork's own test suite").
 * Tests that pin this site's exact output (the filled index.html's head lines) run only then, as
 * `it.runIf(isUpstreamProfile())`; a fork's CI skips them. Every other test reads its expectations from
 * the profile and runs everywhere.
 * The server keeps the same check in server/src/test/upstreamProfile.ts.
 */
import { execFileSync } from 'node:child_process'
import { SITE_PROFILE, type SiteProfile } from '../siteProfile'

/** This site's name and address: a profile with both is this site's, whatever else changed in it. */
export const UPSTREAM_IDENTITY = { name: 'Actually Relevant', siteUrl: 'https://actuallyrelevant.news' } as const

/** This site's repository on GitHub, as GitHub Actions names it in GITHUB_REPOSITORY. */
export const UPSTREAM_REPOSITORY = 'OdinMB/actually-relevant'

export function isUpstreamProfile(profile: Pick<SiteProfile, 'name' | 'siteUrl'> = SITE_PROFILE): boolean {
  return profile.name === UPSTREAM_IDENTITY.name && profile.siteUrl === UPSTREAM_IDENTITY.siteUrl
}

/** The clone's origin address, or null without git or an origin. */
function gitOriginUrl(): string | null {
  try {
    const url = execFileSync('git', ['config', '--get', 'remote.origin.url'], { cwd: __dirname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    return url.trim() || null
  } catch {
    return null
  }
}

const UPSTREAM_ORIGIN = new RegExp(`[/:]${UPSTREAM_REPOSITORY.replace('/', '\\/')}(\\.git)?\\/?$`, 'i')

/** Whether this is this site's repository: CI's repository where CI names one, else the clone's origin. */
export function isUpstreamRepository(env: Record<string, string | undefined> = process.env, originUrl: string | null = gitOriginUrl()): boolean {
  if (env.GITHUB_REPOSITORY) return env.GITHUB_REPOSITORY.toLowerCase() === UPSTREAM_REPOSITORY.toLowerCase()
  return originUrl !== null && UPSTREAM_ORIGIN.test(originUrl)
}
