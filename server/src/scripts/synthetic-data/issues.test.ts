import { describe, it, expect } from 'vitest'
import { loadSiteProfile, siteProfile } from '../../lib/siteProfile.js'
import { isUpstreamProfile, UPSTREAM_IDENTITY } from '../../test/upstreamProfile.js'
import { buildSyntheticDataset } from './dataset.js'
import { syntheticIssues, topicsBySlot } from './issues.js'

const NOW = new Date('2026-10-21T12:00:00Z')
const SLOTS = ['a', 'b', 'c', 'd']
const SPARE = 'spare'

describe('topicsBySlot', () => {
  it('keeps every slot that is a topic, and the spare as itself', () => {
    expect(Object.fromEntries(topicsBySlot(SLOTS, SPARE, ['a', 'b', 'c', 'd']))).toEqual({ a: ['a'], b: ['b'], c: ['c'], d: ['d'], spare: ['spare'] })
  })

  it('hands the other slots to the new topics in turn when there are fewer new topics than slots', () => {
    expect(Object.fromEntries(topicsBySlot(SLOTS, SPARE, ['x', 'y', 'z']))).toEqual({ a: ['x'], b: ['y'], c: ['z'], d: ['x'], spare: ['spare'] })
    expect(Object.fromEntries(topicsBySlot(SLOTS, SPARE, ['b', 'x']))).toEqual({ a: ['x'], b: ['b'], c: ['x'], d: ['x'], spare: ['spare'] })
  })

  it('shares a slot between new topics when there are more of them than slots', () => {
    expect(Object.fromEntries(topicsBySlot(['a', 'b'], SPARE, ['v', 'w', 'x', 'y', 'z']))).toEqual({
      a: ['v', 'x', 'z'],
      b: ['w', 'y'],
      spare: ['spare'],
    })
  })

  it('folds a slot that is no topic onto all topics when every topic already has its slot', () => {
    expect(Object.fromEntries(topicsBySlot(SLOTS, SPARE, ['a', 'c']))).toEqual({ a: ['a'], b: ['a'], c: ['c'], d: ['c'], spare: ['spare'] })
  })

  it('deals new topics over every slot, the open ones first, when they outnumber the open slots', () => {
    expect(Object.fromEntries(topicsBySlot(SLOTS, SPARE, ['a', 'b', 'c', 'd', 'x', 'y']))).toEqual({
      a: ['a', 'x'],
      b: ['b', 'y'],
      c: ['c'],
      d: ['d'],
      spare: ['spare'],
    })
    expect(Object.fromEntries(topicsBySlot(SLOTS, SPARE, ['a', 'b', 'c', 'x', 'y']))).toEqual({ a: ['a', 'y'], b: ['b'], c: ['c'], d: ['x'], spare: ['spare'] })
  })

  it('never hands the spare to another topic', () => {
    expect(topicsBySlot(SLOTS, SPARE, ['x']).get(SPARE)).toEqual([SPARE])
    expect(Object.fromEntries(topicsBySlot(SLOTS, SPARE, [SPARE]))).toEqual({ a: [SPARE], b: [SPARE], c: [SPARE], d: [SPARE], spare: [SPARE] })
  })
})

/** The homepage emotion buckets of each top-level issue's published stories, by slug. */
function publishedByTopic(topics: { slug: string; name: string }[]) {
  const data = buildSyntheticDataset(NOW, 'http://localhost:5173', topics, 'Civic Signal')
  const issues = [...data.issues, ...data.childIssues]
  const slugOf = new Map(issues.map(i => [i.id, i.slug]))
  const parentSlug = new Map(data.childIssues.map(i => [i.id, slugOf.get(i.parentId!)!]))
  const topLevel = (issueId: string) => parentSlug.get(issueId) ?? slugOf.get(issueId)
  const emotions = new Map<string, Set<string>>()
  for (const { row } of data.stories) {
    if (row.status !== 'published') continue
    const slug = topLevel(row.issueId!)!
    // The homepage's buckets: frustrating and scary stories are its negative ones
    const bucket = row.emotionTag === 'uplifting' || row.emotionTag === 'calm' ? row.emotionTag : 'negative'
    emotions.set(slug, (emotions.get(slug) ?? new Set()).add(bucket))
  }
  return { data, issueIds: new Set(issues.map(i => i.id)), emotions }
}

