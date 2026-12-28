/**
 * What makes a profile and a repository this site's own (.context/site-profile.md, "A fork's own test
 * suite"): the identity pins run only under this site's profile, their guard fails when this site's
 * repository runs under another, and `site:init` refuses to overwrite this site's profile here. The
 * tests read it through src/test/upstreamProfile.ts; the client keeps the same check in
 * client/src/test/upstreamProfile.ts.
 */
import { execFileSync } from 'child_process'
import { dirname } from 'path'
import { fileURLToPath } from 'url'
import type { SiteProfile } from './siteProfile.js'

/** This site's name and address: a profile with both is this site's, whatever else changed in it. */
export const UPSTREAM_IDENTITY = { name: 'Actually Relevant', siteUrl: 'https://actuallyrelevant.news' } as const

/** This site's repository on GitHub, as GitHub Actions names it in GITHUB_REPOSITORY. */
export const UPSTREAM_REPOSITORY = 'OdinMB/actually-relevant'

export function isUpstreamProfile(profile: Pick<SiteProfile, 'name' | 'siteUrl'>): boolean {
  return profile.name === UPSTREAM_IDENTITY.name && profile.siteUrl === UPSTREAM_IDENTITY.siteUrl
}

/** The origin address of the clone this file is in, or null without git or an origin. */
export function gitOriginUrl(): string | null {
  try {
    const cwd = dirname(fileURLToPath(import.meta.url))
    const url = execFileSync('git', ['config', '--get', 'remote.origin.url'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    return url.trim() || null
  } catch {
    return null
  }
}

const UPSTREAM_ORIGIN = new RegExp(`[/:]${UPSTREAM_REPOSITORY.replace('/', '\\/')}(\\.git)?\\/?$`, 'i')

/**
 * Whether this is this site's repository: CI's repository (`GITHUB_REPOSITORY`) where CI names one,
 * else the clone's origin. The caller passes both, so this module reads no environment variable.
 */
export function isUpstreamRepository(env: Record<string, string | undefined>, originUrl: string | null): boolean {
  if (env.GITHUB_REPOSITORY) return env.GITHUB_REPOSITORY.toLowerCase() === UPSTREAM_REPOSITORY.toLowerCase()
  return originUrl !== null && UPSTREAM_ORIGIN.test(originUrl)
}
