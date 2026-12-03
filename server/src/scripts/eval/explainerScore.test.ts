import { describe, expect, it } from 'vitest'
import { promptText, type Prompt } from '../../lib/promptCache.js'
import type { FactCheck } from '../../schemas/research.js'
import type { LegacyImport } from '../../services/legacyPool.js'
import {
  backgroundNeeds,
  buildJudgePrompt,
  checkStory,
  compareTiers,
  glossaryHeadwords,
  judgeSchema,
  keptItems,
  keptOf,
  needRows,
  norm,
  prepareStory,
  summarize,
  tally,
  type Checked,
  type Drafted,
  type Judged,
  type Key,
  type KeyNeed,
  type NeedRow,
  type Prepared,
} from './explainerScore.js'

const need = (over: Partial<KeyNeed> = {}): KeyNeed => ({
  id: 'N1',
  slot: 'compared',
  need: 'What the figure is compared with',
  kind: 'figure',
  importance: 'must',
  inStory: null,
  accepts: 'The baseline with its source',
  ...over,
})

const key: Key = {
  slug: 'a-story',
  title: 'A story',
  needs: [
    need(),
    need({ id: 'N2', slot: 'key_term', kind: 'term', importance: 'should', inStory: 'para 2' }),
    need({ id: 'N3', slot: 'actors', kind: 'term' }),
    need({ id: 'N4', slot: 'actors', kind: 'person' }),
  ],
}

const drafted = (slug: string, items: { subject: string; kind: 'term' | 'baseline' | 'precedent'; n: number }[], costUsd = 0.01): Drafted => ({
  slug,
  outcome: 'ok',
  costUsd,
  model: 'm',
  draft: {
    items: items.map(it => ({
      subject: it.subject,
      kind: it.kind,
      sentences: Array.from({ length: it.n }, (_, i) => ({ text: `${it.subject} sentence ${i + 1}.`, factIds: [`S1F${i + 1}`] })),
    })),
  },
})

const sentence = (item: number, index: number, problems: string[] = []) => ({
  item,
  index,
  text: `Item ${item} sentence ${index}.`,
  factIds: ['S1F1'],
  problems,
})

const checked = (slug: string, sentences: Checked['sentences'], costUsd = 0.002): Checked => ({ slug, sentences, costUsd, outcome: 'ok' })

const answer = (over: Partial<Judged> = {}): Judged => ({ needs: [], sentences: [], items: [], ...over })

const legacy = (researched: boolean, facts: { ref: string; sourceRef: string; drop: string | null }[]) =>
  ({
    pool: {
      sources: ['S1', 'S2', 'S3'].map(ref => ({
        ref,
        outlet: `Outlet ${ref}`,
        kind: 'news-report',
        country: 'unknown',
        date: '2026-11-20',
        relation: 'background',
      })),
      facts: facts.map(f => ({ ...f, statement: `Statement ${f.ref}.`, supportingSentence: `Sentence ${f.ref}.`, measures: '' })),
    },
    version: {
      research: researched
        ? {
            paragraphs: [{ sentences: [{ text: 'First.' }, { text: 'Second.' }] }, { sentences: [{ text: 'Third.' }] }],
            whyThisMatters: [{ text: 'It matters.' }],
          }
        : null,
    },
    storyUpdatedAt: null,
  }) as unknown as LegacyImport

