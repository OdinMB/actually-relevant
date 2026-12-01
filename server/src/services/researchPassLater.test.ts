import { describe, expect, it } from 'vitest'
import { ZERO_USAGE } from '../lib/llmUsage.js'
import { promptText } from '../lib/promptCache.js'
import type { FactCheck, Repair } from '../schemas/research.js'
import type { JudgeAnswer, NoteAnswer } from '../schemas/researchPass.js'
import { buildResearchedStory } from './researchedStory.js'
import { updateArticle, type LaterStep, type UpdateDeps, type UpdateInput } from './researchPassLater.js'
import { OTHER_DETAILS } from './researchPassUpdate.js'
import type { StepName } from './researchPipeline.js'
import { researchView, type Article, type ArticleVersionData, type PoolFact, type PoolSource } from './researchPool.js'

const src = (ref: string, outlet: string, date: string, origin: PoolSource['origin'] = 'search'): PoolSource => ({
  id: ref === 'S5' ? null : `src-${ref}`,
  ref,
  origin,
  earlierStoryId: null,
  url: `https://${outlet.toLowerCase()}.example/${ref}`,
  outlet,
  title: `${outlet} report`,
  date,
  kind: 'news-report',
  country: 'Indonesia',
  relation: 'same-development',
  favicon: null,
  usedRawContent: false,
  voices: [],
  optOutChecked: true,
  firstPassId: ref === 'S5' ? 'pass-2' : 'pass-1',
})

const fact = (ref: string, statement: string, measures = '', over: Partial<PoolFact> = {}): PoolFact => ({
  id: ref.startsWith('S5') ? null : `fact-${ref}`,
  ref,
  sourceRef: ref.replace(/F\d+$/, ''),
  reusedFromId: null,
  supportingSentence: `${statement} (as reported)`,
  passage: null,
  supportFound: true,
  statement,
  measures,
  slot: null,
  structured: null,
  extractedBy: { model: 'm', promptVersion: 'v' },
  verdict: 'supported',
  verdictProblem: null,
  checkedBy: null,
  status: 'unreviewed',
  firstPassId: ref.startsWith('S5') ? 'pass-2' : 'pass-1',
  drop: null,
  ...over,
})

/** A structured record, as a pass's structure step gives a page fact. */
const rec = (value: number | null, unit: string, counted: string, credited = '', asOf: string | null = null): NonNullable<PoolFact['structured']> => ({
  value,
  valueHigh: null,
  unit,
  approx: 'exact',
  provisional: false,
  counted,
  place: '',
  asOf,
  credited,
  creditedKind: credited ? 'official' : null,
  validity: 'fast',
  by: { model: 'm', promptVersion: 'v' },
})

const sources = [src('S0', 'News', '2026-11-14', 'original'), src('S1', 'Member', '2026-11-14', 'cluster'), src('S5', 'Agency', '2026-11-20')]
const facts = [
  fact('S0F1', 'Fires burned 2.88 million hectares.', 'hectares burned', { structured: rec(2_880_000, 'hectares', 'area burned in Sumatra') }),
  fact('S1F1', 'Smoke closed 40 schools.', 'schools closed', { structured: rec(40, 'schools', 'schools closed by smoke') }),
  fact('S1F2', 'Smoke reaches millions.'),
  fact('S5F1', 'The burned area was 3.1 million hectares.', 'hectares burned', {
    structured: rec(3_100_000, 'hectares', 'area burned in Sumatra', 'the agency'),
  }),
  fact('S5F2', 'Only 12 schools closed.', 'schools closed', { structured: rec(12, 'schools', 'schools closed by smoke', 'the education ministry') }),
]

const article = (): Article => ({
  titleLabel: 'Peat fires',
  title: 'Peat fires return to Sumatra',
  story: [
    { text: 'Fires burned 2.88 million hectares.', factIds: ['S0F1'] },
    { text: 'Smoke closed 40 schools.', factIds: ['S1F1'] },
  ],
  whyThisMatters: [{ text: 'Smoke reaches millions.', factIds: ['S1F2'] }],
  caveats: [{ text: 'Figures are provisional.', factIds: [] }],
  summary: 'Fires burned 2.88 million hectares in Sumatra.',
  quote: '',
  quoteAttribution: '',
  quoteSourceId: '',
  marketingBlurb: 'Peat fires are back in Sumatra.',
  emotionTag: 'calm',
})

