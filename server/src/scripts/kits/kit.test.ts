import { describe, expect, it } from 'vitest'
import { KitError, parseKit } from './kit.js'

const issue = (slug: string, extra: Record<string, unknown> = {}) => ({
  slug,
  name: `Name ${slug}`,
  description: `About ${slug}`,
  promptFactors: ['a) first', 'b) second'],
  promptRatings: '1-2: low',
  ...extra,
})

const manifest = (issues: unknown[]) => ({ format: 'actually-relevant/kit', version: 1, name: 'Test', description: 'A test kit', issues })

const feeds = (feedList: Record<string, unknown>[]) => ({
  format: 'actually-relevant/feed-changeset',
  version: 1,
  changes: feedList.map(feed => ({ action: 'create', feed, reason: 'A source for the test' })),
})

const problemsOf = (run: () => unknown): string[] => {
  try {
    run()
  } catch (err) {
    if (err instanceof KitError) return err.problems
    throw err
  }
  throw new Error('expected a KitError')
}

describe('parseKit', () => {
  it('lists parents before children, in file order, each child naming its parent', () => {
    const kit = parseKit(manifest([issue('a', { children: [issue('a-one'), issue('a-two')] }), issue('b', { children: [issue('b-one')] })]), null)

    expect(kit.issues.map(i => [i.slug, i.parentSlug])).toEqual([
      ['a', null],
      ['b', null],
      ['a-one', 'a'],
      ['a-two', 'a'],
      ['b-one', 'b'],
    ])
    expect(kit.feeds).toEqual([])
  })

  it('gives the row values the seed writes: lines joined, absent prose empty, lists as JSON', () => {
    const [a, b] = parseKit(
      manifest([
        issue('a', { evaluationCriteria: ['one', 'two'], makeADifference: [{ label: 'Jobs', url: 'https://example.org/jobs' }], minPreRating: 3 }),
        issue('b'),
      ]),
      null,
    ).issues

    expect(a).toMatchObject({
      promptFactors: 'a) first\nb) second',
      promptRatings: '1-2: low',
      evaluationCriteria: '["one","two"]',
      makeADifference: '[{"label":"Jobs","url":"https://example.org/jobs"}]',
      minPreRating: 3,
    })
    expect(b).toMatchObject({ promptAntifactors: '', intro: '', evaluationIntro: '', evaluationCriteria: '[]', makeADifference: '[]' })
    expect(b?.minPreRating).toBeUndefined()
    expect(b?.id).toBeUndefined()
  })

  it('reads the feeds, with the issue they name and the endpoint defaults', () => {
    const kit = parseKit(manifest([issue('a')]), feeds([{ title: 'Source', rssUrl: 'https://example.org/feed', issue: 'a', contentSource: 'rss' }]))

    expect(kit.feeds).toEqual([
      {
        title: 'Source',
        rssUrl: 'https://example.org/feed',
        issue: 'a',
        contentSource: 'rss',
        language: 'en',
        crawlIntervalHours: 24,
        reason: 'A source for the test',
      },
    ])
  })

  it('reports every cross-reference problem at once', () => {
    const id = '0b6c2d1e-1111-4a4a-8888-000000000001'
    const problems = problemsOf(() =>
      parseKit(
        manifest([issue('a', { id, children: [issue('a', { id })] }), issue('b')]),
        feeds([
          { title: 'One', rssUrl: 'https://example.org/feed', issue: 'missing' },
          { title: 'Two', rssUrl: 'https://example.org/feed', issue: 'b' },
        ]),
      ),
    )

    expect(problems).toEqual([
      'issue slug "a" is used more than once',
      `issue id "${id}" is used more than once`,
      'feed "One" names issue "missing", which the kit does not define',
      'feed "Two": RSS URL https://example.org/feed is already used by another feed of the kit',
    ])
  })

  it('names the file and the path of a schema error, such as a misspelled key', () => {
    const problems = problemsOf(() => parseKit(manifest([issue('a', { promptFactor: 'typo' })]), feeds([{ title: 'One', rssUrl: 'not a url', issue: 'a' }])))

    expect(problems).toHaveLength(2)
    expect(problems[0]).toMatch(/^kit\.json issues\.0: .*promptFactor/)
    expect(problems[1]).toMatch(/^feeds\.json changes\.0\.feed\.rssUrl: /)
  })

  it('refuses a grandchild: sub-issues have no children of their own', () => {
    const problems = problemsOf(() => parseKit(manifest([issue('a', { children: [issue('a-one', { children: [] })] })]), null))

    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatch(/^kit\.json issues\.0\.children\.0: .*children/)
  })
})
