import { describe, expect, it } from 'vitest'
import { buildResearchedStory } from '../../../services/researchedStory.js'
import { researchView, type Article, type ArticleVersionData, type PoolFact, type PoolSource } from '../../../services/researchPool.js'
import type { UpdateResult } from '../../../services/researchPassLater.js'
import { fakeEvalContext } from '../../../test/fakeEvalContext.js'
import { LABEL_DEVELOPMENTS } from './developmentHalves.js'
import type { KeyFile } from './keyFiles.js'
import { noteJudgeInput, runUpdateStep, type UpdateSource, type UpdateStepOptions } from './update.js'
import type { UpdateFixture, UpdateStory } from './updateFixtures.js'

const source: PoolSource = {
  id: 'src-S1',
  ref: 'S1',
  origin: 'search',
  earlierStoryId: null,
  url: 'https://news.example/S1',
  outlet: 'News',
  title: 'Floods',
  date: '2026-10-01',
  kind: 'news-report',
  country: '',
  relation: 'same-development',
  favicon: null,
  usedRawContent: false,
  voices: [],
  optOutChecked: false,
  firstPassId: null,
}

const fact = (ref: string, statement: string): PoolFact => ({
  id: `fact-${ref}`,
  ref,
  sourceRef: 'S1',
  reusedFromId: null,
  supportingSentence: statement,
  passage: null,
  supportFound: true,
  statement,
  measures: ref === 'S1F2' ? 'people displaced' : '',
  slot: null,
  structured: null,
  extractedBy: { model: 'm', promptVersion: 'legacy' },
  verdict: 'unjudged',
  verdictProblem: null,
  checkedBy: null,
  status: 'unreviewed',
  firstPassId: null,
  drop: null,
})

const pool = { sources: [source], facts: [fact('S1F1', 'Floods hit the valley.'), fact('S1F2', 'Floods displaced 4,000 people.')] }

const article: Article = {
  titleLabel: 'Floods',
  title: 'Floods hit the valley',
  story: [
    { text: 'Floods hit the valley.', factIds: ['S1F1'] },
    { text: 'Floods displaced 4,000 people.', factIds: ['S1F2'] },
  ],
  whyThisMatters: [{ text: 'The valley is home to many.', factIds: ['S1F1'] }],
  caveats: [{ text: 'Counts are early.', factIds: [] }],
  summary: 'Floods hit the valley.',
  quote: '',
  quoteAttribution: '',
  quoteSourceId: '',
  marketingBlurb: 'Floods in the valley.',
}

const version: ArticleVersionData = {
  id: null,
  number: 1,
  kind: 'legacy',
  status: 'current',
  passId: null,
  title: article.title,
  titleLabel: article.titleLabel,
  summary: article.summary,
  marketingBlurb: article.marketingBlurb,
  quote: null,
  quoteAttribution: null,
  relevanceReasons: null,
  antifactors: null,
  emotionTag: null,
  research: buildResearchedStory({ draft: article, ...researchView(pool) }),
  article: null,
  changes: [],
  note: null,
}

const keyFile: KeyFile = {
  file: 'floods.json',
  errors: [],
  key: {
    schemaVersion: 1,
    id: 'floods',
    title: 'Valley floods',
    charter: { in: 'The valley floods.', out: [], endEvent: 'Waters recede.' },
    figures: [],
    entries: [
      {
        slug: 'floods-a',
        date: '2026-10-01',
        title: 'Floods hit the valley',
        join: 'must',
        role: 'routine',
        kind: null,
        values: [],
        statuses: [],
        why: 'belongs',
      },
    ],
    nearMisses: [{ slug: 'drought-north', date: '2026-10-02', title: 'Drought hits the north', why: 'Other disaster.' }],
    notes: '',
  },
}

const story: UpdateStory = { slug: 'floods-a', storyDay: '2026-10-01', version, pool }

