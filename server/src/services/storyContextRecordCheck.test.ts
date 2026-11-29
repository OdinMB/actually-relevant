import { describe, expect, it } from 'vitest'
import { config } from '../config.js'
import type { RecordItem } from '../prompts/storyContext.js'
import type { CreditAnswer, PlaceAnswer, RecordCheck } from '../schemas/storyContext.js'
import { contextFact } from '../test/contextFixtures.js'
import type { ContextFactData } from './storyContextChecks.js'
import { judgeRecords } from './storyContextRecordCheck.js'

type Answers = { credited?: CreditAnswer | 'none'; place?: PlaceAnswer | 'none' }

/** A fake record check: the items of each call kept, every one answered as `answerOf` says (`null` leaves it out). */
function fakeAsk(answerOf: (item: RecordItem) => Answers | null = () => ({ credited: 'stated', place: 'stated' })) {
  const calls: RecordItem[][] = []
  const ask = async (items: RecordItem[]): Promise<RecordCheck> => {
    calls.push(items)
    return {
      facts: items.flatMap(i => {
        const a = answerOf(i)
        return a === null ? [] : [{ id: i.id, credited: a.credited ?? 'none', place: a.place ?? 'none' }]
      }),
    }
  }
  return { ask, calls }
}

/** A fact with neither a credit nor a place: nothing to check. */
const bare = (ref: string, over: Partial<ContextFactData> = {}) => contextFact(ref, { place: '', credited: '', ...over })

