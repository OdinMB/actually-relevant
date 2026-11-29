/**
 * The card types and the runner's knowing none of them (`contextCards.ts`, `contextCardTypes.ts`):
 * a type registered beside the two runs through question, search and draft with no change to the
 * runner. The runner's steps through a whole context run are storyContextPipeline.test.ts's.
 */
import { describe, expect, it } from 'vitest'
import { promptText } from '../lib/promptCache.js'
import { buildDraftPrompt, buildQuestionPrompt } from '../prompts/contextCards.js'
import { writtenBoxOf, type CardDraft } from '../schemas/contextCards.js'
import { contextFact } from '../test/contextFixtures.js'
import { runCards, type CardsInput } from './contextCards.js'
import { CARD_TYPES, cardType } from './contextCardTypes.js'
import { emptyContextRecord, type ContextStepCall } from './storyContextPipeline.js'

const story = {
  title: 'Port traffic hits a record',
  date: '2026-11-14',
  paragraphs: [{ id: 'P1', text: 'The port handled 4.1 million containers.' }],
  points: [],
  caveats: [],
}

const input = (): CardsInput => ({
  story,
  title: story.title,
  summary: 'A record year.',
  storyDay: story.date,
  layout: { paragraphs: [{ id: 'P1', text: story.paragraphs[0]!.text, sourceUrls: [] }], points: [], caveats: [] },
  held: [contextFact('S0F1', { statement: 'The port handled 4.1 million containers.', asOf: null })],
  known: { urls: [], domains: [], read: [] },
  firstSource: 1,
  voices: new Map(),
  madeQueries: [],
})

/** A type no production code knows: what came before the story. */
const HISTORY = cardType({
  name: 'history',
  slot: 'build_up',
  question: 'A history card says what led to the development.',
  draft: 'A history card: 1-2 sentences on what came before.',
  search: { recent: true },
  visuals: [],
  limits: { sentences: 2, tiles: 0 },
})

describe('the card types', () => {
  it('give each type its own slot and name, and its own block in both prompts', () => {
    expect(new Set(CARD_TYPES.map(t => t.slot)).size).toBe(CARD_TYPES.length)
    expect(new Set(CARD_TYPES.map(t => t.name)).size).toBe(CARD_TYPES.length)
    for (const type of CARD_TYPES) {
      expect(buildQuestionPrompt(type, { story, facts: [] })).toContain(`<CARD name="${type.name}">\n${type.question}\n</CARD>`)
      expect(buildDraftPrompt(type, { story, question: 'Q?', facts: [] })).toContain(`<CARD name="${type.name}">\n${type.draft}\n</CARD>`)
    }
  })

  it('carry in their draft schema only the visuals the type may show', () => {
    const [explainer, comparison] = CARD_TYPES
    expect(explainer!.schema.shape).not.toHaveProperty('visual')
    expect(comparison!.schema.safeParse({ answered: true, heading: 'h', teaser: 't', place: 'P1', sentences: [], visual: { kind: 'tiles' } }).success).toBe(
      false,
    )
    expect(
      comparison!.schema.safeParse({
        answered: true,
        heading: 'h',
        teaser: 't',
        place: 'P1',
        sentences: [],
        visual: { kind: 'bars', measure: 'm', unit: 'u', points: [] },
      }).success,
    ).toBe(true)
  })

  it('read a draft as a written box of its type’s slot, a visual it may not carry as none', () => {
    const draft: CardDraft = {
      answered: true,
      heading: 'h',
      teaser: 't',
      place: 'P1',
      sentences: [],
      visual: { kind: 'tiles', tiles: [{ label: '', factIds: ['S0F1'] }] },
    }
    expect(writtenBoxOf(draft, 'compared', ['bars', 'line'])).toMatchObject({ slot: 'compared', visual: { kind: 'none', tiles: [], points: [] } })
    expect(writtenBoxOf({ ...draft, visual: undefined }, 'key_term', [])).toMatchObject({ slot: 'key_term', visual: { kind: 'none' } })
  })
})

describe('runCards', () => {
  it('runs a type it is given through question, search, draft and checks with no change of its own', async () => {
    const steps: string[] = []
    const call: ContextStepCall = async (step, _schema, prompt) => {
      steps.push(step)
      const text = promptText(prompt)
      const parsed =
        step === 'question'
          ? { ask: true, question: 'What led to the record?', subject: 'port', query: 'port expansion history', factIds: ['S0F1'] }
          : step === 'draft'
            ? {
                answered: true,
                heading: 'How it got here',
                teaser: 'A new terminal',
                place: 'P1',
                sentences: [{ text: 'A second terminal opened.', factIds: ['S0F1'] }],
              }
            : {
                items: [...text.matchAll(/<ITEM number="(\d+)"/g)].map(m => ({
                  number: Number(m[1]),
                  supported: true,
                  problem: '',
                  key: false,
                  copiedSentence: '',
                  followsSource: '',
                })),
              }
      return { parsed: parsed as never, outcome: 'ok', model: `model-${step}` }
    }
    const requests: { query: string; recent: boolean }[] = []
    const record = emptyContextRecord(false)
    const out = await runCards(
      input(),
      {
        search: async r => (requests.push(r), { results: [], credits: 1, cached: false }),
        check: async facts => facts,
      },
      call,
      record,
      { credits: 0 },
      [HISTORY],
    )
    expect(steps).toEqual(['question', 'draft', 'box-check'])
    // The type's search hint reaches the search
    expect(requests).toEqual([{ query: 'port expansion history', recent: true, endDate: '2026-11-14' }])
    expect(out.boxes.map(b => [b.type, b.heading])).toEqual([['build_up', 'How it got here']])
    expect(record.questions).toEqual([
      {
        card: 'history',
        slot: 'build_up',
        asked: true,
        question: 'What led to the record?',
        subject: 'port',
        query: 'port expansion history',
        searched: true,
        found: 0,
        held: 1,
        drafted: true,
        answered: true,
      },
    ])
  })

  it('treats a question without its query as none asked', async () => {
    const call: ContextStepCall = async () => ({
      parsed: { ask: true, question: 'What led here?', subject: 's', query: ' ', factIds: ['S0F1'] } as never,
      outcome: 'ok',
      model: 'm',
    })
    const record = emptyContextRecord(false)
    const out = await runCards(
      input(),
      { search: async () => ({ results: [], credits: 0, cached: false }), check: async f => f },
      call,
      record,
      { credits: 0 },
      [HISTORY],
    )
    expect(out.boxes).toEqual([])
    expect(record.questions![0]).toMatchObject({ asked: false, question: '', held: 0, drafted: false })
  })
})