describe('prepareStory', () => {
  const facts = [
    { ref: 'S1F1', sourceRef: 'S1', drop: null },
    { ref: 'S1F2', sourceRef: 'S1', drop: 'demoted' },
    { ref: 'S2F1', sourceRef: 'S2', drop: null },
  ]

  it('reads the live facts by page and the researched text', () => {
    const p = prepareStory(key, 'id-1', legacy(true, facts), 'Plain text.', false)
    if ('why' in p) throw new Error(p.why)
    expect(p.article).toBe('First. Second.\n\nThird.\n\n- It matters.')
    expect(p.briefs.map(b => [b.id, b.facts.map(f => f.id)])).toEqual([
      ['S1', ['S1F1']],
      ['S2', ['S2F1']],
    ])
    expect([...p.facts.keys()]).toEqual(['S1F1', 'S2F1'])
    expect(p.outlets.get('S2F1')).toBe('Outlet S2')
  })

  it('takes the plain text of a story research fell back on, only with fallback', () => {
    const p = prepareStory(key, 'id-1', legacy(false, facts), 'Plain text.', true)
    expect('why' in p ? p.why : p.article).toBe('Plain text.')
    expect(prepareStory(key, 'id-1', legacy(false, facts), '', false)).toEqual({ why: 'no researched text' })
    expect(prepareStory(key, 'id-1', legacy(true, facts), '', true)).toEqual({ why: 'researched (not in this run)' })
  })

  it('skips a story with no live facts', () => {
    expect(prepareStory(key, 'id-1', legacy(true, [{ ref: 'S1F1', sourceRef: 'S1', drop: 'unsupported' }]), '', false)).toEqual({ why: 'no pool facts' })
  })
})

describe('checkStory', () => {
  const p = prepareStory(key, 'id-1', legacy(true, [{ ref: 'S1F1', sourceRef: 'S1', drop: null }]), '', false) as Prepared
  const twoItems = drafted('a-story', [
    { subject: 'One', kind: 'baseline', n: 2 },
    { subject: 'Two', kind: 'term', n: 1 },
  ]).draft

  /** Supports every sentence but the item numbers in `reject`. */
  const check = (reject: number[], outcome = 'ok') => {
    const prompts: string[] = []
    const fn = async (prompt: Prompt) => {
      const text = promptText(prompt)
      prompts.push(text)
      const numbers = [...text.matchAll(/<ITEM number="(\d+)"/g)].map(m => Number(m[1]))
      const parsed: FactCheck | null =
        outcome === 'ok'
          ? {
              items: numbers.map(number => ({
                number,
                supported: !reject.includes(number),
                problem: reject.includes(number) ? 'Not stated.' : '',
                key: false,
                copiedSentence: '',
                followsSource: '',
              })),
            }
          : null
      return { parsed, outcome, costUsd: 0.002 }
    }
    return { fn, prompts }
  }

  it("runs production's check once and numbers each item's sentences", async () => {
    const c = check([3])
    const out = await checkStory(p, twoItems, c.fn)
    expect(c.prompts).toHaveLength(1)
    expect(out).toMatchObject({ slug: 'a-story', outcome: 'ok', costUsd: 0.002 })
    expect(out.sentences.map(s => [s.item, s.index, s.problems.length > 0])).toEqual([
      [0, 0, false],
      [0, 1, true],
      [1, 0, true],
    ])
    // S1F2 is not a live fact here; the third sentence fails the fact check
    expect(out.sentences[1]!.problems).toContain('cites S1F2, which does not exist')
    expect(out.sentences[2]!.problems).toHaveLength(1)
  })

  it('drops every sentence when the check gives nothing, and makes no call with no draft', async () => {
    const failed = await checkStory(p, twoItems, check([], 'error').fn)
    expect(failed.outcome).toBe('error')
    expect(failed.sentences.every(s => s.problems.includes('the fact check failed'))).toBe(true)
    const none = check([])
    expect(await checkStory(p, null, none.fn)).toEqual({ slug: 'a-story', sentences: [], costUsd: 0, outcome: 'none' })
    expect(none.prompts).toHaveLength(0)
  })
})

describe('backgroundNeeds', () => {
  it('takes the background slots and every term need', () => {
    expect(backgroundNeeds(key).map(n => n.id)).toEqual(['N1', 'N2', 'N3'])
  })
})

describe('norm', () => {
  it('lowercases, folds apostrophes and drops punctuation', () => {
    expect(norm('  The  “El Niño’s” (ENSO)! 2.5% ')).toBe("the el ni o's enso 2.5%")
  })
})

describe('glossaryHeadwords', () => {
  it('maps terms through the merge and keeps headwords named in at least 3 stories', () => {
    const perStory = { s1: ['El Nino', 'tariff'], s2: ['El Niño pattern'], s3: ['el nino'], s4: ['tariff'] }
    const groups = [{ headword: 'El Niño', members: ['El Nino (2)', 'El Niño pattern', 'el nino'] }]
    const out = glossaryHeadwords(perStory, groups)
    expect(out.get('s1')).toEqual(['El Niño'])
    expect(out.get('s3')).toEqual(['El Niño'])
    expect(out.has('s4')).toBe(false)
  })
})

