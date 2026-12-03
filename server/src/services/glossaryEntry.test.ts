import { describe, expect, it } from 'vitest'
import type { StructuredCallResult } from './structuredCall.js'
import { ZERO_USAGE } from '../lib/llmUsage.js'
import type { Extraction, FactCheck } from '../schemas/research.js'
import type { EntryDraft } from '../schemas/glossary.js'
import { searchQueryOf, writeEntry, type EntryDeps, type EntrySource } from './glossaryEntry.js'

const ok = <T>(parsed: T, costUsd = 0.01, model = 'm'): StructuredCallResult<T> => ({ parsed, outcome: 'ok', usage: ZERO_USAGE, costUsd, model })
const failed = <T>(): StructuredCallResult<T> => ({ parsed: null, outcome: 'error', usage: ZERO_USAGE, costUsd: 0, model: 'm', error: new Error('boom') })

const source = (n: number, over: Partial<EntrySource> = {}): EntrySource => ({
  url: `https://site${n}.org/page`,
  title: `Page ${n}`,
  date: '2026-10-01',
  text: `Text ${n}.`,
  ...over,
})

const extraction = (facts: string[], over: Partial<Extraction> = {}): Extraction => ({
  usable: true,
  relation: 'background',
  kind: 'analysis',
  outlet: 'Outlet',
  country: 'unknown',
  facts: facts.map(f => ({ statement: f, supportingSentence: `${f} (sentence)`, measures: '' })),
  voices: [],
  ...over,
})

const draft = (sentences: { text: string; factIds: string[] }[]): EntryDraft => ({ headword: 'El Niño', aliases: ['El Nino'], sentences })

/** A fact check that finds the listed item numbers unsupported. */
const checking =
  (unsupported: number[] = []) =>
  (): StructuredCallResult<FactCheck> =>
    ok({
      items: [1, 2, 3, 4].map(n => ({
        number: n,
        supported: !unsupported.includes(n),
        problem: unsupported.includes(n) ? 'not stated' : '',
        key: false,
        copiedSentence: '',
        followsSource: '',
      })),
    })

const deps = (over: Partial<EntryDeps> = {}): EntryDeps => ({
  search: async () => ({ results: [source(1), source(2)] }),
  extract: async (_h, s) => ok(extraction(s.url.includes('site1') ? ['A warming of the Pacific.', 'It shifts rain.'] : ['It recurs every few years.'])),
  write: async () =>
    ok(
      draft([
        { text: 'El Niño is a warming of the Pacific.', factIds: ['S1F1'] },
        { text: 'It shifts rainfall around the world.', factIds: ['S1F2'] },
        { text: 'It recurs every few years.', factIds: ['S2F1'] },
      ]),
      0.02,
      'large-model',
    ),
  check: async () => checking()(),
  ...over,
})

describe('searchQueryOf', () => {
  it('asks what the term is', () => {
    expect(searchQueryOf('El Niño')).toBe('what is El Niño')
  })
})

