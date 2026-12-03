import { describe, expect, it } from 'vitest'
import { promptText, type Prompt } from '../../lib/promptCache.js'
import type { BackgroundDraft } from '../../schemas/background.js'
import type { FactCheck } from '../../schemas/research.js'
import type { LegacyImport } from '../../services/legacyPool.js'
import { inPool, runExplainer, runSuffix, type ExplainerDeps, type ExplainerOptions } from './explainerRun.js'
import type { Judged, Key } from './explainerScore.js'

const key = (slug: string): Key => ({
  slug,
  title: slug,
  needs: [{ id: `${slug}-N1`, slot: 'compared', need: 'The baseline', kind: 'figure', importance: 'must', inStory: null, accepts: 'The baseline' }],
})

const read = {
  pool: {
    sources: [{ ref: 'S1', outlet: 'Outlet S1', kind: 'news-report', country: 'unknown', date: '2026-11-20', relation: 'background' }],
    facts: [
      {
        ref: 'S1F1',
        sourceRef: 'S1',
        drop: null,
        statement: 'Rain fell 20% below normal.',
        supportingSentence: 'Rain was 20% below the normal.',
        measures: '',
      },
    ],
  },
  version: { research: { paragraphs: [{ sentences: [{ text: 'A drought.' }] }], whyThisMatters: [] } },
  storyUpdatedAt: null,
} as unknown as LegacyImport

const draft = (subject: string): BackgroundDraft => ({
  items: [{ subject, kind: 'baseline', sentences: [{ text: `${subject}: rain was a fifth below normal.`, factIds: ['S1F1'] }] }],
})

const supported = (prompt: Prompt): FactCheck => ({
  items: [...promptText(prompt).matchAll(/<ITEM number="(\d+)"/g)].map(m => ({
    number: Number(m[1]),
    supported: true,
    problem: '',
    key: false,
    copiedSentence: '',
    followsSource: '',
  })),
})

const verdict = (slug: string): Judged => ({
  needs: [{ id: `${slug}-N1`, mainPoint: 'baseline', article: 'unmet', withBackground: 'met', poolHasIt: 'yes', why: '' }],
  sentences: [{ id: 'B1.1', verdict: 'supported', why: '' }],
  items: [{ id: 'B1', glossary: null, addsToArticle: true }],
})

function harness(store = new Map<string, unknown>(), subject = 'Rain') {
  const calls = { write: 0, check: 0, judge: 0 }
  const marks: string[] = []
  const deps: ExplainerDeps = {
    inputs: [
      { key: key('a'), storyId: 'id-a', read, plain: '' },
      { key: key('b'), storyId: 'id-b', read, plain: '' },
      { key: key('gone'), storyId: null, read: null, plain: '' },
    ],
    glossaryOf: new Map([['id-a', ['Drought']]]),
    cache: { get: <T>(name: string) => (store.get(name) as T | undefined) ?? null, put: (name, value) => store.set(name, structuredClone(value)) },
    write: async () => (calls.write++, { parsed: draft(subject), outcome: 'ok', costUsd: 0.01, model: 'large' }),
    check: async prompt => (calls.check++, { parsed: supported(prompt), outcome: 'ok', costUsd: 0.002 }),
    judge: async prompt => {
      calls.judge++
      if (prompt.includes('Broken')) throw new Error('timed out')
      return verdict(/<NEED id="(\w+)-N1"/.exec(prompt)![1]!)
    },
    mark: step => marks.push(step),
    costs: { '2 check': 0.004 },
    log: () => {},
  }
  return { deps, calls, marks, store }
}

const small: ExplainerOptions = { fallback: false, checkTier: 'small' }

describe('inPool', () => {
  it('maps every item in order with at most n at a time', async () => {
    let running = 0
    let most = 0
    const out = await inPool([1, 2, 3, 4, 5], 2, async (n, i) => {
      most = Math.max(most, ++running)
      await new Promise(r => setTimeout(r, 1))
      running--
      return n * 10 + i
    })
    expect(out).toEqual([10, 21, 32, 43, 54])
    expect(most).toBe(2)
  })
})

describe('runSuffix', () => {
  it('names the tier when not small, then the variant', () => {
    expect(runSuffix({ checkTier: 'small' })).toBe('')
    expect(runSuffix({ checkTier: 'medium', variant: 'v2' })).toBe('-medium-v2')
  })
})

describe('runExplainer', () => {
  it('writes, checks, judges and scores each story, caching every step', async () => {
    const h = harness()
    const out = await runExplainer(small, h.deps)
    if (out.kind !== 'summary') throw new Error('expected a summary')
    expect(h.calls).toEqual({ write: 2, check: 2, judge: 2 })
    expect(h.marks).toEqual(['1 write', '2 check', '3 judge'])
    expect([...h.store.keys()]).toEqual(['1-drafts', '2-checks', '3-judged'])
    expect(out.summary).toMatchObject({ stories: 2, skipped: [{ slug: 'gone', why: 'not a published story in the copy' }], itemsKept: 2, sentencesKept: 2 })
    expect(out.summary.needs.backgroundOpenMust).toMatchObject({ n: 2, met: 2, newlyMet: 2 })
    expect(out.items[0]).toMatchObject({ slug: 'a', dropped: [], judgedSentences: [{ id: 'B1.1', verdict: 'supported' }] })
    expect(out.rows).toHaveLength(2)

    // A rerun pays for nothing
    const again = harness(h.store)
    await runExplainer(small, again.deps)
    expect(again.calls).toEqual({ write: 0, check: 0, judge: 0 })
  })

  it('records a judge that failed and scores its needs unjudged', async () => {
    const h = harness(new Map(), 'Broken')
    const out = await runExplainer(small, h.deps)
    if (out.kind !== 'summary') throw new Error('expected a summary')
    expect((h.store.get('3-judged') as { outcome: string }[]).map(j => j.outcome)).toEqual(['error: timed out', 'error: timed out'])
    expect(out.summary.needs.backgroundOpenMust).toMatchObject({ n: 2, judged: 0 })
  })

  it('compares another check tier with the cached small checks and verdicts, without judging', async () => {
    const base = harness()
    await runExplainer(small, base.deps)
    const h = harness(base.store)
    const out = await runExplainer({ ...small, checkTier: 'medium' }, h.deps)
    expect(out.kind).toBe('compare')
    expect(h.calls).toEqual({ write: 0, check: 2, judge: 0 })
    expect(h.store.has('2-checks-medium')).toBe(true)
    if (out.kind === 'compare')
      expect(out.compare).toMatchObject({ tier: 'medium', sentences: 2, keptSmall: 2, keptTier: 2, judgedSupported: 2, checkCostUsd: 0.004 })
  })

  it('writes a variant again only for the stories named, reusing the baseline elsewhere', async () => {
    const base = harness()
    await runExplainer(small, base.deps)
    const h = harness(base.store, 'Rainfall')
    const out = await runExplainer({ ...small, variant: 'first', only: ['b'] }, h.deps)
    expect(out.kind === 'summary' && out.suffix).toBe('-first')
    // Story a keeps the baseline's draft, check and verdict; story b is written, checked and judged again
    expect(h.calls).toEqual({ write: 1, check: 1, judge: 1 })
    const drafts = h.store.get('1-drafts-first') as { slug: string; draft: BackgroundDraft }[]
    expect(drafts.map(x => x.draft.items[0]!.subject)).toEqual(['Rain', 'Rainfall'])
  })
})