describe('judgeRecords', () => {
  it('makes no call when no fact carries a credit or a place, a filler counting as none, and returns the facts as they were', async () => {
    const facts = [bare('S1F1'), bare('S1F2', { credited: 'n/a', place: 'unknown' })]
    const { ask, calls } = fakeAsk()
    expect(await judgeRecords(facts, ask)).toEqual({ facts, blanked: [] })
    expect(calls).toEqual([])
  })

  it('asks about the facts with a credit or a place only, a batch a call, one call after another in fact order', async () => {
    const size = config.storyContext.checkBatchSize
    const facts = Array.from({ length: 2 * size + 3 }, (_, i) => (i % 7 === 0 ? [bare(`S2F${i}`), contextFact(`S1F${i}`)] : [contextFact(`S1F${i}`)])).flat()
    const order: string[] = []
    const asked: string[][] = []
    await judgeRecords(facts, async items => {
      asked.push(items.map(i => i.id))
      order.push(`start ${items[0]!.id}`)
      await new Promise(resolve => setTimeout(resolve, 1))
      order.push(`end ${items[0]!.id}`)
      return { facts: items.map(i => ({ id: i.id, credited: 'none' as const, place: 'stated' as const })) }
    })
    expect(asked.flat()).toEqual(facts.filter(f => f.place !== '').map(f => f.ref))
    expect(asked.map(a => a.length)).toEqual([size, size, 3])
    expect(order).toEqual(asked.flatMap(a => [`start ${a[0]}`, `end ${a[0]}`]))
  })

  it("shows each fact's credit and place as recorded, its statement and its source's words, the passage before the sentence", async () => {
    const { ask, calls } = fakeAsk()
    await judgeRecords(
      [
        contextFact('S1F1', { credited: ' the agency ', place: '', statement: ' The agency counts 12 fires. ' }),
        contextFact('S2F1', {
          origin: 'search',
          passage: 'Before. Floods hit Riau. After.',
          supportingSentence: 'Floods hit Riau.',
          place: 'Riau',
          statement: 'Floods hit Riau.',
        }),
      ],
      ask,
    )
    expect(calls).toEqual([
      [
        { id: 'S1F1', credited: 'the agency', place: '', statement: 'The agency counts 12 fires.', source: 'Sentence of S1F1.' },
        { id: 'S2F1', credited: '', place: 'Riau', statement: 'Floods hit Riau.', source: 'Before. Floods hit Riau. After.' },
      ],
    ])
  })

  it('keeps a field its source states, and blanks it for every other answer, the fact kept with everything else', async () => {
    const credits: Record<string, CreditAnswer> = { S1F1: 'stated', S1F2: 'actor', S1F3: 'own-voice', S1F4: 'not-stated' }
    const places: Record<string, PlaceAnswer> = { S1F1: 'other-place', S1F2: 'stated', S1F3: 'not-a-place', S1F4: 'not-stated' }
    const facts = Object.keys(credits).map(ref => contextFact(ref, { credited: `Body ${ref}`, creditedKind: 'official', place: `Place ${ref}` }))
    const out = await judgeRecords(facts, fakeAsk(i => ({ credited: credits[i.id]!, place: places[i.id]! })).ask)

    expect(out.facts.map(f => [f.ref, f.credited, f.creditedKind, f.place])).toEqual([
      ['S1F1', 'Body S1F1', 'official', ''],
      ['S1F2', '', null, 'Place S1F2'],
      ['S1F3', '', null, ''],
      ['S1F4', '', null, ''],
    ])
    expect(out.facts.map(f => f.value)).toEqual([100, 100, 100, 100])
    expect(out.blanked).toEqual([
      { ref: 'S1F1', field: 'place', value: 'Place S1F1', answer: 'other-place' },
      { ref: 'S1F2', field: 'credited', value: 'Body S1F2', answer: 'actor' },
      { ref: 'S1F3', field: 'credited', value: 'Body S1F3', answer: 'own-voice' },
      { ref: 'S1F3', field: 'place', value: 'Place S1F3', answer: 'not-a-place' },
      { ref: 'S1F4', field: 'credited', value: 'Body S1F4', answer: 'not-stated' },
      { ref: 'S1F4', field: 'place', value: 'Place S1F4', answer: 'not-stated' },
    ])
  })

  it('blanks a field the answer leaves out or answers none, as having no answer, and ignores answers for fields a fact does not have', async () => {
    const facts = [contextFact('S1F1', { credited: 'the agency' }), contextFact('S1F2', { place: '' }), contextFact('S1F3')]
    const out = await judgeRecords(
      facts,
      fakeAsk(i => (i.id === 'S1F1' ? { credited: 'none', place: 'stated' } : i.id === 'S1F2' ? { credited: 'not-stated', place: 'not-stated' } : null)).ask,
    )
    expect(out.facts.map(f => [f.ref, f.credited, f.place])).toEqual([
      ['S1F1', '', 'Indonesia'],
      ['S1F2', '', ''],
      ['S1F3', '', ''],
    ])
    expect(out.blanked).toEqual([
      { ref: 'S1F1', field: 'credited', value: 'the agency', answer: 'no-answer' },
      { ref: 'S1F3', field: 'place', value: 'Indonesia', answer: 'no-answer' },
    ])
  })

  it('takes the first answer for an id, and ignores one for an id it did not ask about', async () => {
    const facts = [contextFact('S1F1'), bare('S1F2')]
    const out = await judgeRecords(facts, async () => ({
      facts: [
        { id: 'S1F1', credited: 'none', place: 'stated' },
        { id: 'S1F1', credited: 'none', place: 'not-stated' },
        { id: 'S1F2', credited: 'not-stated', place: 'not-stated' },
      ],
    }))
    expect(out).toEqual({ facts, blanked: [] })
  })

  it('rejects when a call throws, whatever earlier calls answered', async () => {
    const size = config.storyContext.checkBatchSize
    const facts = Array.from({ length: size + 1 }, (_, i) => contextFact(`S1F${i}`))
    let n = 0
    const failing = async (items: RecordItem[]): Promise<RecordCheck> => {
      if (++n === 2) throw new Error('record-check: error')
      return { facts: items.map(i => ({ id: i.id, credited: 'none' as const, place: 'not-stated' as const })) }
    }
    await expect(judgeRecords(facts, failing)).rejects.toThrow('record-check: error')
  })
})
