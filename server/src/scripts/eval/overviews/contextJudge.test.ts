import { describe, it, expect } from 'vitest'
import type { Prompt } from '../../../lib/promptCache.js'
import { contextFact, contextInput, contextResult, gapKey, sentenceBox } from '../../../test/contextFixtures.js'
import { fakeEvalContext } from '../../../test/fakeEvalContext.js'
import { figureFacts, judgeContext, keptItems, notesToJudge, plannedJudgeCalls, type JudgedRun } from './contextJudge.js'

const run = (extra: Partial<JudgedRun> = {}): JudgedRun => ({
  slug: 'story-a',
  run: 1,
  key: gapKey(),
  input: { ...contextInput(), article: 'version' },
  result: contextResult({
    facts: [
      contextFact('S0F1', { source: { ...contextFact('S0F1').source, url: 'https://example.com/S0' } }),
      contextFact('S3F1', { origin: 'search', value: null }),
    ],
    boxes: [sentenceBox('compared', ['S0F1'], { place: 'P1' })],
  }),
  ...extra,
})

/**
 * Answers every judge: the first need met by the cards, the second by the article (whose fact ids an
 * answer with the cards unmet would not keep), every box item unsupported, every note adding, every
 * field right. `needs` replaces the needs judge's verdicts, given the needs' ids.
 */
const answersWith =
  (needs?: (ids: string[]) => unknown[]) =>
  (schemaName: string, prompt: string): unknown => {
    const numbers = (tag: string) => [...prompt.matchAll(new RegExp(`<${tag} number="(\\d+)"`, 'g'))].map(m => Number(m[1]))
    if (schemaName.startsWith('overview-context-needs')) {
      const ids = [...prompt.matchAll(/<NEED id="([^"]+)"/g)].map(m => m[1]!)
      return {
        needs: needs?.(ids) ?? [
          { id: ids[0], mainPoint: 'the record', article: 'unmet', cards: 'met', together: 'met', factIds: ['S0F1'], why: 'Box 1 says it' },
          { id: ids[1], mainPoint: 'the term', article: 'met', cards: 'unmet', together: 'met', factIds: ['S0F1'], why: 'P1 says it' },
        ],
      }
    }
    return otherAnswers(schemaName, numbers)
  }

function otherAnswers(schemaName: string, numbers: (tag: string) => number[]): unknown {
  if (schemaName.startsWith('overview-box-support'))
    return { items: numbers('ITEM').map(number => ({ number, supported: false, problem: 'not stated', key: false, copiedSentence: '', followsSource: '' })) }
  if (schemaName.startsWith('overview-context-placement')) return { notes: numbers('NOTE').map(number => ({ number, adds: true, why: 'adds a comparison' })) }
  if (schemaName.startsWith('overview-context-fields'))
    return {
      facts: numbers('FACT').map(number => ({
        number,
        value: true,
        unit: true,
        counted: true,
        place: true,
        asOf: true,
        credited: false,
        invented: false,
        problem: 'credit',
      })),
    }
  return null
}

const answers = answersWith()

describe('keptItems', () => {
  it("is production's box check items of the kept cards", () => {
    expect(keptItems(run()).map(i => [i.checked.item.label, i.checked.item.text, i.checked.item.factIds])).toEqual([
      ['Box 1 sentence 1', 'A sentence.', ['S0F1']],
    ])
  })
})