describe('buildJudgePrompt', () => {
  const facts = new Map([
    ['S1F1', { statement: 'Rainfall fell 20% <below> normal.', outlet: 'Met Office' }],
    ['S2F1', { statement: 'A second fact.', outlet: 'Reuters' }],
  ])

  it('shows each kept sentence with its cited facts and their outlets, the needs and the glossary', () => {
    const prompt = buildJudgePrompt(
      'The article & its text.',
      [{ id: 'B1', subject: 'Rain', kind: 'baseline', sentences: [{ id: 'B1.1', text: 'Rain fell.', factIds: ['S1F1', 'S9F9'] }] }],
      facts,
      [need()],
      ['El Niño'],
    )
    expect(prompt).toContain('The article &amp; its text.')
    expect(prompt).toContain('<SENTENCE id="B1.1" sources="Met Office">Rain fell.')
    expect(prompt).toContain('<CITED_FACT id="S1F1">Rainfall fell 20% &lt;below&gt; normal.</CITED_FACT>')
    expect(prompt).toContain('<CITED_FACT id="S9F9">(missing)</CITED_FACT>')
    expect(prompt).toContain('<FACT id="S2F1" outlet="Reuters">A second fact.</FACT>')
    expect(prompt).toContain('<ACCEPTS>The baseline with its source</ACCEPTS>')
    expect(prompt).toContain('<HEADWORD>El Niño</HEADWORD>')
  })

  it('says so when there are no items and no glossary', () => {
    const prompt = buildJudgePrompt('Text.', [], facts, [], [])
    expect(prompt).toContain('No background items.')
    expect(prompt).toMatch(/<GLOSSARY>\nNone\.\n<\/GLOSSARY>/)
  })

  it('has a schema for the judge answer', () => {
    expect(judgeSchema.safeParse(answer()).success).toBe(true)
  })
})

describe('keptItems and keptOf', () => {
  it('keeps the sentences with no problems and drops an item with none left', () => {
    const d = drafted('a', [
      { subject: 'One', kind: 'baseline', n: 2 },
      { subject: 'Two', kind: 'term', n: 1 },
    ])
    const items = keptItems(d.draft, [sentence(0, 0), sentence(0, 1, ['copies']), sentence(1, 0, ['cites no fact'])])
    expect(items).toEqual([{ id: 'B1', subject: 'One', kind: 'baseline', sentences: [{ id: 'B1.1', text: 'Item 0 sentence 0.', factIds: ['S1F1'] }] }])
  })

  it('keeps nothing for a story with no draft or no check', () => {
    expect(keptItems(null, [])).toEqual([])
    expect(keptOf(['a', 'b'], [drafted('a', [{ subject: 'One', kind: 'term', n: 1 }])], [])).toEqual([[], []])
  })
})

describe('compareTiers', () => {
  it('counts what each tier kept against the judge verdicts on the small tier kept sentences', () => {
    const drafts = [drafted('a', [{ subject: 'One', kind: 'baseline', n: 2 }]), drafted('b', [{ subject: 'Two', kind: 'term', n: 1 }])]
    const small = [checked('a', [sentence(0, 0), sentence(0, 1)]), checked('b', [sentence(0, 0, ['copies'])])]
    const medium = [checked('a', [sentence(0, 0, ['close rendering']), sentence(0, 1)]), checked('b', [sentence(0, 0)])]
    const verdicts = [
      {
        slug: 'a',
        answer: answer({
          sentences: [
            { id: 'B1.1', verdict: 'supported', why: '' },
            { id: 'B1.2', verdict: 'unsupported', why: '' },
          ],
        }),
      },
    ]
    const out = compareTiers('medium', ['a', 'b'], drafts, small, medium, verdicts, 0.01)
    expect(out).toMatchObject({
      tier: 'medium',
      sentences: 3,
      keptSmall: 2,
      keptTier: 2,
      judgedSupported: 1,
      judgedSupportedDropped: 1,
      judgedUnsupported: 1,
      judgedUnsupportedDropped: 0,
      judgedPartly: 0,
      smallDroppedTierKept: 1,
      checkCostUsd: 0.01,
    })
    expect(out.changed.map(r => `${r.slug} ${r.id} ${r.small}>${r.tier}`)).toEqual(['a B1.1 kept>dropped', 'b B1.1 dropped>kept'])
    expect(out.changed[1]!.judge).toBeNull()
  })
})

