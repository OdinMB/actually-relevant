import { describe, expect, it } from 'vitest'
import { ZERO_USAGE } from '../lib/llmUsage.js'
import { promptText } from '../lib/promptCache.js'
import type { BackgroundDraft } from '../schemas/background.js'
import type { FactCheck } from '../schemas/research.js'
import { articleText, keptBackground, writeBackground, type BackgroundCall, type BackgroundFacts, type BackgroundStep } from './researchPassBackground.js'
import type { ResearchSource } from './researchPipeline.js'

const source = (id: string, facts: { id: string; statement: string; supportingSentence: string }[]): ResearchSource => ({
  id,
  origin: 'search',
  url: `https://example.com/${id}`,
  title: `Title of ${id}`,
  outlet: `Outlet ${id}`,
  date: '2026-11-20',
  favicon: null,
  usedRawContent: false,
  kind: 'news-report',
  country: 'unknown',
  relation: 'background',
  facts: facts.map(f => ({ ...f, measures: '', found: true })),
  voices: [],
})

const S1 = source('S1', [
  {
    id: 'S1F1',
    statement: 'Starfish Prime was a 1.4-megaton test in 1962.',
    supportingSentence: 'The 1962 Starfish Prime test over the Pacific yielded 1.4 megatons at an altitude of about 400 km above the ocean.',
  },
  { id: 'S1F2', statement: 'It damaged several satellites.', supportingSentence: 'Several satellites failed in the months after the blast.' },
])

const facts: BackgroundFacts = { sources: [S1], earlier: [], wording: [S1] }

const article = {
  story: [{ text: 'A model says a blast could disable nearly all low-orbit satellites.', factIds: ['S0F1'] }],
  whyThisMatters: [{ text: 'Satellites carry communications.', factIds: [] }],
}

const items = (prompt: string) => [...prompt.matchAll(/<ITEM number="(\d+)" label="([^"]+)">/g)].map(m => ({ number: Number(m[1]), label: m[2]! }))

/** Every sentence supported, but those whose label names one of `reject`. */
const checking =
  (reject: string[] = []) =>
  (prompt: string): FactCheck => ({
    items: items(prompt).map(i => ({
      number: i.number,
      supported: !reject.includes(i.label),
      problem: reject.includes(i.label) ? 'The facts do not say so.' : '',
      key: false,
      copiedSentence: '',
      followsSource: '',
    })),
  })

function fakeCall(answers: Partial<Record<BackgroundStep, ((prompt: string) => unknown) | 'skip' | 'error'>>) {
  const steps: BackgroundStep[] = []
  const call: BackgroundCall = async (step, _schema, prompt) => {
    steps.push(step)
    const answer = answers[step]
    const outcome = answer === 'skip' ? 'skipped' : answer === 'error' || answer === undefined ? 'error' : 'ok'
    const parsed = typeof answer === 'function' ? answer(promptText(prompt)) : null
    return { parsed: outcome === 'ok' ? (parsed as never) : null, outcome, usage: ZERO_USAGE, costUsd: outcome === 'ok' ? 0.001 : 0, model: `model-${step}` }
  }
  return { call, steps }
}

const draft = (over: Partial<BackgroundDraft> = {}): BackgroundDraft => ({
  items: [
    {
      subject: 'Starfish Prime',
      kind: 'precedent',
      sentences: [
        { text: 'A 1962 American test called Starfish Prime released 1.4 megatons high above the Pacific.', factIds: ['S1F1'] },
        { text: 'Satellites failed within months of it.', factIds: ['S1F2'] },
      ],
    },
  ],
  ...over,
})