describe('notesToJudge', () => {
  it('takes the notes beside the text in model and random mode, each spot once, never the section', () => {
    const r = run()
    r.input.layout.points[0]!.sourceUrls = []
    const notes = notesToJudge(r)
    expect(notes.map(n => [n.modes, n.box, n.place])).toEqual([[['model', 'random'], 0, 'P1']])
  })

  it("places a chart in random mode by its apart group's sources too, as the page does", () => {
    const r = run()
    r.result.facts.push(contextFact('S4F1'), contextFact('S4F2', { value: 120 }), contextFact('S0F2', { unit: 'hectares' }))
    r.result.boxes = [
      sentenceBox('compared', [], {
        sentences: [],
        visual: {
          kind: 'bars',
          measure: 'people evacuated',
          unit: 'people',
          points: [
            { label: '2025', factId: 'S4F1' },
            { label: '2026', factId: 'S4F2' },
          ],
          apart: { measure: 'area burned', unit: 'hectares', points: [{ label: 'Now', factId: 'S0F2' }] },
        },
      }),
    ]
    r.input.layout.points[0]!.sourceUrls = []
    expect(notesToJudge(r).map(n => [n.modes, n.place])).toEqual([[['random'], 'P1']])
  })

  it('judges a box placed apart by the two modes once per place', () => {
    const r = run()
    r.result.boxes[0]!.place = 'W1'
    r.input.layout.points[0]!.sourceUrls = []
    expect(notesToJudge(r).map(n => [n.modes, n.place])).toEqual([
      [['model'], 'W1'],
      [['random'], 'P1'],
    ])
  })
})

describe('figureFacts', () => {
  it("takes each run's own figure facts, spread over the runs, at most the cap", () => {
    const a = run()
    const b = run({ slug: 'story-b', result: contextResult({ facts: [contextFact('S0F1'), contextFact('S0F2'), contextFact('S9F1', { reusedFromId: 'x' })] }) })
    expect(figureFacts([a, b], 10).map(f => f.key)).toEqual(['story-a#1:S0F1', 'story-b#1:S0F1', 'story-b#1:S0F2'])
    expect(figureFacts([a, b], 2).map(f => f.key)).toEqual(['story-a#1:S0F1', 'story-b#1:S0F1'])
  })
})

