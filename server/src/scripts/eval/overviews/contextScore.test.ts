import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { contextFact, contextResult, gapKey, sentenceBox } from '../../../test/contextFixtures.js'
import {
  BACKGROUND_SLOTS,
  halfOf,
  inHalf,
  responseSearches,
  resultDates,
  scoreContext,
  scoreFields,
  storyScore,
  wastedSearches,
  type Coverage,
  type FieldLabel,
  type NeedVerdict,
  type StoryRun,
} from './contextScore.js'

/** A judged need: by the article, by the cards, and the two read together (by default the better of the two). */
const need = (
  id: string,
  article: Coverage,
  cards: Coverage,
  together: Coverage = article === 'met' || cards === 'met' ? 'met' : article === 'partial' || cards === 'partial' ? 'partial' : 'unmet',
): NeedVerdict => ({
  id,
  article,
  cards,
  together,
  factIds: [],
  mainPoint: 'm',
  why: `why ${id}`,
})

const search = (slot: 'compared' | 'response' | 'key_term', kept: string[]) => ({
  slot,
  wanted: 'w',
  query: `q ${slot}`,
  recent: false,
  cached: false,
  credits: 1,
  results: kept.length,
  kept,
})

describe('halfOf', () => {
  it("splits by the parity of the first byte of the slug's sha256", () => {
    for (const slug of ['a', 'b', 'indonesia-s-fires-burn-nearly-3-million-hectares', 'x-y-z']) {
      const even = createHash('sha256').update(slug).digest()[0]! % 2 === 0
      expect(halfOf(slug)).toBe(even ? 'tune' : 'judge')
    }
  })

  it('keeps a story in its half, and every story in all', () => {
    expect(inHalf('a', halfOf('a'))).toBe(true)
    expect(inHalf('a', halfOf('a') === 'tune' ? 'judge' : 'tune')).toBe(false)
    expect(inHalf('a', 'all')).toBe(true)
  })
})

describe('wastedSearches and responseSearches', () => {
  const at = (ref: string, url: string, extra: Parameters<typeof contextFact>[1] = {}) =>
    contextFact(ref, { origin: 'search', source: { ...contextFact(ref).source, url }, ...extra })

  it('counts a search none of whose sources gave a supported fact a kept box cites, never a response search, which the step always makes', () => {
    const result = contextResult(
      {
        facts: [at('S3F1', 'https://a.org/1'), at('S4F1', 'https://b.org/1', { verdict: 'rejected' }), at('S5F1', 'https://c.org/1')],
        boxes: [sentenceBox('compared', ['S3F1']), sentenceBox('response', ['S4F1'])],
      },
      { searches: [search('compared', ['https://a.org/1']), search('response', ['https://b.org/1']), search('key_term', ['https://c.org/1'])] },
    )
    expect(wastedSearches(result).map(s => s.slot)).toEqual(['key_term'])
  })

  it('counts the response searches apart, and those that found a fact a kept box cites', () => {
    const result = contextResult(
      { facts: [at('S3F1', 'https://a.org/1'), at('S4F1', 'https://b.org/1')], boxes: [sentenceBox('response', ['S3F1'])] },
      { searches: [search('response', ['https://a.org/1']), search('response', ['https://b.org/1']), search('compared', [])] },
    )
    expect(responseSearches(result)).toEqual({ total: 2, hit: 1 })
  })
})

