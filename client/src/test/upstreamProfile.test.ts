import { describe, it, expect } from 'vitest'
import forkProfile from '../../../shared/fixtures/fork-site-profile.json'
import { SITE_PROFILE } from '../siteProfile'
import { isUpstreamProfile, isUpstreamRepository, UPSTREAM_REPOSITORY } from './upstreamProfile'

describe('isUpstreamProfile', () => {
  it("is false for a fork's profile, or one with only this site's name or only its address", () => {
    expect(isUpstreamProfile(forkProfile)).toBe(false)
    expect(isUpstreamProfile({ ...forkProfile, name: 'Actually Relevant' })).toBe(false)
    expect(isUpstreamProfile({ ...forkProfile, siteUrl: 'https://actuallyrelevant.news' })).toBe(false)
  })

  it("is true for this site's name and address, whatever else changed", () => {
    expect(isUpstreamProfile({ ...forkProfile, name: 'Actually Relevant', siteUrl: 'https://actuallyrelevant.news' })).toBe(true)
  })
})

describe('isUpstreamRepository', () => {
  it("goes by CI's repository when there is one, else by the clone's origin", () => {
    expect(isUpstreamRepository({ GITHUB_REPOSITORY: UPSTREAM_REPOSITORY }, null)).toBe(true)
    expect(isUpstreamRepository({ GITHUB_REPOSITORY: 'example/civic-signal' }, 'git@github.com:OdinMB/actually-relevant.git')).toBe(false)
    expect(isUpstreamRepository({}, 'https://github.com/OdinMB/actually-relevant')).toBe(true)
    expect(isUpstreamRepository({}, 'https://github.com/example/actually-relevant.git')).toBe(false)
    expect(isUpstreamRepository({}, null)).toBe(false)
  })
})

// The guard behind every `runIf(isUpstreamProfile())`: in this site's own repository the identity pins
// must run, so a profile edit here (a new address, a renamed site) fails instead of silently skipping them.
describe("the identity pins in this site's repository", () => {
  it("run wherever the repository is this site's own", () => {
    expect(
      isUpstreamRepository() && !isUpstreamProfile(SITE_PROFILE),
      `This is ${UPSTREAM_REPOSITORY}, but shared/site-profile.json is not this site's profile, so the tests that pin this site's ` +
        'output would be skipped. Here, keep the profile, or change UPSTREAM_IDENTITY in src/test/upstreamProfile.ts with it. ' +
        "In a fork, point the clone's origin at the fork's own repository (.context/site-profile.md, \"A fork's own test suite\").",
    ).toBe(false)
  })
})
