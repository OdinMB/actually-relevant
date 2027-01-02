import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { loadSiteProfile, parseSiteProfile, SITE_PROFILE_FILE, siteDomain } from './siteProfile.js'
import { ROUTES_FILE } from './staticRoutes.js'

/** The checked-in profile as plain JSON, for edits a test makes before parsing it. */
const raw = (): Record<string, unknown> => JSON.parse(readFileSync(SITE_PROFILE_FILE, 'utf8'))

describe('site profile and the static pages', () => {
  it("lists one prerendered page per topic, and no topic page the profile doesn't have", () => {
    // A fork that changes its topics edits shared/routes.json too (and render.yaml, which blueprint.test.ts checks)
    const routes: { path: string }[] = JSON.parse(readFileSync(ROUTES_FILE, 'utf8')).routes
    const topicPages = routes.map(r => r.path).filter(path => /^\/issues\/[^/]+$/.test(path))
    expect(topicPages.sort()).toEqual(
      loadSiteProfile()
        .topics.map(t => `/issues/${t.slug}`)
        .sort(),
    )
  })
})

describe('site profile', () => {
  it('loads the checked-in profile', () => {
    const profile = loadSiteProfile()
    expect(profile.topics.length).toBeGreaterThan(0)
    expect(siteDomain(profile)).toBe(new URL(profile.siteUrl).hostname)
  })

  it('takes null for every optional link', () => {
    const json = raw()
    json.support = null
    json.social = { githubRepo: 'https://example.org/repo', bluesky: null, mastodon: null, applePodcasts: null }
    const profile = parseSiteProfile(json)
    expect(profile.support).toBeNull()
    expect(profile.social.mastodon).toBeNull()
  })

  it('refuses an address that ends in a slash, since paths are appended to it', () => {
    expect(() => parseSiteProfile({ ...raw(), siteUrl: 'https://example.org/' })).toThrow(/slash/)
    expect(() => parseSiteProfile({ ...raw(), apiUrl: 'https://api.example.org/' })).toThrow(/slash/)
    const crawler = raw().crawler as Record<string, unknown>
    expect(() => parseSiteProfile({ ...raw(), crawler: { ...crawler, infoUrl: 'https://example.org/bot/' } })).toThrow(/slash/)
  })

  it('refuses a misspelled field rather than ignore it', () => {
    expect(() => parseSiteProfile({ ...raw(), sitename: 'Typo' })).toThrow()
  })

  it('refuses a topic color without a palette, and the same slug twice', () => {
    const topic = { slug: 'a', name: 'A', color: 'amber' }
    expect(() => parseSiteProfile({ ...raw(), topics: [{ ...topic, color: 'chartreuse' }] })).toThrow()
    expect(() => parseSiteProfile({ ...raw(), topics: [topic, { ...topic, name: 'B' }] })).toThrow(/twice/)
    expect(() => parseSiteProfile({ ...raw(), topics: [] })).toThrow()
  })

  it('reads English when the profile names no language', () => {
    const json = raw()
    delete json.language
    expect(parseSiteProfile(json).language).toBe('en')
  })

  it('takes a BCP 47 language tag in its canonical form, and refuses anything else', () => {
    for (const language of ['es', 'es-CL', 'pt-BR', 'de']) expect(parseSiteProfile({ ...raw(), language }).language).toBe(language)
    for (const language of ['Spanish', 'ES', 'pt-br', 'es_CL', '', 'spanish', 'english', 'deutsch', 'und', 'root', 'xq'])
      expect(() => parseSiteProfile({ ...raw(), language })).toThrow(/language/)
  })

  it('counts no visitors when the profile names no Pirsch code, and refuses an address in its place', () => {
    const json = raw()
    delete json.analytics
    expect(parseSiteProfile(json).analytics.pirschCode).toBeNull()
    expect(() => parseSiteProfile({ ...raw(), analytics: { pirschCode: 'https://example.org' } })).toThrow(/identification code/)
  })

  it('refuses a GitHub link that is missing, since the AGPL asks for the source', () => {
    const json = raw()
    json.social = { githubRepo: null, bluesky: null, mastodon: null, applePodcasts: null }
    expect(() => parseSiteProfile(json)).toThrow()
  })
})