function version(over: Partial<ArticleVersionData> = {}): ArticleVersionData {
  const a = article()
  const before = { sources: sources.filter(s => s.ref !== 'S5'), facts: facts.filter(f => !f.ref.startsWith('S5')) }
  return {
    id: 'v1',
    number: 1,
    kind: 'first',
    status: 'current',
    passId: 'pass-1',
    title: a.title,
    titleLabel: a.titleLabel,
    summary: a.summary,
    marketingBlurb: a.marketingBlurb,
    quote: null,
    quoteAttribution: null,
    relevanceReasons: '- Smoke reaches millions.',
    antifactors: '- Figures are provisional.',
    emotionTag: 'calm',
    research: buildResearchedStory({ draft: a, ...researchView(before) }),
    article: a,
    changes: [],
    note: null,
    ...over,
  }
}

const input = (over: Partial<UpdateInput> = {}): UpdateInput => ({
  storyDay: '2026-11-14',
  version: version(),
  pool: { sources, facts },
  fresh: new Set(['S5F1', 'S5F2']),
  ...over,
})

const SKIP = Symbol('skip')
type Answer = (prompt: string) => unknown

const items = (prompt: string) => [...prompt.matchAll(/<ITEM number="(\d+)" label="([^"]+)">/g)].map(m => ({ number: Number(m[1]), label: m[2]! }))

/** Every item supported, but those labeled in `reject`. */
const checking =
  (reject: string[] = []): Answer =>
  prompt =>
    ({
      items: items(prompt).map(i => ({
        number: i.number,
        supported: !reject.includes(i.label),
        problem: reject.includes(i.label) ? 'Not what its facts say.' : '',
        key: false,
        copiedSentence: '',
        followsSource: '',
      })),
    }) satisfies FactCheck

const judging =
  (over: Partial<JudgeAnswer> = {}): Answer =>
  () =>
    ({ turningPoints: [], sections: [], contradicted: [], ...over }) satisfies JudgeAnswer
const repairing =
  (...repairs: Repair['items']): Answer =>
  () =>
    ({ items: repairs, quote: '', quoteAttribution: '', quoteSourceId: '' }) satisfies Repair
const choosing =
  (lines: string[], namesEveryChange = true): Answer =>
  () =>
    ({ lines, namesEveryChange }) satisfies NoteAnswer

const unescaped = (text: string) =>
  text
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')

/** The lines a note prompt offers, by id, as code wrote them (the prompt escapes them). */
const offeredLines = (prompt: string) =>
  Object.fromEntries(
    [...prompt.matchAll(/<LINE id="(L\d+)" sections="([^"]*)">([^<]*)<\/LINE>/g)].map(m => [m[1]!, { sections: m[2]!, text: unescaped(m[3]!) }]),
  )

const CORRECTION = "Newer reporting from Agency says the education ministry put schools closed by smoke at 12, correcting this story's earlier figure of 40."

const schoolsWrong = judging({
  sections: [{ label: 'Story paragraph 2', verdict: 'wrong', factIds: ['S5F2'], reason: 'Only 12 schools closed.' }],
  contradicted: [{ factId: 'S1F1', byFactIds: ['S5F2'], reason: 'The ministry counted 12, not 40.' }],
})

function fakeDeps(answers: Partial<Record<LaterStep | StepName, Answer>>) {
  const calls: { step: string; prompt: string }[] = []
  const answer = (step: string, prompt: string) => {
    calls.push({ step, prompt })
    const a = answers[step as LaterStep | StepName]?.(prompt) ?? null
    return {
      parsed: a === SKIP || a === null ? null : (a as never),
      outcome: a === SKIP ? ('skipped' as const) : a === null ? ('error' as const) : ('ok' as const),
    }
  }
  const deps: UpdateDeps = {
    call: async (step, _schema, prompt) => ({ ...answer(step, promptText(prompt)), usage: ZERO_USAGE, costUsd: 0.001, model: `model-${step}` }),
    research: async (step, _schema, prompt) => answer(step, promptText(prompt)),
  }
  return { deps, calls, steps: () => calls.map(c => c.step) }
}

