import { describe, it, expect } from 'vitest'
import { fileURLToPath } from 'url'
import { loadSiteProfile, siteProfile } from '../lib/siteProfile.js'
import { isUpstreamProfile, isUpstreamRepository, UPSTREAM_REPOSITORY } from './upstreamProfile.js'

const forkProfile = loadSiteProfile(fileURLToPath(new URL('../../../shared/fixtures/fork-site-profile.json', import.meta.url)))

describe('isUpstreamProfile', () => {
  it("is false for a fork's profile", () => {
    expect(isUpstreamProfile(forkProfile)).toBe(false)
  })

  it("is false when only the name or only the address is this site's", () => {
    expect(isUpstreamProfile({ ...forkProfile, name: 'Actually Relevant' })).toBe(false)
    expect(isUpstreamProfile({ ...forkProfile, siteUrl: 'https://actuallyrelevant.news' })).toBe(false)
  })

  it("is true for this site's name and address, whatever else changed", () => {
    expect(isUpstreamProfile({ ...forkProfile, name: 'Actually Relevant', siteUrl: 'https://actuallyrelevant.news' })).toBe(true)
  })
})

describe('isUpstreamRepository', () => {
  it("goes by CI's repository when there is one, whatever the clone's origin", () => {
    expect(isUpstreamRepository({ GITHUB_REPOSITORY: UPSTREAM_REPOSITORY }, null)).toBe(true)
    expect(isUpstreamRepository({ GITHUB_REPOSITORY: 'odinmb/Actually-Relevant' }, null)).toBe(true)
    expect(isUpstreamRepository({ GITHUB_REPOSITORY: 'example/civic-signal' }, 'https://github.com/OdinMB/actually-relevant.git')).toBe(false)
    expect(isUpstreamRepository({ GITHUB_REPOSITORY: 'example/actually-relevant' }, null)).toBe(false)
  })

  it("goes by the clone's origin outside CI, in each form git writes it", () => {
    for (const origin of [
      'https://github.com/OdinMB/actually-relevant',
      'https://github.com/OdinMB/actually-relevant.git',
      'git@github.com:OdinMB/actually-relevant.git',
      'http://proxy@127.0.0.1:8080/git/OdinMB/actually-relevant',
    ]) {
      expect(isUpstreamRepository({}, origin), origin).toBe(true)
    }
    for (const origin of ['https://github.com/example/actually-relevant.git', 'https://github.com/OdinMB/actually-relevant-fork', null]) {
      expect(isUpstreamRepository({}, origin), origin).toBe(false)
    }
  })
})

// The guard behind every `runIf(isUpstreamProfile())`: in this site's own repository the identity pins
// must run, so a profile edit here (a new address, a renamed site) fails instead of silently skipping them.
describe("the identity pins in this site's repository", () => {
  it("run wherever the repository is this site's own", () => {
    expect(
      isUpstreamRepository() && !isUpstreamProfile(siteProfile),
      `This is ${UPSTREAM_REPOSITORY}, but shared/site-profile.json is not this site's profile, so the tests that pin this site's ` +
        'output would be skipped. Here, keep the profile, or change UPSTREAM_IDENTITY in src/test/upstreamProfile.ts with it. ' +
        "In a fork, point the clone's origin at the fork's own repository (.context/site-profile.md, \"A fork's own test suite\").",
    ).toBe(false)
  })
})