const items = (prompt: string) => [...prompt.matchAll(/<ITEM number="(\d+)" label="([^"]+)">/g)].map(m => ({ number: Number(m[1]), label: m[2]! }))

/** The judge flags the planted correction alone; the rewrite, checks, note and note judge all pass. */
function answer(schemaName: string, prompt: string): unknown {
  if (schemaName.startsWith('pass-judge')) {
    if (prompt.includes('Drought')) return { sections: [], contradicted: [] }
    return {
      sections: [{ label: 'Story paragraph 2', verdict: 'wrong', factIds: ['S2F1'], reason: 'The wire puts it at 6,000.' }],
      contradicted: [{ factId: 'S1F2', byFactIds: ['S2F1'], reason: 'Six thousand, not four.' }],
    }
  }
  if (schemaName.startsWith('pass-update')) {
    return {
      items: [{ label: 'Story paragraph 2', text: 'The floods displaced 6,000 people.', factIds: ['S2F1'] }],
      quote: '',
      quoteAttribution: '',
      quoteSourceId: '',
    }
  }
  if (schemaName.startsWith('research-fact-check')) {
    return { items: items(prompt).map(i => ({ number: i.number, supported: true, problem: '', key: false, copiedSentence: '', followsSource: '' })) }
  }
  if (schemaName.startsWith('pass-note')) return { lines: ['L1'], namesEveryChange: true }
  // Production's structure step on the facts the case added: a figure, credited to nobody, with an as-of the fixture overrides
  if (schemaName.includes('structure')) {
    return {
      facts: [...prompt.matchAll(/<FACT id="([^"]+)"/g)].map(m => ({
        id: m[1],
        value: 6000,
        valueHigh: 6000,
        unit: 'people',
        approx: 'exact',
        provisional: false,
        counted: 'people displaced by the floods',
        place: '',
        asOf: '2026-12-31',
        credited: '',
        creditedKind: 'none',
        validity: 'fast',
      })),
    }
  }
  if (schemaName.startsWith('overview-update-note')) return { accurate: true, complete: true, problem: '' }
  return null
}

const legacy: UpdateSource = { kind: 'legacy', stories: async slugs => new Map(slugs.map(s => [s, s === 'floods-a' ? story : null])) }

/** The key with two more must entries, after floods-a's: routine, so they give floods-a no key case. */
const threeFile: KeyFile = {
  ...keyFile,
  key: {
    ...keyFile.key!,
    entries: [
      ...keyFile.key!.entries,
      { ...keyFile.key!.entries[0]!, slug: 'floods-b', date: '2026-10-03', title: 'Rain goes on' },
      { ...keyFile.key!.entries[0]!, slug: 'floods-c', date: '2026-10-04', title: 'Rain stops' },
    ],
  },
}

const options = (over: Partial<UpdateStepOptions> = {}): UpdateStepOptions => ({
  ctx: fakeEvalContext(answer),
  files: [keyFile],
  half: 'all',
  source: legacy,
  canCall: true,
  dryRun: false,
  repeat: 1,
  concurrency: 2,
  budgetUsd: 5,
  ...over,
})

