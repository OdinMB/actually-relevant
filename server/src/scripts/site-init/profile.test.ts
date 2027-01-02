import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { parseSiteProfile, SITE_PROFILE_FILE } from '../../lib/siteProfile.js'
import { UPSTREAM_IDENTITY } from '../../lib/upstreamSite.js'
import type { Kit, KitIssue } from '../kits/kit.js'
import type { SiteInitOptions } from './args.js'
import { podcastFeedGuid } from './identity.js'
import { buildSiteProfile, formatJson } from './profile.js'

/**
 * The profile replaced, as this site's: the file's notes with this site's name and address, so that the
 * results do not hang on whose profile is on disk (after `site:init` it is a fork's, whose GUIDs are kept).
 */
const base = (): Record<string, unknown> => ({ ...JSON.parse(readFileSync(SITE_PROFILE_FILE, 'utf8')), ...UPSTREAM_IDENTITY })

const issue = (slug: string, parentSlug: string | null = null): KitIssue => ({
  slug,
  name: slug.toUpperCase(),
  description: '',
  promptFactors: '',
  promptAntifactors: '',
  promptRatings: '',
  intro: '',
  evaluationIntro: '',
  evaluationCriteria: '[]',
  makeADifference: '[]',
  parentSlug,
})

const kit: Kit = {
  name: 'Climate Solutions',
  description: 'Progress on climate change.',
  issues: ['a', 'b', 'c', 'd', 'e'].map(s => issue(s)).concat([issue('a-child', 'a')]),
  feeds: [],
}

const options: SiteInitOptions = {
  kit: { name: 'climate-solutions' },
  name: 'Climate Desk',
  siteUrl: 'https://climatedesk.example',
  apiUrl: 'https://api.climatedesk.example',
  githubRepo: 'https://github.com/example/climate-desk',
  operator: { address: [] },
  dryRun: false,
  force: false,
}

describe('buildSiteProfile', () => {
  it("makes a profile the server accepts: the kit's top-level topics with the colors in turn, no support or social link but the source, no founder card", () => {
    // From this site's profile, whatever the checkout's is, so the feed GUIDs are new ones (a fork's are kept, below)
    const { profile } = buildSiteProfile(options, kit, { ...base(), ...UPSTREAM_IDENTITY, analytics: { pirschCode: 'upstreamcode' } })
    const parsed = parseSiteProfile(profile)
    expect(parsed.topics.map(t => [t.slug, t.color])).toEqual([
      ['a', 'amber'],
      ['b', 'teal'],
      ['c', 'red'],
      ['d', 'indigo'],
      ['e', 'amber'],
    ])
    expect(parsed).toMatchObject({
      name: 'Climate Desk',
      language: 'en',
      siteUrl: 'https://climatedesk.example',
      apiUrl: 'https://api.climatedesk.example',
      crawler: { productToken: 'ClimateDesk', infoUrl: 'https://climatedesk.example' },
      support: null,
      social: { githubRepo: 'https://github.com/example/climate-desk', bluesky: null, mastodon: null, applePodcasts: null },
    })
    expect(parsed.analytics.pirschCode).toBeNull()
    expect(parsed.operator.founderProfile).toBe(false)
    expect(parsed.podcast.feedGuid).toBe(podcastFeedGuid('https://climatedesk.example', 'podcast.xml'))
    expect(parsed.podcast.uplifting.feedGuid).toBe(podcastFeedGuid('https://climatedesk.example', 'podcast-uplifting.xml'))
    expect(parsed.podcast.listenLinks).toEqual([])
  })

  it('keeps the notes of the profile it starts from, on the fields it keeps', () => {
    const { profile } = buildSiteProfile(options, kit, base())
    const before = base() as { $comment: string; topics: { $comment?: string }[]; support: unknown }
    expect(profile.$comment).toBe(before.$comment)
    expect((profile.topics as { $comment?: string }[])[0]?.$comment).toBe(before.topics[0]?.$comment)
  })

  it('marks the operator fields no flag gave as placeholders, and fills them from the flags', () => {
    const blank = buildSiteProfile(options, kit, base())
    expect(blank.placeholders).toEqual(['operator.name', 'operator.postalAddress', 'operator.email'])
    expect(JSON.stringify((blank.profile as { operator: unknown }).operator)).toMatch(/TODO/)

    const filled = buildSiteProfile(
      { ...options, operator: { name: 'Climate Desk e.V.', email: 'hello@climatedesk.example', address: ['Example Street 1', '10115 Berlin'] } },
      kit,
      base(),
    )
    expect(filled.placeholders).toEqual([])
    expect(parseSiteProfile(filled.profile).operator).toEqual({
      name: 'Climate Desk e.V.',
      postalAddress: ['Example Street 1', '10115 Berlin'],
      email: 'hello@climatedesk.example',
      editoriallyResponsible: { name: 'Climate Desk e.V.', postalAddress: ['Example Street 1', '10115 Berlin'] },
      founderProfile: false,
      $comment: (base().operator as { $comment: string }).$comment,
    })
    expect(parseSiteProfile(filled.profile).podcast.ownerEmail).toBe('hello@climatedesk.example')
  })

  it('writes English defaults for the texts no flag gave, names them for checking, and takes each flag that gives one', () => {
    const defaults = buildSiteProfile(options, kit, base())
    expect(parseSiteProfile(defaults.profile)).toMatchObject({
      titleTagline: 'Climate Solutions',
      claim: 'News on Climate Solutions.',
      claimSupport: 'Curated by AI.',
      upliftingEditionName: 'Climate Desk Good News',
      podcast: { uplifting: { showTitle: 'Climate Desk Good News' } },
    })
    expect(defaults.derived).toEqual(expect.arrayContaining(['titleTagline', 'claim', 'claimSupport', 'upliftingEditionName']))

    const given = buildSiteProfile(
      { ...options, tagline: 'Clima', claim: 'Noticias del clima.', claimSupport: 'Elegidas por IA.', upliftingName: 'Buenas noticias' },
      kit,
      base(),
    )
    expect(parseSiteProfile(given.profile)).toMatchObject({
      titleTagline: 'Clima',
      claim: 'Noticias del clima.',
      claimSupport: 'Elegidas por IA.',
      upliftingEditionName: 'Buenas noticias',
      podcast: { uplifting: { showTitle: 'Buenas noticias' } },
    })
    for (const field of ['titleTagline', 'claim', 'claimSupport', 'upliftingEditionName']) expect(given.derived).not.toContain(field)
  })

  it('takes a crawler token from its flag, and asks for one when the name gives none', () => {
    expect(parseSiteProfile(buildSiteProfile({ ...options, crawlerToken: 'DeskBot2' }, kit, base()).profile).crawler.productToken).toBe('DeskBot2')
    expect(() => buildSiteProfile({ ...options, name: 'новости' }, kit, base())).toThrow(/--crawler-token/)
  })

  it('refuses what the server would refuse, naming the field', () => {
    expect(() => buildSiteProfile({ ...options, language: 'Spanish' }, kit, base())).toThrow(/language/)
    expect(() => buildSiteProfile({ ...options, githubRepo: 'not a url' }, kit, base())).toThrow(/githubRepo/)
  })
})