describe('storyScore', () => {
  const key = gapKey()
  const result = contextResult(
    {
      facts: [contextFact('S0F1'), contextFact('S3F1', { origin: 'search' })],
      boxes: [sentenceBox('compared', ['S0F1']), sentenceBox('response', ['S3F1'])],
      credits: 3,
      modelUsd: 0.02,
    },
    { searches: [search('response', []), search('key_term', [])] },
  )

  it('scores recall over the must needs the story does not state, searches, the response and the cost', () => {
    const run: StoryRun = {
      slug: 'story-a',
      run: 1,
      key,
      result,
      needs: [need('record', 'unmet', 'met'), need('response', 'unmet', 'partial'), need('term', 'met', 'met')],
      items: [
        { label: 'Box 1 sentence 1', text: 'A sentence.', supported: true, problem: '' },
        { label: 'Box 2 sentence 1', text: 'A sentence.', supported: false, problem: 'not stated' },
      ],
      notes: [
        { mode: 'model', box: 0, place: 'P1', adds: true, why: '' },
        { mode: 'random', box: 0, place: 'W1', adds: false, why: '' },
      ],
    }
    const s = storyScore(run)
    // The bar counts background needs only (`record`, a comparison); the response need is reported apart
    expect(s.needs).toEqual({
      must: 1,
      together: { met: 1, partial: 0 },
      article: { met: 0, partial: 0 },
      cards: { met: 1, partial: 0 },
      unmet: [],
    })
    expect(s.excluded).toEqual({
      must: 1,
      together: { met: 0, partial: 1 },
      article: { met: 0, partial: 0 },
      cards: { met: 0, partial: 1 },
      unmet: ['response'],
    })
    expect(s.searches).toEqual({ total: 2, wasted: 1, notNeeded: 0, response: { total: 1, hit: 0 } })
    expect(s.response).toEqual({ findable: true, card: true })
    expect(s.boxes).toEqual({ judged: 2, unsupported: 1, unjudged: 0 })
    expect(s.placement.model).toEqual({ notes: 1, adds: 1, unjudged: 0 })
    expect(s.placement.random).toEqual({ notes: 1, adds: 0, unjudged: 0 })
    // Model at the flex factor plus credits at the eval's Tavily price
    expect(s.costUsd).toBeCloseTo(0.02 * 0.5 + 3 * 0.008)
  })

  it('counts a search for a slot the key does not need, and a response the key has no source for', () => {
    const k = gapKey({
      needs: gapKey().needs.map(n => (n.slot === 'response' ? { ...n, example: null } : n)),
      notNeeded: [{ slot: 'key_term', why: 'w' }],
    })
    const s = storyScore({
      slug: 'story-a',
      run: 1,
      key: k,
      result: contextResult({}, { responseNotFound: true, searches: [search('key_term', [])] }),
      needs: null,
      items: null,
      notes: null,
    })
    expect(s.searches.notNeeded).toBe(1)
    expect(s.response).toEqual({ findable: false, card: false })
    const none = { together: { met: 0, partial: 0 }, article: { met: 0, partial: 0 }, cards: { met: 0, partial: 0 } }
    expect(s.needs).toEqual({ must: 1, ...none, unmet: ['record'] })
    expect(s.excluded).toEqual({ must: 1, ...none, unmet: ['response'] })
    expect(s.boxes).toEqual({ judged: 0, unsupported: 0, unjudged: 0 })
  })

  it('counts a must need met when the article and the cards together cover its main point, and each apart, a need both meet in each', () => {
    const k = gapKey({
      needs: [...gapKey().needs, { id: 'term2', slot: 'key_term', need: 'n', kind: 'term', importance: 'must', inStory: null, accepts: 'a', example: null }],
    })
    const score = (n: StoryRun['needs']) => storyScore({ slug: 'story-a', run: 1, key: k, result, needs: n, items: null, notes: null }).needs
    expect(score([need('record', 'met', 'unmet'), need('term2', 'met', 'met')])).toEqual({
      must: 2,
      together: { met: 2, partial: 0 },
      article: { met: 2, partial: 0 },
      cards: { met: 1, partial: 0 },
      unmet: [],
    })
    // Two parts, each covered by one side, cover the main point together
    expect(score([need('record', 'partial', 'partial', 'met'), need('term2', 'unmet', 'unmet')])).toEqual({
      must: 2,
      together: { met: 1, partial: 0 },
      article: { met: 0, partial: 1 },
      cards: { met: 0, partial: 1 },
      unmet: ['term2'],
    })
  })

  it('counts only background needs (comparisons and key terms) in the bar, the others apart (the owner, 2026-11-30)', () => {
    expect(BACKGROUND_SLOTS).toEqual(['compared', 'key_term'])
    const slots = ['compared', 'key_term', 'why_now', 'who_affected', 'build_up', 'response', 'next'] as const
    const k = gapKey({
      needs: slots.map(slot => ({ id: slot, slot, need: 'n', kind: 'fact' as const, importance: 'must' as const, inStory: null, accepts: 'a', example: null })),
      notNeeded: [],
    })
    const s = storyScore({ slug: 'story-a', run: 1, key: k, result, needs: slots.map(id => need(id, 'met', 'unmet')), items: null, notes: null })
    expect(s.needs.must).toBe(2)
    expect(s.needs.together.met).toBe(2)
    expect(s.excluded.must).toBe(5)
    expect(s.excluded.together.met).toBe(5)
  })

  it('does not count a response need the story itself states as findable', () => {
    const k = gapKey({ needs: gapKey().needs.map(n => (n.slot === 'response' ? { ...n, inStory: 'the program started' } : n)) })
    expect(storyScore({ slug: 'story-a', run: 1, key: k, result, needs: null, items: null, notes: null }).response.findable).toBe(false)
  })
})