describe('runUpdateStep', () => {
  it('estimates on a dry run without a call', async () => {
    const ctx = fakeEvalContext(answer)
    const { report, runs } = await runUpdateStep(options({ ctx, dryRun: true, repeat: 2 }))
    expect(report).toMatchObject({
      keys: 1,
      stories: 1,
      cases: { key: 0, 'wrong-number': 1, 'wrong-year': 0, benign: 1 },
      source: { kind: 'legacy' },
      ceiling: false,
    })
    expect(report.deskUsd).toBeCloseTo(2 * 2 * 0.12)
    expect(runs).toEqual([])
    expect(ctx.calls).toEqual([])
  })

  it('reads no label key: its stories are only there to say what a story is for the linking evals', async () => {
    const [label] = LABEL_DEVELOPMENTS
    const labelFile: KeyFile = {
      file: `${label}.json`,
      errors: [],
      key: { ...keyFile.key!, id: label!, entries: keyFile.key!.entries.map(e => ({ ...e, slug: 'label-a' })) },
    }
    const { report } = await runUpdateStep(options({ files: [keyFile, labelFile], dryRun: true }))
    expect(report).toMatchObject({ keys: 1, stories: 1 })
    expect(report.left.map(l => l.what)).not.toContain('label-a')
  })

  it("runs production's article step on each case and judges each served note", async () => {
    const ctx = fakeEvalContext(answer)
    const { report, runs } = await runUpdateStep(options({ ctx }))
    expect(runs.map(r => [r.fixture.id, r.result.outcome])).toEqual([
      ['floods-a:wrong-number', 'updated'],
      ['floods-a:benign', 'unchanged'],
    ])
    expect(runs[0]!.result.demoted.map(d => d.ref)).toEqual(['S1F2'])
    expect(runs[0]!.note).toEqual({ accurate: true, complete: true, problem: '' })
    expect(ctx.calls.filter(c => c.schemaName.startsWith('overview-update-note'))).toHaveLength(1)
    expect(report.score.bars.filter(b => b.met === false)).toEqual([])
    expect(report.judge).toMatchObject({ stopped: null, estimate: { calls: 1 } })
    // The note judge reads the change, the facts it rests on, each with its source words, and the note
    const judged = ctx.calls.find(c => c.schemaName.startsWith('overview-update-note'))!.prompt
    expect(judged).toContain('Floods displaced 4,000 people.')
    expect(judged).toContain('<FACT id="S1F2" outlet="News" date="2026-10-01" contradicted="true">')
    // The note: code's line from the added fact as production's structure step read it, its as-of the fixture's (none)
    expect(runs[0]!.result.record.note?.text).toBe('Bayline Press put people displaced by the floods at 6,000.')
    expect(runs[0]!.result.record.calls.map(c => c.step)).toEqual(['judge', 'update', 'note'])
    expect(ctx.calls.filter(c => c.schemaName.includes('structure'))).toHaveLength(2)
    // The facts the note cites, as its record gives them
    expect(runs[0]!.noteFacts).toEqual(['S2F1'])
    expect(judged).toContain('<FACT id="S2F1" outlet="Bayline Press" date="2026-10-03" cited="true">Floods displaced 6,000 people, as of October 1, 2026.')
    expect(judged).toContain('<SENTENCE>Floods displaced 6,000 people, as of October 1, 2026.</SENTENCE>')
  })

  it('knows the facts a served note cites when code added the fixed sentence after it', async () => {
    const leavesOut = (schemaName: string, prompt: string): unknown =>
      schemaName.startsWith('pass-note') ? { ...(answer(schemaName, prompt) as object), namesEveryChange: false } : answer(schemaName, prompt)
    const ctx = fakeEvalContext(leavesOut)
    const { runs } = await runUpdateStep(options({ ctx }))
    expect(runs[0]!.result.record.note?.text).toMatch(/brought up to date\.$/)
    expect(runs[0]!.noteFacts).toEqual(['S2F1'])
  })

  it('leaves the notes unjudged when the judge cannot call, and runs k ≥ 2 under their own keys', async () => {
    const ctx = fakeEvalContext(answer)
    const { report, runs } = await runUpdateStep(options({ ctx, canCall: false, repeat: 2 }))
    expect(report.judge?.stopped).toBe('2 uncached calls and OPENAI_API_KEY is missing')
    expect(runs.every(r => r.note === null)).toBe(true)
    expect(ctx.calls.some(c => c.schemaName.startsWith('pass-judge') && c.schemaName.endsWith('~run2'))).toBe(true)
    expect(report.score.runs).toHaveLength(2)
  })
})