describe('needRows and tally', () => {
  it('reads the judge per background or term need, null where it gave none', () => {
    const rows = needRows(
      key,
      answer({ needs: [{ id: 'N1', mainPoint: 'the baseline', article: 'partial', withBackground: 'met', poolHasIt: 'yes', why: 'w' }] }),
    )
    expect(rows.map(r => r.id)).toEqual(['N1', 'N2', 'N3'])
    expect(rows[0]).toMatchObject({ open: true, background: true, term: false, withBackground: 'met', mainPoint: 'the baseline' })
    expect(rows[1]).toMatchObject({ open: false, term: true, article: null, withBackground: null })
    expect(needRows(key, null).every(r => r.why === null)).toBe(true)
  })

  it('counts a need met by the article or by the background, and partial only when neither meets it', () => {
    const row = (over: Partial<NeedRow>): NeedRow => ({ ...needRows(key, null)[0]!, ...over })
    const out = tally([
      row({ article: 'met', withBackground: 'met', poolHasIt: 'yes' }),
      row({ article: 'partial', withBackground: 'met', poolHasIt: 'yes' }),
      row({ article: 'unmet', withBackground: 'partial', poolHasIt: 'partly' }),
      row({ article: 'unmet', withBackground: 'unmet', poolHasIt: 'no' }),
      row({}),
    ])
    expect(out).toEqual({
      n: 5,
      judged: 4,
      articleMet: 1,
      articlePartial: 1,
      met: 2,
      partial: 1,
      poolYes: 2,
      poolPartly: 1,
      poolNo: 1,
      metWherePoolYes: 2,
      newlyMet: 1,
    })
  })
})

describe('summarize', () => {
  it('sums drafts, kept items, drop reasons, judge verdicts and per-story costs', () => {
    const drafts = [
      drafted('a', [
        { subject: 'One', kind: 'baseline', n: 2 },
        { subject: 'Two', kind: 'term', n: 1 },
      ]),
      { slug: 'b', outcome: 'error: x', costUsd: 0, model: 'm', draft: null },
    ]
    const checks = [checked('a', [sentence(0, 0), sentence(0, 1, ['cites S3F12, which does not exist']), sentence(1, 0, ['cites S4F2, which does not exist'])])]
    const kept = keptOf(['a', 'b'], drafts, checks)
    const answers: (Judged | null)[] = [
      answer({
        sentences: [{ id: 'B1.1', verdict: 'partly', why: '' }],
        items: [
          { id: 'B1', glossary: 'null', addsToArticle: false },
          { id: 'B2', glossary: 'El Niño', addsToArticle: true },
        ],
      }),
      null,
    ]
    const out = summarize({
      stories: 2,
      skipped: [{ slug: 'c', why: 'no pool facts' }],
      drafts,
      checks,
      kept,
      answers,
      rows: needRows(key, null),
      costs: { '1 write': 0.01 },
    })
    expect(out).toMatchObject({
      stories: 2,
      storiesWithItems: 1,
      itemsDrafted: 2,
      itemsKept: 1,
      itemsByKind: { term: 0, baseline: 1, precedent: 0 },
      sentencesDrafted: 3,
      sentencesKept: 1,
      dropReasons: [['cites #, which does not exist', 2]],
      strongJudgeOnKept: { supported: 0, partly: 1, unsupported: 0 },
      items: { duplicateGlossary: 1, addsNothing: 1 },
      costs: { '1 write': 0.01 },
      perStory: { write: 0.005, check: 0.001 },
    })
    expect(out.needs.allBackgroundAndTerm.n).toBe(3)
  })
})