describe('judgeContext', () => {
  it('asks each judge on the strong arm and reads its verdicts into the story runs and field labels', async () => {
    const ctx = fakeEvalContext(answers)
    const r = run()
    r.input.layout.points[0]!.sourceUrls = []
    const { stories, fields } = await judgeContext(ctx, [r])
    expect(ctx.calls.every(c => c.arm.model === 'gpt-6.1-sol' && c.arm.effort === 'high')).toBe(true)
    const [s] = stories
    // The open needs only: the one the story states is not asked
    const needsPrompt = ctx.calls.find(c => c.schemaName.startsWith('overview-context-needs'))!.prompt
    expect(needsPrompt).not.toContain('id="stated"')
    // A need is met on its main point, partial on another part of it
    expect(needsPrompt).toMatch(/main point[\s\S]*partial/)
    // The article and the cards apart and together; a card's fact ids only where the cards cover some of the need
    expect(s!.needs).toEqual([
      { id: 'record', article: 'unmet', cards: 'met', together: 'met', factIds: ['S0F1'], mainPoint: 'the record', why: 'Box 1 says it' },
      { id: 'term', article: 'met', cards: 'unmet', together: 'met', factIds: [], mainPoint: 'the term', why: 'P1 says it' },
      { id: 'response', article: 'unmet', cards: 'unmet', together: 'unmet', factIds: [], mainPoint: '', why: 'no verdict' },
    ])
    expect(s!.items).toEqual([{ label: 'Box 1 sentence 1', text: 'A sentence.', supported: false, problem: 'not stated' }])
    expect(s!.notes).toEqual([
      { mode: 'model', box: 0, place: 'P1', adds: true, why: 'adds a comparison' },
      { mode: 'random', box: 0, place: 'P1', adds: true, why: 'adds a comparison' },
    ])
    expect(fields).toEqual([
      {
        key: 'story-a#1:S0F1',
        run: 1,
        verdict: 'supported',
        right: { value: true, unit: true, counted: true, place: true, asOf: true, credited: false },
        invented: false,
        problem: 'credit',
      },
    ])
  })

  it("asks the needs judge of a run with no cards beside the pass's own article, which can meet a need alone", async () => {
    const ctx = fakeEvalContext(answers)
    const { stories } = await judgeContext(ctx, [run({ result: contextResult() })])
    expect(ctx.calls.map(c => c.schemaName.split('#')[0])).toEqual(['overview-context-needs'])
    // With no card, a judge's "the cards meet it" is not taken, and together is the article alone
    expect(stories[0]!.needs?.map(n => [n.id, n.article, n.cards, n.together, n.factIds])).toEqual([
      ['record', 'unmet', 'unmet', 'unmet', []],
      ['term', 'met', 'unmet', 'met', []],
      ['response', 'unmet', 'unmet', 'unmet', []],
    ])
    expect(stories[0]!.items).toEqual([])
    expect(stories[0]!.notes).toEqual([])
  })

  it('asks nothing of a run with no cards beside the published story the key was read against: its open needs are unmet', async () => {
    const ctx = fakeEvalContext(answers)
    const { stories } = await judgeContext(ctx, [run({ input: { ...contextInput(), article: 'published' }, result: contextResult() })])
    expect(ctx.calls).toEqual([])
    expect(stories[0]!.needs?.every(n => n.article === 'unmet' && n.cards === 'unmet' && n.together === 'unmet')).toBe(true)
    expect(stories[0]!.items).toEqual([])
  })

  it('takes no "the article meets it" for the published story, which the key was read not to state these needs', async () => {
    const ctx = fakeEvalContext(answers)
    const r = run({ input: { ...contextInput(), article: 'published' } })
    const { stories } = await judgeContext(ctx, [r])
    const needsPrompt = ctx.calls.find(c => c.schemaName.startsWith('overview-context-needs'))!.prompt
    expect(needsPrompt).toContain('The article the cards sit beside. Our published story')
    // Together is the cards alone there
    expect(stories[0]!.needs?.map(n => [n.id, n.article, n.cards, n.together])).toEqual([
      ['record', 'unmet', 'met', 'met'],
      ['term', 'unmet', 'unmet', 'unmet'],
      ['response', 'unmet', 'unmet', 'unmet'],
    ])
  })

  it('takes together as the judge reads the two as one, never below the better of the two', async () => {
    const verdict = (id: string, article: string, cards: string, together: string) => ({ id, mainPoint: 'm', article, cards, together, factIds: [], why: 'w' })
    const ctx = fakeEvalContext(
      answersWith(ids => [
        verdict(ids[0]!, 'partial', 'partial', 'met'),
        verdict(ids[1]!, 'unmet', 'partial', 'unmet'),
        verdict(ids[2]!, 'met', 'partial', 'partial'),
      ]),
    )
    const { stories } = await judgeContext(ctx, [run()])
    expect(stories[0]!.needs?.map(n => [n.id, n.together])).toEqual([
      ['record', 'met'],
      ['term', 'partial'],
      ['response', 'met'],
    ])
  })

  it('leaves the verdicts of a failed call empty', async () => {
    const ctx = fakeEvalContext(() => null)
    const { stories, fields } = await judgeContext(ctx, [run()])
    expect(stories[0]!.items?.map(i => i.supported)).toEqual([null])
    expect(stories[0]!.notes?.map(n => n.adds)).toEqual([null, null])
    expect(fields).toEqual([])
  })

  it('plans exactly the calls it makes', async () => {
    const published = { ...contextInput(), article: 'published' as const }
    const runs = [run(), run({ slug: 'story-b' }), run({ run: 2, result: contextResult() }), run({ run: 3, input: published, result: contextResult() })]
    const ctx = fakeEvalContext(answers)
    await judgeContext(ctx, runs)
    // As sent: the box check's judge keeps the fact check's split
    const key = (c: { schemaName: string; prompt: Prompt }) => `${c.schemaName}\n${JSON.stringify(c.prompt)}`
    expect(plannedJudgeCalls(runs).map(key).sort()).toEqual(ctx.calls.map(c => key({ schemaName: c.schemaName, prompt: c.sent })).sort())
  })
})