describe('the note lines the fact check found unsupported', () => {
  it('lists each from the record, a dropped one marked, and counts no served note unsupported', async () => {
    const flagsNote = (schemaName: string, prompt: string): unknown => {
      if (!schemaName.startsWith('research-fact-check') || !prompt.includes('label="Update note 1"')) return answer(schemaName, prompt)
      return {
        items: items(prompt).map(i => ({ number: i.number, supported: false, problem: 'No such count.', key: false, copiedSentence: '', followsSource: '' })),
      }
    }
    const { report, runs } = await runUpdateStep(options({ ctx: fakeEvalContext(flagsNote) }))
    expect(runs[0]!.unsupported).toEqual([
      { text: 'Bayline Press put people displaced by the floods at 6,000. (dropped)', problem: expect.stringContaining('No such count.') },
    ])
    expect(runs[0]!.result.record.note).toMatchObject({ fallback: true })
    expect(report.score.runs[0]!.notes).toMatchObject({ unsupported: 0, flagged: 1, lines: { written: 1, dropped: 1, droppedUnsupported: 1 } })
  })
})

describe('noteJudgeInput', () => {
  const wire: PoolSource = { ...source, id: null, ref: 'S2', outlet: 'Wire report', date: '2026-10-03' }
  const planted: PoolFact = {
    ...fact('S2F1', 'Floods displaced 6,000 people, as of October 1, 2026.'),
    sourceRef: 'S2',
    supportingSentence: 'Some 6,000 fled.',
  }
  const withPlant = { sources: [source, wire], facts: [...pool.facts, planted] }
  const fixture: UpdateFixture = {
    id: 'floods-a:wrong-number',
    slug: 'floods-a',
    kind: 'wrong-number',
    input: { storyDay: '2026-10-01', version, pool: withPlant, fresh: new Set(['S2F1']) },
    expected: { sections: [], facts: [], free: [], demote: ['S1F2'], strict: true },
    unplaced: [],
    stated: [],
  }
  // The paragraph citing the demoted fact was dropped: nothing after the change cites the fact that contradicted it
  const next: Article = { ...article, story: [article.story[0]!] }
  const result = (note: { text: string; fallback: boolean }): UpdateResult => ({
    outcome: 'updated',
    demoted: [{ ref: 'S1F2', contradictedBy: ['S2F1'], reason: 'Six thousand, not four.' }],
    next: {
      article: next,
      research: buildResearchedStory({ draft: next, ...researchView(withPlant) }),
      changes: [{ section: 'Story paragraph 2', from: 'Story paragraph 2', before: { text: 'Floods displaced 4,000 people.', citations: [] }, after: null }],
      note: { text: note.text, citations: [] },
    },
    record: {
      calls: [],
      judgments: [{ label: 'Story paragraph 2', verdict: 'wrong', factIds: ['S2F1'], reason: 'r', outcome: 'demoted-fact', founding: ['S1F2'] }],
      demoted: [{ ref: 'S1F2', contradictedBy: ['S2F1'], reason: 'Six thousand, not four.' }],
      superseded: [],
      checks: [],
      problems: [],
      failedOn: null,
      note: { ...note, problems: [], checked: 1, copied: 0, unsupported: 0 },
      error: null,
    },
  })

  it('gives the judge the facts that contradicted a demoted one, each with its source words', () => {
    const input = noteJudgeInput({
      fixture,
      run: 1,
      result: result({ text: 'Updated: Story paragraph 2 removed after new reporting from Wire report.', fallback: true }),
      note: null,
    })!
    expect(input.facts).toEqual([
      {
        id: 'S1F2',
        statement: 'Floods displaced 4,000 people.',
        sentence: 'Floods displaced 4,000 people.',
        outlet: 'News',
        date: '2026-10-01',
        contradicted: true,
        cited: false,
      },
      { id: 'S2F1', statement: planted.statement, sentence: 'Some 6,000 fled.', outlet: 'Wire report', date: '2026-10-03', contradicted: false, cited: false },
    ])
  })

  it('marks the facts the note cites, as its call answered', () => {
    const r = { fixture, run: 1, result: result({ text: 'A wire report put the count at 6,000.', fallback: false }), note: null, noteFacts: ['S2F1'] }
    expect(
      noteJudgeInput(r)!
        .facts.filter(f => f.cited)
        .map(f => f.id),
    ).toEqual(['S2F1'])
  })
})