describe('the podcast feed GUIDs', () => {
  it("makes new ones from the address when the profile replaced is this site's", () => {
    const upstream = { ...base(), ...UPSTREAM_IDENTITY }
    const { profile, guidsKept } = buildSiteProfile(options, kit, upstream)
    expect(guidsKept).toBe(false)
    expect(parseSiteProfile(profile).podcast.feedGuid).toBe(podcastFeedGuid(options.siteUrl, 'podcast.xml'))
  })

  it("keeps a fork's own, which are permanent, even when its address changes", () => {
    const first = buildSiteProfile(options, kit, { ...base(), ...UPSTREAM_IDENTITY }).profile
    const { profile, guidsKept } = buildSiteProfile({ ...options, siteUrl: 'https://desk.example' }, kit, first)
    expect(guidsKept).toBe(true)
    expect(parseSiteProfile(profile).podcast.feedGuid).toBe(podcastFeedGuid(options.siteUrl, 'podcast.xml'))
    expect(parseSiteProfile(profile).podcast.uplifting.feedGuid).toBe(podcastFeedGuid(options.siteUrl, 'podcast-uplifting.xml'))
  })

  it('makes new ones when the profile replaced has none that would load', () => {
    const broken = { ...base(), name: 'Other', podcast: { feedGuid: 'not-a-uuid' } }
    expect(buildSiteProfile(options, kit, broken).guidsKept).toBe(false)
  })
})

describe('formatJson', () => {
  it('puts a short object or list on one line, and anything long or carrying a note over several', () => {
    const value = { $comment: 'note', short: { a: 1, b: [1, 2] }, noted: { $comment: 'n', a: 1 }, long: { text: 'x'.repeat(170) }, empty: [] }
    expect(formatJson(value)).toBe(
      [
        '{',
        '  "$comment": "note",',
        '  "short": { "a": 1, "b": [1, 2] },',
        '  "noted": {',
        '    "$comment": "n",',
        '    "a": 1',
        '  },',
        '  "long": {',
        `    "text": "${'x'.repeat(170)}"`,
        '  },',
        '  "empty": []',
        '}',
        '',
      ].join('\n'),
    )
    expect(JSON.parse(formatJson(value))).toEqual(value)
  })
})
