import { describe, expect, it } from 'vitest'
import { WorkingPool, type OfferedFact } from './researchPassPool.js'
import { EMPTY_POOL, type Pool, type PoolFact, type PoolSource } from './researchPool.js'
import type { ContextFactData } from './storyContextChecks.js'

const page = (ref: string, url: string, over: Partial<PoolSource> = {}): PoolSource => ({
  id: `id-${ref}`,
  ref,
  origin: 'search',
  earlierStoryId: null,
  url,
  outlet: `Outlet ${ref}`,
  title: `Title ${ref}`,
  date: '2026-11-12',
  kind: 'news-report',
  country: '',
  relation: 'same-development',
  favicon: null,
  usedRawContent: false,
  voices: [],
  optOutChecked: true,
  firstPassId: 'pass-0',
  ...over,
})

const poolFact = (ref: string): PoolFact => ({
  id: `id-${ref}`,
  ref,
  sourceRef: ref.replace(/F\d+$/, ''),
  reusedFromId: null,
  supportingSentence: `Sentence of ${ref}.`,
  passage: null,
  supportFound: true,
  statement: `Statement of ${ref}.`,
  measures: '',
  slot: null,
  structured: null,
  extractedBy: { model: 'm', promptVersion: 'v' },
  verdict: 'supported',
  verdictProblem: null,
  checkedBy: null,
  status: 'unreviewed',
  firstPassId: 'pass-0',
  drop: null,
})

const contextFact = (ref: string, url: string, statement: string): ContextFactData => ({
  ref,
  origin: 'search',
  reusedFromId: null,
  slot: null,
  source: { id: ref.replace(/F\d+$/, ''), url, outlet: 'Outlet', title: 'Title', date: '2026-09-30', kind: 'news-report' },
  supportingSentence: `Sentence: ${statement}`,
  passage: null,
  supportFound: true,
  statement,
  value: null,
  valueHigh: null,
  unit: '',
  approx: 'exact',
  provisional: false,
  counted: '',
  place: '',
  asOf: null,
  credited: '',
  creditedKind: null,
  validity: 'fixed',
  verdict: 'unjudged',
  verdictProblem: null,
  model: 'm',
  promptVersion: 'v',
})

/** An earlier story's fact on `url`, as the input offers it. */
const offered = (storyId: string, id: string, url: string): OfferedFact => ({ storyId, fact: { ...contextFact('X1F1', url, `Earlier fact ${id}.`), id } })

const earlier = page('E1', '', { origin: 'earlier', earlierStoryId: 'earlier-a', outlet: 'Actually Relevant' })
const pool: Pool = {
  ...EMPTY_POOL,
  sources: [page('S0', 'https://original.example/a'), page('S1', 'https://dawn.example/a'), earlier],
  facts: [poolFact('S1F1')],
}

describe('WorkingPool', () => {
  it('offers a linked earlier story’s facts under refs it reserves after the pages, and the gap searches number their pages after them', () => {
    const working = new WorkingPool(pool, 'pass-1')
    const facts = working.offer([
      offered('earlier-b', 'b', 'https://b.example/x'),
      offered('earlier-a', 'a1', 'https://a.example/x'),
      offered('earlier-a', 'a2', 'https://a.example/x'),
    ])

    expect(facts.map(f => [f.ref, f.source.id, f.reusedFromId, f.verdict])).toEqual([
      ['S2F1', 'S2', 'a1', 'supported'],
      ['S2F2', 'S2', 'a2', 'supported'],
    ])
    expect(working.nextPageNumber()).toBe(3)
    // Offered again, each keeps its refs
    expect(working.offer([offered('earlier-a', 'a2', 'https://a.example/x')]).map(f => f.ref)).toEqual(['S2F2'])
  })

  it("offers a fact of a page the pool holds under that page's ref", () => {
    const working = new WorkingPool(pool, 'pass-1')
    const [fact] = working.offer([offered('earlier-a', 'a', 'https://dawn.example/a')])
    expect(fact).toMatchObject({ ref: 'S1F2', source: { id: 'S1' } })
  })

  const checkedBy = { model: 'judge', promptVersion: 'v1', passId: 'pass-1' }

  it("admits the cards' search facts under the refs the runner gave them, each with its verdict, a judged one as checked, and a cited offered fact under its refs", () => {
    const working = new WorkingPool(pool, 'pass-1')
    const [fact] = working.offer([offered('earlier-a', 'a', 'https://a.example/x')])
    const rejected = { ...contextFact('S3F2', 'https://c.example/y', 'Wrong.'), verdict: 'rejected' as const, verdictProblem: 'not in its source' }
    working.admitGapFacts(
      [{ ...contextFact('S3F1', 'https://c.example/y', 'Found.'), verdict: 'supported' }, rejected, contextFact('S4F1', 'https://d.example/z', 'Unjudged.')],
      true,
      checkedBy,
    )
    working.admitOffered(fact!)

    expect(working.sources.filter(s => s.id === null).map(s => [s.ref, s.url, s.optOutChecked])).toEqual([
      ['S3', 'https://c.example/y', true],
      ['S4', 'https://d.example/z', true],
      ['S2', 'https://a.example/x', true],
    ])
    expect(working.facts.filter(f => f.id === null).map(f => [f.ref, f.verdict, f.verdictProblem, f.checkedBy, f.reusedFromId])).toEqual([
      ['S3F1', 'supported', null, checkedBy, null],
      ['S3F2', 'rejected', 'not in its source', checkedBy, null],
      ['S4F1', 'unjudged', null, null, null],
      ['S2F1', 'supported', null, null, 'a'],
    ])
  })

  it('throws rather than admit a search fact under another ref than the one a card may cite', () => {
    const working = new WorkingPool(pool, 'pass-1')
    // The page is the pool's S1: the runner never reads a known page again
    expect(() => working.admitGapFacts([contextFact('S5F1', 'https://dawn.example/a', 'A gap fact.')], true, checkedBy)).toThrow(/held as S1/)
    const twice = contextFact('S6F1', 'https://e.example/q', 'Twice.')
    expect(() => working.admitGapFacts([twice, { ...twice, ref: 'S6F2' }], true, checkedBy)).toThrow(/held as S6F1/)
  })

  it('never offers a fact the pool holds, nor one of a story the pass does not link', () => {
    const held = { ...poolFact('S1F2'), statement: 'Earlier fact held.', supportingSentence: 'Sentence: Earlier fact held.', sourceRef: 'S1' }
    const working = new WorkingPool({ ...pool, facts: [...pool.facts, held] }, 'pass-1')
    const again: OfferedFact = { storyId: 'earlier-a', fact: { ...contextFact('X1F1', 'https://dawn.example/a', 'Earlier fact held.'), id: 'h' } }
    expect(working.offer([again, offered('earlier-z', 'z', 'https://z.example/x')])).toEqual([])
  })
})