/** This site's topics (shared/site-profile.json here), which the data set was written for, whatever profile the tests run under. */
const THIS_SITE_TOPICS = [
  { slug: 'human-development', name: 'Human Development' },
  { slug: 'planet-climate', name: 'Planet & Climate' },
  { slug: 'existential-threats', name: 'Existential Threats' },
  { slug: 'science-technology', name: 'Science & Technology' },
]

describe('the synthetic data set under a site profile', () => {
  const fork = loadSiteProfile(new URL('../../../../shared/fixtures/fork-site-profile.json', import.meta.url))

  it.runIf(isUpstreamProfile())("knows this site's topics as the profile has them", () => {
    expect(siteProfile.topics.map(({ slug, name }) => ({ slug, name }))).toEqual(THIS_SITE_TOPICS)
  })

  it("files everything as before under this site's topics: every item returned as it is, all six sub-issues written", () => {
    const issues = syntheticIssues(THIS_SITE_TOPICS)
    expect(issues.children).toHaveLength(6)
    const items = [...issues.topLevel, ...issues.children].flatMap(issue => [{ issue: issue.slug }, { issue: issue.slug }, { issue: issue.slug }])
    const refiled = issues.refile(items)
    refiled.forEach((item, i) => expect(item).toBe(items[i]))
  })

  it("leaves out a sub-issue whose slug is one of the profile's topics, so no issue is written twice", () => {
    const child = syntheticIssues(THIS_SITE_TOPICS).children[0]!
    const topics = [
      { slug: child.parent, name: 'Parent' },
      { slug: child.slug, name: 'Own topic' },
    ]
    const issues = syntheticIssues(topics)
    const slugs = [...issues.topLevel, ...issues.children].map(issue => issue.slug)
    expect(new Set(slugs).size).toBe(slugs.length)
    expect(issues.topLevelOf(child.slug)).toBe(child.slug)
  })

  // The set is built here for the fork fixture's name; under that fork's own profile the two names are one
  it.runIf(siteProfile.name !== fork.name)("names the site's own name in the podcast, never another's", () => {
    const { data } = publishedByTopic(fork.topics)
    const text = JSON.stringify(data.podcasts)
    expect(text).toContain('a made-up week of Civic Signal')
    expect(data.podcasts.some(p => p.title === `Civic Signal, ${p.weekKey}`)).toBe(true)
    expect(text).not.toContain(UPSTREAM_IDENTITY.name)
  })

  it("files every feed and screened story under a written issue, and a fork's topics are its top-level issues", () => {
    for (const topics of [siteProfile.topics, fork.topics]) {
      const { data, issueIds } = publishedByTopic(topics)
      for (const feed of data.feeds) expect(issueIds.has(feed.issueId)).toBe(true)
      for (const { row } of data.stories) if (row.issueId) expect(issueIds.has(row.issueId)).toBe(true)
      for (const child of data.childIssues) expect(data.issues.some(i => i.id === child.parentId)).toBe(true)
      expect(data.issues.slice(0, topics.length).map(i => [i.slug, i.name])).toEqual(topics.map(t => [t.slug, t.name]))
    }
  })

  it("gives each of a fork's topics published stories in all three emotions, as this site's topics have", () => {
    for (const topics of [siteProfile.topics, fork.topics]) {
      const { emotions } = publishedByTopic(topics)
      for (const topic of topics) expect([...(emotions.get(topic.slug) ?? [])].sort(), topic.slug).toEqual(['calm', 'negative', 'uplifting'])
    }
  })

  it('gives every topic published stories, with fewer topics or more than the set has', () => {
    const profiles = [
      [{ slug: 'only', name: 'Only' }],
      [siteProfile.topics[0]!, { slug: 'extra', name: 'Extra' }],
      [...siteProfile.topics, { slug: 'x', name: 'X' }, { slug: 'y', name: 'Y' }, { slug: 'z', name: 'Z' }],
      ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(slug => ({ slug, name: slug.toUpperCase() })),
    ]
    for (const topics of profiles) {
      const { emotions } = publishedByTopic(topics)
      for (const topic of topics) expect(emotions.get(topic.slug)?.size ?? 0, `${topic.slug} of ${topics.length}`).toBeGreaterThan(0)
    }
  })
})