const defaults = {
  judge: schoolsWrong,
  update: repairing({ label: 'Story paragraph 2', text: 'Smoke closed 12 schools.', factIds: ['S5F2'] }),
  'fact-check': checking(),
  rewrite: repairing(),
  note: choosing(['L1']),
}

describe('updateArticle', () => {
  it('rewrites only the section newer reporting makes wrong, keeps every other byte for byte, and writes a checked Update', async () => {
    const fake = fakeDeps(defaults)
    const old = version()
    const r = await updateArticle(input({ version: old }), fake.deps)

    expect(r.outcome).toBe('updated')
    expect(r.demoted).toEqual([{ ref: 'S1F1', contradictedBy: ['S5F2'], reason: 'The ministry counted 12, not 40.' }])
    expect(r.next!.article.story[1]).toEqual({ text: 'Smoke closed 12 schools.', factIds: ['S5F2'] })
    expect(r.next!.changes).toEqual([
      {
        section: 'Story paragraph 2',
        from: 'Story paragraph 2',
        before: old.research.paragraphs[1]!.sentences[0],
        after: { text: 'Smoke closed 12 schools.', citations: [{ sourceId: 'S5', sentence: 'Only 12 schools closed. (as reported)' }] },
      },
    ])
    // Untouched sections are the old ones as readers saw them, the very objects
    expect(r.next!.research.paragraphs[0]).toBe(old.research.paragraphs[0])
    expect(r.next!.research.whyThisMatters[0]).toBe(old.research.whyThisMatters[0])
    expect(r.next!.research.sources.map(s => s.id)).toEqual(['S0', 'S1', 'S5'])
    expect(r.next!.note).toEqual({
      text: CORRECTION,
      citations: [
        { sourceId: 'S5', sentence: 'Only 12 schools closed. (as reported)' },
        { sourceId: 'S1', sentence: 'Smoke closed 40 schools. (as reported)' },
      ],
    })
    expect(r.record.note).toEqual({
      text: CORRECTION,
      fallback: false,
      problems: [],
      checked: 1,
      copied: 0,
      unsupported: 0,
      factIds: ['S5F2', 'S1F1'],
      lines: [{ text: CORRECTION, factIds: ['S5F2', 'S1F1'], problems: [], served: true }],
    })
    // The rewrite is asked for the flagged section alone; the checks read it, then the note
    const update = fake.calls.find(c => c.step === 'update')!.prompt
    const repairs = update.slice(update.lastIndexOf('<REPAIRS>'), update.lastIndexOf('</REPAIRS>'))
    expect(repairs).toContain('Story paragraph 2')
    expect(repairs).not.toContain('Story paragraph 1')
    // The demoted fact is no longer offered to the rewrite
    expect(update).not.toContain('<FACT id="S1F1">')
    expect(fake.calls.filter(c => c.step === 'fact-check').map(c => items(c.prompt).map(i => i.label))).toEqual([['Story paragraph 2'], ['Update note 1']])
    expect(r.record.calls.map(c => c.step)).toEqual(['judge', 'update', 'note'])
  })

  it('offers the note lines code wrote from the records, each with the sections it bears on, dated only from its sentence', async () => {
    const dated = (f: PoolFact) => ({ ...f, structured: { ...f.structured!, asOf: '2026-11-13' } })
    const withDates = facts.map(f => (f.ref === 'S1F1' || f.ref === 'S5F2' ? dated(f) : f))
    const fake = fakeDeps(defaults)
    await updateArticle(input({ pool: { sources, facts: withDates } }), fake.deps)
    const note = fake.calls.find(c => c.step === 'note')!.prompt
    // A correction: the value now and the earlier one as reported; no date, since neither sentence states November 13
    expect(offeredLines(note)).toEqual({ L1: { sections: 'Story paragraph 2', text: CORRECTION } })
    // The judge reads each fact's as-of, so a different count for a later moment reads as a newer value
    const judge = fake.calls.find(c => c.step === 'judge')!.prompt
    expect(judge).toContain('<FACT id="S5F2" outlet="Agency" date="2026-11-20" as_of="2026-11-13">')
    expect(judge).toContain('<FACT id="S1F1" outlet="Member" date="2026-11-14" as_of="2026-11-13">')
    expect(judge).toMatch(/<FACT id="S0F1" outlet="News" date="2026-11-14" as_of="unknown">/)
  })

  it('writes a line for a figure found since, and serves the fixed sentence after a note that names not every change', async () => {
    const fake = fakeDeps({
      ...defaults,
      judge: judging({ sections: [{ label: 'Story paragraph 1', verdict: 'substantially_different', factIds: ['S5F1'], reason: 'Now 3.1 million.' }] }),
      update: repairing({ label: 'Story paragraph 1', text: 'Fires burned 3.1 million hectares.', factIds: ['S5F1'] }),
      note: choosing(['L1'], false),
    })
    const r = await updateArticle(input(), fake.deps)
    expect(r.outcome).toBe('updated')
    const note = fake.calls.find(c => c.step === 'note')!.prompt
    expect(offeredLines(note).L1).toEqual({ sections: 'Story paragraph 1', text: 'The agency put area burned in Sumatra at 3.1 million hectares.' })
    expect(r.next!.note.text).toBe(`The agency put area burned in Sumatra at 3.1 million hectares. ${OTHER_DETAILS}`)
    expect(r.record.note).toMatchObject({ text: r.next!.note.text, fallback: false, factIds: ['S5F1'] })
  })

  it('rewrites the opening paragraph for a turning point the judge names while it leaves every section unchanged', async () => {
    const fake = fakeDeps({
      ...defaults,
      judge: judging({ turningPoints: [{ factId: 'S5F1', reason: 'The fires spread to 3.1 million hectares.' }] }),
      update: repairing({ label: 'Story paragraph 1', text: 'Fires burned 3.1 million hectares.', factIds: ['S5F1'] }),
    })
    const r = await updateArticle(input(), fake.deps)
    expect(r.outcome).toBe('updated')
    expect(r.record.judgments.find(j => j.label === 'Story paragraph 1')).toMatchObject({ outcome: 'rewrite', founding: ['S5F1'] })
    const update = fake.calls.find(c => c.step === 'update')!.prompt
    const repairs = update.slice(update.lastIndexOf('<REPAIRS>'), update.lastIndexOf('</REPAIRS>'))
    expect(repairs).toContain('a turning point since the story (S5F1): The fires spread to 3.1 million hectares.; say where the development stands now')
    expect(r.next!.article.story[0]).toEqual({ text: 'Fires burned 3.1 million hectares.', factIds: ['S5F1'] })
  })

  it("offers no line code's copying check refuses: a long statement repeats its own fact's words", async () => {
    const long = 'Officials said the smoke closed schools across three provinces and kept thousands of children at home for a week.'
    const withLong = [...facts, fact('S5F3', long)]
    const fake = fakeDeps({
      ...defaults,
      update: repairing({ label: 'Story paragraph 2', text: 'Smoke closed 12 schools.', factIds: ['S5F2', 'S5F3'] }),
    })
    const r = await updateArticle(input({ pool: { sources, facts: withLong }, fresh: new Set(['S5F1', 'S5F2', 'S5F3']) }), fake.deps)
    const note = fake.calls.find(c => c.step === 'note')!.prompt
    expect(Object.values(offeredLines(note)).map(l => l.text)).toEqual([CORRECTION])
    expect(r.record.note).toMatchObject({ text: CORRECTION, fallback: false })
    expect(r.record.note!.problems.length).toBeGreaterThan(0)
    expect(r.record.note!.problems.every(p => /^not offered: "Officials said .*" repeats \d+ words in a row/.test(p))).toBe(true)

    // Only such lines: the fixed line, no call for the note
    const only = fakeDeps({
      ...defaults,
      judge: judging({ sections: [{ label: 'Story paragraph 2', verdict: 'substantially_different', factIds: ['S5F3'], reason: 'Wider.' }] }),
      update: repairing({ label: 'Story paragraph 2', text: 'Smoke closed 12 schools.', factIds: ['S5F3'] }),
    })
    const none = await updateArticle(input({ pool: { sources, facts: withLong }, fresh: new Set(['S5F3']) }), only.deps)
    expect(only.steps()).not.toContain('note')
    expect(none.record.note).toMatchObject({ fallback: true })
  })

  it('drops a line the fact check flags and serves the rest, and serves the fixed line only when none is left', async () => {
    const two = {
      ...defaults,
      judge: judging({
        sections: [
          { label: 'Story paragraph 1', verdict: 'substantially_different', factIds: ['S5F1'], reason: 'Now 3.1 million.' },
          { label: 'Story paragraph 2', verdict: 'substantially_different', factIds: ['S5F2'], reason: 'Twelve.' },
        ],
      }),
      update: repairing(
        { label: 'Story paragraph 1', text: 'Fires burned 3.1 million hectares.', factIds: ['S5F1'] },
        { label: 'Story paragraph 2', text: 'Smoke closed 12 schools.', factIds: ['S5F2'] },
      ),
      note: choosing(['L2', 'L1']),
    }
    const r = await updateArticle(input(), fakeDeps({ ...two, 'fact-check': checking(['Update note 2']) }).deps)
    expect(r.next!.note.text).toBe(`The education ministry put schools closed by smoke at 12. ${OTHER_DETAILS}`)
    expect(r.record.note).toMatchObject({ fallback: false, checked: 1, unsupported: 1, factIds: ['S5F2'] })
    expect(r.record.note!.lines!.map(l => [l.served, l.problems.map(p => p.kind)])).toEqual([
      [true, []],
      [false, ['fact']],
    ])

    const none = await updateArticle(input(), fakeDeps({ ...two, 'fact-check': checking(['Update note 1', 'Update note 2']) }).deps)
    expect(none.next!.note.text).toBe('Updated: Story paragraph 1 and Story paragraph 2 rewritten after new reporting from Agency.')
    expect(none.record.note).toMatchObject({ fallback: true, checked: 1, unsupported: 1 })
    expect(none.record.note!.lines!.every(l => !l.served)).toBe(true)

    // The model saying every change is named does not hold when a changed page section rests on no line served
    const one = await updateArticle(input(), fakeDeps({ ...two, note: choosing(['L1']) }).deps)
    expect(one.next!.note.text).toBe(`The agency put area burned in Sumatra at 3.1 million hectares. ${OTHER_DETAILS}`)
    const both = await updateArticle(input(), fakeDeps(two).deps)
    expect(both.next!.note.text).toBe(
      'The education ministry put schools closed by smoke at 12. The agency put area burned in Sumatra at 3.1 million hectares.',
    )
  })

  it("cites the note's sources under the ids the projection gives them where the version before gave a pool id to another source", async () => {
    const old = version()
    const elsewhere = { ...old.research.sources.find(s => s.id === 'S1')!, url: 'https://elsewhere.example/a', host: 'elsewhere.example' }
    const legacy = { ...old, research: { ...old.research, sources: old.research.sources.map(s => (s.id === 'S1' ? elsewhere : s)) } }
    const r = await updateArticle(input({ version: legacy }), fakeDeps(defaults).deps)
    expect(r.outcome).toBe('updated')
    // The pool's S1 is another source than the version's S1, so the note cites it as S6, and the frozen bullet keeps the old S1
    expect(r.next!.note.citations.map(c => c.sourceId)).toEqual(['S5', 'S6'])
    expect(r.next!.research.whyThisMatters[0]).toBe(legacy.research.whyThisMatters[0])
    const listed = new Map(r.next!.research.sources.map(s => [s.id, s.url]))
    expect(listed.get('S1')).toBe('https://elsewhere.example/a')
    expect(listed.get('S6')).toBe(sources.find(s => s.ref === 'S1')!.url)
  })

  it('rewrites a section citing a demoted fact even when the judge passes it, on a legacy version read from its citations', async () => {
    const legacy = version({ kind: 'legacy', article: null })
    const fake = fakeDeps({ ...defaults, judge: judging({ contradicted: [{ factId: 'S1F1', byFactIds: ['S5F2'], reason: 'Twelve, not forty.' }] }) })
    const r = await updateArticle(input({ version: legacy }), fake.deps)
    expect(r.outcome).toBe('updated')
    expect(r.record.judgments.find(j => j.label === 'Story paragraph 2')).toMatchObject({ verdict: null, outcome: 'demoted-fact', founding: ['S1F1'] })
    expect(r.next!.changes.map(c => c.section)).toEqual(['Story paragraph 2'])
  })

  it('leaves the article as it is when nothing is flagged, or a flag names no fact found since', async () => {
    const fake = fakeDeps({
      ...defaults,
      judge: judging({ sections: [{ label: 'Story paragraph 1', verdict: 'substantially_different', factIds: ['S0F1'], reason: 'From memory.' }] }),
    })
    const r = await updateArticle(input(), fake.deps)
    expect(r).toMatchObject({ outcome: 'unchanged', next: null, demoted: [] })
    expect(r.record.judgments.find(j => j.label === 'Story paragraph 1')!.outcome).toBe('unfounded')
    expect(fake.steps()).toEqual(['judge'])
  })

  it('asks no judge when the pass found no usable fact', async () => {
    const fake = fakeDeps(defaults)
    const rejected = facts.map(f => (f.ref.startsWith('S5') ? { ...f, verdict: 'rejected' as const } : f))
    const r = await updateArticle(input({ pool: { sources, facts: rejected } }), fake.deps)
    expect(r.outcome).toBe('unchanged')
    expect(fake.steps()).toEqual([])
  })

  it('drops a section that still fails after the rounds, recording it with no text after, and falls back to the fixed line without a note', async () => {
    const fake = fakeDeps({ ...defaults, 'fact-check': checking(['Story paragraph 2']), note: () => null })
    const r = await updateArticle(input(), fake.deps)
    expect(r.outcome).toBe('updated')
    expect(r.next!.article.story.map(p => p.text)).toEqual(['Fires burned 2.88 million hectares.'])
    expect(r.next!.changes).toEqual([
      { section: 'Story paragraph 2', from: 'Story paragraph 2', before: version().research.paragraphs[1]!.sentences[0], after: null },
    ])
    expect(r.next!.note).toEqual({
      text: 'Updated: Story paragraph 2 removed after new reporting from Agency.',
      citations: [{ sourceId: 'S1', sentence: 'Smoke closed 40 schools. (as reported)' }],
    })
    expect(r.record.note).toMatchObject({ fallback: true })
  })

  it('keeps the article and fails the update when a section it cannot do without still fails', async () => {
    const fake = fakeDeps({
      ...defaults,
      judge: judging({ sections: [{ label: 'Story paragraph 1', verdict: 'substantially_different', factIds: ['S5F1'], reason: 'Now 3.1 million.' }] }),
      update: repairing({ label: 'Story paragraph 1', text: 'Fires burned 3.1 million hectares.', factIds: ['S5F1'] }),
      'fact-check': checking(['Story paragraph 1']),
    })
    const r = await updateArticle(input(), fake.deps)
    expect(r).toMatchObject({ outcome: 'update_failed', next: null, record: { failedOn: 'Story paragraph 1' } })
    // The title, summary and blurb were taken up beside the opening paragraph
    const repairs = fake.calls.find(c => c.step === 'update')!.prompt
    expect(repairs.slice(repairs.lastIndexOf('<REPAIRS>'))).toContain('check it against the rewritten opening paragraph')
  })

  it('falls back to the fixed line when the model chooses no line it was offered, or there is none to offer', async () => {
    const FIXED = 'Updated: Story paragraph 2 rewritten after new reporting from Agency.'
    for (const note of [choosing([]), choosing(['L7'])]) {
      const fake = fakeDeps({ ...defaults, note })
      const r = await updateArticle(input(), fake.deps)
      expect(r.next!.note.text).toBe(FIXED)
      expect(r.record.note).toMatchObject({ fallback: true, problems: ['no line chosen'], checked: 0 })
      // No line served, so production's fact check never ran on one
      expect(fake.calls.filter(c => c.step === 'fact-check')).toHaveLength(1)
    }
    // A fact found since whose statement quotes words gives no line: no call
    const quoting = facts.map(f => (f.ref === 'S5F2' ? { ...f, structured: null, statement: 'Officials said “only 12” schools closed.' } : f))
    const fake = fakeDeps(defaults)
    const r = await updateArticle(input({ pool: { sources, facts: quoting } }), fake.deps)
    expect(r.record.note).toMatchObject({ text: FIXED, fallback: true, problems: ['no fact found since gives a line'] })
    expect(fake.steps()).not.toContain('note')
  })

  it('counts a note a copying check flagged, its line dropped', async () => {
    const copying: Answer = prompt => {
      const answer = checking()(prompt) as FactCheck
      if (!prompt.includes('label="Update note 1"')) return answer
      return { items: answer.items.map(i => ({ ...i, copiedSentence: 'S5F2' })) }
    }
    const r = await updateArticle(input(), fakeDeps({ ...defaults, 'fact-check': copying }).deps)
    expect(r.record.note).toMatchObject({ fallback: true, checked: 1, copied: 1, unsupported: 0 })
    expect(r.record.note!.lines![0]).toMatchObject({ served: false, problems: [{ kind: 'copying' }] })
  })

  it('takes a failed fact-check call on the note as a problem of every line, not a verdict that one is unsupported', async () => {
    const failingOnNote: Answer = prompt => (prompt.includes('label="Update note 1"') ? null : checking()(prompt))
    const failed = await updateArticle(input(), fakeDeps({ ...defaults, 'fact-check': failingOnNote }).deps)
    expect(failed.record.note).toMatchObject({ fallback: true, checked: 1, unsupported: 0 })
    expect(failed.record.note!.lines![0]!.problems).toEqual([{ problem: 'fact-check: error', kind: 'failed' }])
  })

  it('ends on the budget when a call is skipped, and as a technical failure when one fails', async () => {
    for (const over of [{ judge: () => SKIP }, { update: () => SKIP }, { 'fact-check': () => SKIP }]) {
      const r = await updateArticle(input(), fakeDeps({ ...defaults, ...over }).deps)
      expect(r.outcome, Object.keys(over)[0]).toBe('budget')
      expect(r.next).toBeNull()
    }
    for (const over of [{ judge: () => null }, { 'fact-check': () => null }]) {
      const r = await updateArticle(input(), { ...fakeDeps({ ...defaults, ...over }).deps, transient: () => true })
      // The metered call that answered with the failure says whether it may pass
      expect(r, Object.keys(over)[0]).toMatchObject({ outcome: 'technical', record: { error: `${Object.keys(over)[0]}: error` } })
      expect(r.transient).toBeUndefined()
    }
  })

  it('ends as a technical failure when the rewrite or its checks throw, stored by name and saying whether it may pass', async () => {
    const timeout = Object.assign(new Error('timed out reading https://example.com/?q=secret'), { name: 'TimeoutError' })
    for (const step of ['update', 'fact-check'] as const) {
      for (const transient of [true, false]) {
        const fake = fakeDeps({
          ...defaults,
          [step]: () => {
            throw timeout
          },
        })
        const r = await updateArticle(input(), { ...fake.deps, transient: err => err === timeout && transient })
        expect(r, `${step}, transient ${transient}`).toMatchObject({
          outcome: 'technical',
          next: null,
          transient,
          record: { error: 'unexpected error (TimeoutError)' },
        })
      }
    }
  })
})