describe("runUpdateStep on the pass-pool step's first passes", () => {
  const pooled = (stories: ReadonlyMap<string, UpdateStory | null> | null, slugs: readonly string[] = ['floods-a']): UpdateSource => ({
    kind: 'pool',
    slugs,
    stories,
  })

  it('runs the same cases as from the legacy import, and says how many of the must entries its passes cover', async () => {
    const ctx = fakeEvalContext(answer)
    const { report, runs } = await runUpdateStep(options({ ctx, source: pooled(new Map([['floods-a', story]]), ['floods-a', 'not-a-must-entry']) }))
    expect(runs.map(r => [r.fixture.id, r.result.outcome])).toEqual([
      ['floods-a:wrong-number', 'updated'],
      ['floods-a:benign', 'unchanged'],
    ])
    expect(report).toMatchObject({ stories: 1, source: { kind: 'pool', covered: 1, mustEntries: 1 }, ceiling: false })
  })

  it("leaves out silently the must entries its passes did not research, and names an in-scope story without a version by the pool's own reason", async () => {
    const files = [threeFile]
    const { report } = await runUpdateStep(options({ files, dryRun: true, source: pooled(new Map([['floods-a', story]]), ['floods-a', 'floods-b']) }))
    expect(report.left.map(l => l.what)).toEqual(['floods-b'])
    expect(report).toMatchObject({ stories: 1, source: { kind: 'pool', covered: 2, mustEntries: 3 } })
    // The legacy import leaves floods-b out for a reason of its own
    const { report: fromLegacy } = await runUpdateStep(options({ files, dryRun: true }))
    expect(report.left[0]!.reason).not.toBe(fromLegacy.left.find(l => l.what === 'floods-b')!.reason)
  })

  it("estimates a dry run before the passes ran at the cases' ceiling, without a call", async () => {
    const ctx = fakeEvalContext(answer)
    const { report, runs } = await runUpdateStep(options({ ctx, files: [threeFile], dryRun: true, repeat: 2, source: pooled(null, ['floods-a', 'floods-b']) }))
    expect(report).toMatchObject({
      stories: 2,
      cases: { key: 0, 'wrong-number': 2, 'wrong-year': 2, benign: 2 },
      unplaced: 0,
      ceiling: true,
      left: [],
      source: { kind: 'pool', covered: 2, mustEntries: 3 },
    })
    expect(report.deskUsd).toBeCloseTo(6 * 2 * 0.12)
    expect(runs).toEqual([])
    expect(ctx.calls).toEqual([])
  })

  it('refuses to run before the passes ran', async () => {
    const ctx = fakeEvalContext(answer)
    await expect(runUpdateStep(options({ ctx, source: pooled(null) }))).rejects.toThrow()
    expect(ctx.calls).toEqual([])
  })

  it("builds the cases from a first pass's own article", async () => {
    // No projection to fall back on: the cited facts come only from the version's article
    const first: ArticleVersionData = {
      ...version,
      kind: 'first',
      passId: 'pass-1',
      research: { paragraphs: [], whyThisMatters: [], caveats: [], quoteSourceId: null, sources: [] },
      article,
    }
    const supported = { ...pool, facts: pool.facts.map(f => ({ ...f, verdict: 'supported' as const })) }
    const { report } = await runUpdateStep(options({ dryRun: true, source: pooled(new Map([['floods-a', { ...story, version: first, pool: supported }]])) }))
    expect(report).toMatchObject({ stories: 1, cases: { key: 0, 'wrong-number': 1, 'wrong-year': 0, benign: 1 } })
  })
})