describe('scoreContext', () => {
  const run = (n: number, met: boolean, wasted: number, costUsd: number): StoryRun => ({
    slug: 'story-a',
    run: n,
    key: gapKey(),
    result: contextResult(
      { modelUsd: costUsd / 0.5, boxes: met ? [sentenceBox('response', ['S0F1'])] : [] },
      { searches: Array.from({ length: wasted }, () => search('compared', [])) },
    ),
    needs: [need('record', met ? 'met' : 'unmet', 'unmet'), need('response', 'unmet', met ? 'met' : 'partial')],
    items: [{ label: 'Box 1 sentence 1', text: 't', supported: true, problem: '' }],
    notes: [{ mode: 'model', box: 0, place: 'P1', adds: met, why: '' }],
  })

  it('means each measure over the runs, with its spread, and holds it against its bar', () => {
    const score = scoreContext(
      [run(1, true, 0, 0.02), run(2, false, 2, 0.04), run(1, true, 1, 0.02)].map((r, i) => ({ ...r, slug: i === 2 ? 'story-b' : r.slug })),
    )
    expect(score.runs.map(r => r.run)).toEqual([1, 2])
    expect(score.runs[0]!.stories).toBe(2)
    const bar = (name: string) => score.bars.find(b => b.name === name)!
    // The bar's background needs (`record`): run 1, 2 of 2 met; run 2, 0 of 1: a mean of 50%
    expect(bar('needs').value).toBeCloseTo(0.5)
    expect(bar('needs').met).toBe(false)
    expect(bar('needs').spread?.n).toBe(2)
    // Apart: run 1, 2 of 2 by the article and none by the cards; run 2, none met
    expect(score.runs[0]!.needs).toEqual({
      must: 2,
      together: { met: 2, partial: 0 },
      article: { met: 2, partial: 0 },
      cards: { met: 0, partial: 0 },
      recall: 1,
    })
    expect(score.runs[1]!.needs).toEqual({
      must: 1,
      together: { met: 0, partial: 0 },
      article: { met: 0, partial: 0 },
      cards: { met: 0, partial: 0 },
      recall: 0,
    })
    // The excluded needs (`response`) are reported per run, not dropped
    expect(score.runs[0]!.excluded).toEqual({
      must: 2,
      together: { met: 2, partial: 0 },
      article: { met: 0, partial: 0 },
      cards: { met: 2, partial: 0 },
      recall: 1,
    })
    expect(score.runs[1]!.excluded).toMatchObject({ must: 1, together: { met: 0, partial: 1 }, recall: 0 })
    // Over the runs: counts summed, so a reader sees met, partial and unmet of every need judged
    expect(score.needsBy).toEqual({
      must: 3,
      together: { met: 2, partial: 0, unmet: 1 },
      article: { met: 2, partial: 0, unmet: 1 },
      cards: { met: 0, partial: 0, unmet: 3 },
      excluded: {
        must: 3,
        together: { met: 2, partial: 1, unmet: 0 },
        article: { met: 0, partial: 0, unmet: 3 },
        cards: { met: 2, partial: 1, unmet: 0 },
        bySlot: [{ slot: 'response', must: 3, met: 2, partial: 1 }],
      },
    })
    // Run 1: 1 wasted over 2 stories; run 2: 2 over 1
    expect(bar('wasted').value).toBeCloseTo((0.5 + 2) / 2)
    expect(bar('wasted').met).toBe(false)
    expect(bar('response').value).toBeCloseTo(0.5)
    expect(bar('boxes').value).toBe(0)
    expect(bar('boxes').met).toBe(true)
    expect(bar('placement').value).toBeCloseTo(0.5)
    expect(bar('cost').value).toBeCloseTo((0.02 + 0.04) / 2)
    expect(bar('cost').met).toBe(true)
  })

  it("adds up each run's response searches and their hit rate, outside the wasted bar", () => {
    const r = run(1, true, 1, 0.02)
    r.result.record.searches.push(search('response', []), search('response', []))
    const [only] = scoreContext([r]).runs
    expect(only!.searches).toMatchObject({ total: 3, wasted: 1, perStory: 1, response: { total: 2, hit: 0, share: 0 } })
    expect(scoreContext([run(1, true, 0, 0.02)]).runs[0]!.searches.response).toEqual({ total: 0, hit: 0, share: null })
  })

  it('gives no verdict on a measure with nothing to measure', () => {
    const score = scoreContext([])
    expect(score.bars.every(b => b.met === null)).toBe(true)
  })

  it('lists what a reader should look at', () => {
    const r = run(1, false, 1, 0.02)
    r.items = [{ label: 'Box 1 sentence 1', text: 'Wrong.', supported: false, problem: 'not stated' }]
    const score = scoreContext([r])
    expect(score.listed.unsupported).toEqual([{ slug: 'story-a', run: 1, label: 'Box 1 sentence 1', text: 'Wrong.', problem: 'not stated' }])
    // Each with how close it came and the judge's reason
    expect(score.listed.unmet).toEqual([{ slug: 'story-a', run: 1, need: 'record', slot: 'compared', coverage: 'unmet', mainPoint: 'm', why: 'why record' }])
    // The excluded needs not met are listed apart
    expect(score.listed.unmetExcluded).toEqual([
      { slug: 'story-a', run: 1, need: 'response', slot: 'response', coverage: 'partial', mainPoint: 'm', why: 'why response' },
    ])
    expect(score.listed.wasted).toEqual([{ slug: 'story-a', run: 1, slot: 'compared', query: 'q compared' }])
  })
})

