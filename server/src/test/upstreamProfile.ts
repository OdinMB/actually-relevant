/**
 * Whether the tests run with this site's own profile (.context/site-profile.md, "A fork's own test suite").
 * Tests that pin this site's exact output (prompt snapshots, the newsletter's byte-for-byte snapshot) run
 * only then, as `describe.runIf(isUpstreamProfile())`; a fork's CI skips them. Every other test reads its
 * expectations from the profile and runs everywhere.
 * The definitions are in src/lib/upstreamSite.ts (site:init uses them too); this file gives the tests
 * the loaded profile, the environment and the clone's origin as defaults.
 * The client keeps the same check in client/src/test/upstreamProfile.ts.
 */
import { siteProfile, type SiteProfile } from '../lib/siteProfile.js'
import { gitOriginUrl, isUpstreamProfile as isUpstream, isUpstreamRepository as isUpstreamRepo } from '../lib/upstreamSite.js'

export { UPSTREAM_IDENTITY, UPSTREAM_REPOSITORY } from '../lib/upstreamSite.js'

export function isUpstreamProfile(profile: Pick<SiteProfile, 'name' | 'siteUrl'> = siteProfile): boolean {
  return isUpstream(profile)
}

/** Whether this is this site's repository: CI's repository where CI names one, else the clone's origin. */
export function isUpstreamRepository(env: NodeJS.ProcessEnv = process.env, originUrl: string | null = gitOriginUrl()): boolean {
  return isUpstreamRepo(env, originUrl)
}