describe('writeEntry', () => {
  it('writes an active entry from the checked sentences, citing only the sources they use', async () => {
    const out = await writeEntry('El Niño', deps())
    expect(out.kind).toBe('written')
    if (out.kind !== 'written') return
    expect(out.status).toBe('active')
    expect(out.headword).toBe('El Niño')
    expect(out.aliases).toEqual(['El Nino'])
    expect(out.sentences).toEqual([
      { text: 'El Niño is a warming of the Pacific.', sourceIds: ['S1'] },
      { text: 'It shifts rainfall around the world.', sourceIds: ['S1'] },
      { text: 'It recurs every few years.', sourceIds: ['S2'] },
    ])
    expect(out.sources.map(s => s.id)).toEqual(['S1', 'S2'])
    expect(out.sources[0]).toMatchObject({ url: 'https://site1.org/page', outlet: 'Outlet', title: 'Page 1' })
    expect(out.costUsd).toBeCloseTo(0.01 * 2 + 0.02 + 0.01)
    expect(out.writerModel).toBe('large-model')
  })

  it('drops a sentence the fact check finds unsupported, and keeps a source only while a sentence cites it', async () => {
    const out = await writeEntry('El Niño', deps({ check: async () => checking([3])() }))
    if (out.kind !== 'written') throw new Error('not written')
    expect(out.sentences.map(s => s.text)).toEqual(['El Niño is a warming of the Pacific.', 'It shifts rainfall around the world.'])
    expect(out.sources.map(s => s.id)).toEqual(['S1'])
    expect(out.record.sentences[2]).toMatchObject({ kept: false })
    expect(out.record.sentences[2]!.problems[0]).toContain('fails the fact check')
  })

  it('keeps an entry with fewer than two sentences as too_few, never shown', async () => {
    const out = await writeEntry('El Niño', deps({ check: async () => checking([2, 3])() }))
    expect(out).toMatchObject({ kind: 'written', status: 'too_few' })
  })

  it('drops a sentence that copies a source by the code check', async () => {
    const long = 'the warm phase of a climate pattern that brings floods to the coast of Peru each winter'
    const out = await writeEntry(
      'El Niño',
      deps({
        extract: async () => ok(extraction([long], { facts: [{ statement: 'A statement.', supportingSentence: long, measures: '' }] })),
        write: async () =>
          ok(
            draft([
              { text: `It is ${long}.`, factIds: ['S1F1'] },
              { text: 'It matters.', factIds: ['S1F1'] },
              { text: 'It recurs.', factIds: ['S2F1'] },
            ]),
          ),
      }),
    )
    if (out.kind !== 'written') throw new Error('not written')
    expect(out.record.sentences[0]!.kept).toBe(false)
    expect(out.record.sentences[0]!.problems.join(' ')).toContain('words in a row')
  })

  it('drops a sentence citing a fact that does not exist', async () => {
    const out = await writeEntry(
      'El Niño',
      deps({
        write: async () =>
          ok(
            draft([
              { text: 'A.', factIds: ['S9F9'] },
              { text: 'B.', factIds: ['S1F1'] },
              { text: 'C.', factIds: ['S1F2'] },
            ]),
          ),
      }),
    )
    if (out.kind !== 'written') throw new Error('not written')
    expect(out.sentences.map(s => s.text)).toEqual(['B.', 'C.'])
  })

  it('reads no blocklisted or empty source, at most the configured number', async () => {
    const seen: string[] = []
    await writeEntry(
      'El Niño',
      deps({
        search: async () => ({
          results: [
            source(1, { url: 'https://www.prnewswire.com/x' }),
            source(2, { text: '' }),
            source(8, { url: 'https://www.linkedin.com/in/someone' }),
            source(3),
            source(4),
            source(5),
            source(6),
            source(7),
          ],
        }),
        extract: async (_h, s) => {
          seen.push(s.url)
          return ok(extraction(['A fact.']))
        },
      }),
    )
    expect(seen).toEqual(['https://site3.org/page', 'https://site4.org/page', 'https://site5.org/page', 'https://site6.org/page'])
  })

  it('is too_few with nothing usable found, and failed when a call gave nothing', async () => {
    expect(await writeEntry('X', deps({ search: async () => ({ results: [] }) }))).toMatchObject({ kind: 'written', status: 'too_few' })
    expect(await writeEntry('X', deps({ extract: async () => ok(extraction([], { usable: false })) }))).toMatchObject({ kind: 'written', status: 'too_few' })
    expect(await writeEntry('X', deps({ extract: async () => failed() }))).toMatchObject({ kind: 'failed' })
    expect(await writeEntry('X', deps({ write: async () => failed() }))).toMatchObject({ kind: 'failed' })
    expect(await writeEntry('X', deps({ check: async () => failed() }))).toMatchObject({ kind: 'failed' })
    expect(
      await writeEntry(
        'X',
        deps({
          search: async () => {
            throw new Error('search down')
          },
        }),
      ),
    ).toMatchObject({ kind: 'failed', reason: expect.stringContaining('search') })
  })
})