describe('resultDates', () => {
  it('counts the results without a date and those dated after the story, by its own end date', () => {
    expect(
      resultDates([
        { slug: 'a', run: 1, endDate: '2026-11-14', dates: ['2026-11-14T09:00:00Z', 'Fri, 20 Nov 2026 10:00:00 GMT', null, 'not a date'] },
        { slug: 'b', run: 1, endDate: '2026-11-21', dates: ['2026-11-20'] },
      ]),
    ).toEqual({ searches: 2, results: 5, undated: 2, afterStory: 1 })
    expect(resultDates([])).toEqual({ searches: 0, results: 0, undated: 0, afterStory: 0 })
  })
})

describe('scoreFields', () => {
  const label = (key: string, run: number, extra: Partial<FieldLabel> = {}): FieldLabel => ({
    key,
    run,
    verdict: 'supported',
    right: { value: true, unit: true, counted: true, place: true, asOf: true, credited: true },
    invented: false,
    problem: '',
    ...extra,
  })

  it('shares the facts with every field right, per field the wrong ones, and invented numbers the check passed', () => {
    const s = scoreFields([
      label('a', 1),
      label('b', 1, { right: { value: true, unit: false, counted: true, place: true, asOf: false, credited: true } }),
      label('c', 2, { invented: true, right: { value: false, unit: true, counted: true, place: true, asOf: true, credited: true } }),
      label('d', 2, { invented: true, verdict: 'rejected' }),
    ])
    expect(s.labeled).toBe(4)
    expect(s.share).toBeCloseTo(0.5)
    expect(s.wrong).toMatchObject({ unit: 1, asOf: 1, value: 1 })
    expect(s.inventedPassed).toBe(1)
    expect(s.perRun).toEqual([0.5, 0.5])
    expect(s.met).toBe(false)
  })

  it('gives no verdict without labels', () => {
    expect(scoreFields([]).met).toBeNull()
  })
})