describe('writeBackground', () => {
  it('keeps the sentences every check passes, citing their facts, and records the calls', async () => {
    const fake = fakeCall({ background: () => draft(), 'background-check': checking() })
    const { items: kept, record } = await writeBackground(article, facts, fake.call)

    expect(kept).toEqual([{ subject: 'Starfish Prime', kind: 'precedent', sentences: draft().items[0]!.sentences }])
    expect(record).toMatchObject({ outcome: 'written', error: null })
    expect(record.calls.map(c => c.step)).toEqual(['background', 'background-check'])
    expect(record.drafted.every(d => d.problems.length === 0)).toBe(true)
  })

  it('writes from the article and the facts given, with no search', async () => {
    let prompt = ''
    const fake = fakeCall({
      background: p => {
        prompt = p
        return { items: [] }
      },
    })
    await writeBackground(article, facts, fake.call)

    expect(prompt).toContain('A model says a blast could disable nearly all low-orbit satellites.')
    expect(prompt).toContain('- Satellites carry communications.')
    expect(prompt).toContain('<FACT id="S1F1">')
  })

  it('drops a sentence the fact check rejects, and an item left with none', async () => {
    const fake = fakeCall({
      background: () =>
        draft({
          items: [
            draft().items[0]!,
            { subject: 'Van Allen belts', kind: 'term', sentences: [{ text: 'Belts of charged particles circle Earth.', factIds: ['S1F2'] }] },
          ],
        }),
      'background-check': checking(['Background 1 sentence 2', 'Background 2 sentence 1']),
    })
    const { items: kept, record } = await writeBackground(article, facts, fake.call)

    expect(kept).toEqual([{ subject: 'Starfish Prime', kind: 'precedent', sentences: [draft().items[0]!.sentences[0]] }])
    expect(record.drafted.filter(d => d.problems.length > 0).map(d => [d.item, d.text])).toEqual([
      [0, 'Satellites failed within months of it.'],
      [1, 'Belts of charged particles circle Earth.'],
    ])
  })

  it('drops a sentence that cites nothing or an unknown fact, or copies a source', async () => {
    const fake = fakeCall({
      background: () => ({
        items: [
          {
            subject: 'Starfish Prime',
            kind: 'precedent',
            sentences: [
              { text: 'It was a big test.', factIds: [] },
              { text: 'It happened in 1962.', factIds: ['S9F9'] },
            ],
          },
          {
            subject: 'The yield',
            kind: 'baseline',
            sentences: [{ text: 'The 1962 Starfish Prime test over the Pacific yielded 1.4 megatons at an altitude of about 400 km.', factIds: ['S1F1'] }],
          },
        ],
      }),
      'background-check': checking(),
    })
    const { items: kept, record } = await writeBackground(article, facts, fake.call)

    expect(kept).toEqual([])
    expect(record.outcome).toBe('none')
    expect(record.drafted.map(d => d.problems[0])).toEqual([
      'cites no fact',
      'cites S9F9, which does not exist',
      expect.stringMatching(/words in a row|repeats/),
    ])
  })

  it('keeps at most 3 items of 2 sentences', async () => {
    const one = draft().items[0]!
    const fake = fakeCall({
      background: () => ({ items: [1, 2, 3, 4].map(n => ({ ...one, subject: `Subject ${n}`, sentences: [...one.sentences, one.sentences[0]!] })) }),
      'background-check': checking(),
    })
    const { items: kept } = await writeBackground(article, facts, fake.call)

    expect(kept!.map(i => [i.subject, i.sentences.length])).toEqual([
      ['Subject 1', 2],
      ['Subject 2', 2],
      ['Subject 3', 2],
    ])
  })

  it('makes no check when nothing was written', async () => {
    const fake = fakeCall({ background: () => ({ items: [] }) })
    const { items: kept, record } = await writeBackground(article, facts, fake.call)

    expect(kept).toEqual([])
    expect(record.outcome).toBe('none')
    expect(fake.steps).toEqual(['background'])
  })

  it('leaves no background when a call fails or the budget skips it', async () => {
    const failed = await writeBackground(article, facts, fakeCall({ background: () => draft(), 'background-check': 'error' }).call)
    expect(failed.items).toBeNull()
    expect(failed.record).toMatchObject({ outcome: 'failed', error: 'background check: error' })

    const budget = await writeBackground(article, facts, fakeCall({ background: 'skip' }).call)
    expect(budget.items).toBeNull()
    expect(budget.record).toMatchObject({ outcome: 'budget', error: null })
  })
})

describe('keptBackground', () => {
  const items = [
    {
      subject: 'A',
      kind: 'term' as const,
      sentences: [
        { text: 'One.', factIds: ['S1F1'] },
        { text: 'Two.', factIds: ['S1F1', 'S2F1'] },
      ],
    },
    { subject: 'B', kind: 'precedent' as const, sentences: [{ text: 'Three.', factIds: ['S2F1'] }] },
  ]

  it('keeps every sentence whose facts are all still usable, and drops an item left with none', () => {
    expect(keptBackground(items, ref => ref !== 'S2F1')).toEqual([{ ...items[0], sentences: [items[0]!.sentences[0]] }])
    expect(keptBackground(items, () => true)).toEqual(items)
  })

  it('is null for a version that had none', () => {
    expect(keptBackground(null, () => true)).toBeNull()
    expect(keptBackground(undefined, () => true)).toBeNull()
  })
})

describe('articleText', () => {
  it('is the paragraphs, then the bullets', () => {
    expect(articleText(article)).toBe('A model says a blast could disable nearly all low-orbit satellites.\n\n- Satellites carry communications.')
  })
})
