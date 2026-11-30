import { describe, expect, it } from 'vitest'
import { buildResearchedStory } from '../../../services/researchedStory.js'
import type { CheckPass } from '../../../services/researchPipeline.js'
import type { UpdateRecord, UpdateResult } from '../../../services/researchPassLater.js'
import type { SectionJudgment } from '../../../services/researchPassUpdate.js'
import { researchView, type Article, type ArticleVersionData, type PoolFact, type PoolSource } from '../../../services/researchPool.js'
import type { UpdateExpected, UpdateFixture } from './updateFixtures.js'
import { bootstrapShare, scoreUpdates, storyIntervals, storyRows, type NoteVerdict, type UpdateRun } from './updateScore.js'

const source = (ref: string): PoolSource => ({
  id: null,
  ref,
  origin: 'search',
  earlierStoryId: null,
  url: `https://news.example/${ref}`,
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
})

const fact = (ref: string, statement: string): PoolFact => ({
  id: null,
  ref,
  sourceRef: ref.replace(/F\d+$/, ''),
  reusedFromId: null,
  supportingSentence: statement,
  passage: null,
  supportFound: true,
  statement,
  measures: '',
  slot: null,
  structured: null,
  extractedBy: { model: 'm', promptVersion: 'v' },
  verdict: 'supported',
  verdictProblem: null,
  checkedBy: null,
  status: 'unreviewed',
  firstPassId: null,
  drop: null,
})

const pool = {
  sources: [source('S1'), source('S2')],
  facts: [fact('S1F1', 'Floods displaced 4,000.'), fact('S1F2', 'Tents arrived.'), fact('S2F1', 'Floods displaced 6,000.')],
}

const article: Article = {
  titleLabel: 'Floods',
  title: 'Floods hit the valley',
  story: [
    { text: 'Floods displaced 4,000.', factIds: ['S1F1'] },
    { text: 'Tents arrived.', factIds: ['S1F2'] },
  ],
  whyThisMatters: [],
  caveats: [],
  summary: 'Floods displaced thousands.',
  quote: '',
  quoteAttribution: '',
  quoteSourceId: '',
  marketingBlurb: 'Floods in the valley.',
}

const research = buildResearchedStory({ draft: article, ...researchView(pool) })

const version: ArticleVersionData = {
  id: 'v1',
  number: 1,
  kind: 'first',
  status: 'current',
  passId: 'p1',
  title: article.title,
  titleLabel: article.titleLabel,
  summary: article.summary,
  marketingBlurb: article.marketingBlurb,
  quote: null,
  quoteAttribution: null,
  relevanceReasons: null,
  antifactors: null,
  emotionTag: null,
  research,
  article,
  changes: [],
  note: null,
}

const strict = (over: Partial<UpdateExpected> = {}): UpdateExpected => ({ sections: [], facts: [], free: [], demote: [], strict: true, ...over })

const fixture = (kind: UpdateFixture['kind'], expected: UpdateExpected): UpdateFixture => ({
  id: `floods:${kind}`,
  slug: 'floods',
  kind,
  input: { storyDay: '2026-10-01', version, pool, fresh: new Set(['S2F1']) },
  expected,
  unplaced: [],
})

const judgment = (label: string, outcome: SectionJudgment['outcome'], founding: string[] = []): SectionJudgment => ({
  label,
  verdict: outcome === 'unchanged' ? 'unchanged' : 'wrong',
  factIds: founding,
  reason: `${label} ${outcome}`,
  outcome,
  founding,
})

const record = (over: Partial<UpdateRecord> = {}): UpdateRecord => ({
  calls: [],
  judgments: [],
  demoted: [],
  superseded: [],
  checks: [],
  problems: [],
  failedOn: null,
  note: null,
  error: null,
  ...over,
})

/** The opening paragraph rewritten on S2F1; the second kept as readers saw it, the very object. */
function updated(over: { second?: unknown; note?: UpdateRecord['note']; checks?: CheckPass[] } = {}): UpdateResult {
  const nextArticle: Article = { ...article, story: [{ text: 'Floods displaced 6,000.', factIds: ['S2F1'] }, article.story[1]!] }
  const built = buildResearchedStory({ draft: nextArticle, ...researchView(pool) })
  const paragraphs = [built.paragraphs[0]!, (over.second ?? research.paragraphs[1]!) as (typeof research.paragraphs)[number]]
  return {
    outcome: 'updated',
    demoted: [{ ref: 'S1F1', contradictedBy: ['S2F1'], reason: 'Six, not four.' }],
    next: {
      article: nextArticle,
      research: { ...built, paragraphs },
      changes: [
        { section: 'Story paragraph 1', from: 'Story paragraph 1', before: research.paragraphs[0]!.sentences[0]!, after: built.paragraphs[0]!.sentences[0]! },
      ],
      note: { text: 'Updated: the count is now 6,000.', citations: [] },
    },
    record: record({
      judgments: [judgment('Story paragraph 1', 'demoted-fact', ['S1F1']), judgment('Story paragraph 2', 'unchanged'), judgment('Title', 'follows-opening')],
      demoted: [{ ref: 'S1F1', contradictedBy: ['S2F1'], reason: 'Six, not four.' }],
      note: over.note === undefined ? { text: 'The count is now 6,000.', fallback: false, problems: [], checked: 1, copied: 0, unsupported: 0 } : over.note,
      checks: over.checks ?? [],
    }),
  }
}

const unchanged = (judgments: SectionJudgment[] = [], demoted: UpdateResult['demoted'] = []): UpdateResult => ({
  outcome: 'unchanged',
  demoted,
  next: null,
  record: record({ judgments, demoted }),
})

const good: NoteVerdict = { accurate: true, complete: true, problem: '' }
const run = (f: UpdateFixture, result: UpdateResult, note: NoteVerdict | null = null, n = 1): UpdateRun => ({ fixture: f, run: n, result, note })
const bar = (score: ReturnType<typeof scoreUpdates>, name: string) => score.bars.find(b => b.name === name)!

describe('scoreUpdates', () => {
  const planted = fixture('wrong-number', strict({ sections: [{ label: 'Story paragraph 1', why: 'S1F1 corrected' }], demote: ['S1F1'] }))

  it('scores a planted correction caught, demoted, kept byte for byte elsewhere and noted well', () => {
    const s = scoreUpdates([run(planted, updated(), good)])
    expect(s.bars.map(b => [b.name, b.value, b.met])).toEqual([
      ['flagged', 1, true],
      ['false-rewrites', 0, true],
      ['identical', 1, true],
      ['demoted', 1, true],
      ['false-demotions', 0, true],
      ['notes', 1, true],
      ['unsupported', 0, true],
      ['copying', 0, true],
    ])
    expect(s.runs[0]!.outcomes.updated).toBe(1)
  })

  it('fails the identity bar when a section no change names differs by a byte', () => {
    const second = { sentences: [{ ...research.paragraphs[1]!.sentences[0]!, text: 'Tents arrived!' }] }
    const s = scoreUpdates([run(planted, updated({ second }), good)])
    // Of the title, the second paragraph, the summary and the blurb, one differs
    expect(bar(s, 'identical')).toMatchObject({ value: 0.75, met: false })
  })

  it('reads the sections no change names by where they were, so a rewrite after a dropped section is not counted as one kept', () => {
    // The opening paragraph dropped, the second rewritten into its place: both changes are named "Story paragraph 1" now
    const nextArticle: Article = { ...article, story: [{ text: 'Floods displaced 6,000.', factIds: ['S2F1'] }] }
    const built = buildResearchedStory({ draft: nextArticle, ...researchView(pool) })
    const result = updated()
    result.next = {
      ...result.next!,
      article: nextArticle,
      research: built,
      changes: [
        { section: 'Story paragraph 1', from: 'Story paragraph 1', before: research.paragraphs[0]!.sentences[0]!, after: null },
        { section: 'Story paragraph 1', from: 'Story paragraph 2', before: research.paragraphs[1]!.sentences[0]!, after: built.paragraphs[0]!.sentences[0]! },
      ],
    }
    const s = scoreUpdates([run(planted, result, good)])
    // The title, the summary and the blurb, each as before
    expect(s.runs[0]!.identical).toEqual({ hit: 3, of: 3, share: 1 })
  })

  it('counts a missed change, a false rewrite in a strict case only, and a false demotion, and lists each', () => {
    const benign = fixture('benign', strict())
    const turning = fixture('key', {
      sections: [],
      facts: [{ ref: 'S2F1', why: 'response: relief camps', supersededBy: [] }],
      free: [],
      demote: [],
      strict: false,
    })
    const s = scoreUpdates([
      run(planted, unchanged([judgment('Story paragraph 1', 'unfounded')])),
      run(
        benign,
        unchanged(
          [judgment('Story paragraph 1', 'rewrite', ['S2F1']), judgment('Story paragraph 2', 'unchanged')],
          [{ ref: 'S1F2', contradictedBy: ['S2F1'], reason: 'r' }],
        ),
      ),
      run(turning, unchanged([judgment('Story paragraph 2', 'rewrite', ['S2F1']), judgment('Story paragraph 1', 'rewrite', ['S2F1'])])),
    ])
    const r = s.runs[0]!
    expect(r.flagged).toEqual({ hit: 1, of: 2, share: 0.5 })
    // The benign case's two sections; the planted case judged only its expected one, and the turning point's case is not strict
    expect(r.falseRewrites).toEqual({ hit: 1, of: 2, share: 0.5 })
    expect(r.demoted).toEqual({ hit: 0, of: 1, share: 0 })
    expect(r.falseDemotions).toEqual({ hit: 1, of: 3, share: 1 / 3 })
    // Each with what the judge made of it: the section's outcome and reason
    expect(s.listed.missed).toEqual([
      { id: 'floods:wrong-number', run: 1, what: 'Story paragraph 1', why: 'S1F1 corrected', seen: 'unfounded: Story paragraph 1 unfounded' },
    ])
    expect(s.listed.falseRewrites.map(f => [f.id, f.label])).toEqual([['floods:benign', 'Story paragraph 1']])
    expect(s.listed.falseDemotions.map(f => [f.id, f.ref])).toEqual([['floods:benign', 'S1F2']])
  })

  it('counts a turning point met by a rewrite resting on it or on a newer fact of its window, and says which', () => {
    const key = fixture('key', {
      sections: [],
      facts: [
        { ref: 'S2F1', why: 'response: relief camps', supersededBy: ['S3F1'] },
        { ref: 'S2F2', why: 'decision: evacuation lifted', supersededBy: [], sameReport: ['S4F1'] },
        { ref: 'S2F3', why: 'setback: levee breaks', supersededBy: [] },
      ],
      free: [],
      demote: [],
      strict: false,
    })
    const s = scoreUpdates([
      run(
        key,
        unchanged([
          judgment('Story paragraph 1', 'rewrite', ['S3F1']),
          judgment('Story paragraph 2', 'rewrite', ['S2F3']),
          judgment('Story paragraph 3', 'rewrite', ['S4F1']),
        ]),
      ),
    ])
    const r = s.runs[0]!
    // A rewrite on the turning point's own report's figures meets it (the owner, 2026-11-30), and the bar's old measure is kept apart
    expect(r.flagged).toEqual({ hit: 3, of: 3, share: 1 })
    expect(r.turning).toEqual({ of: 3, own: 1, newer: 1, report: 1 })
    expect(r.flaggedWithoutReport).toEqual({ hit: 2, of: 3, share: 2 / 3 })
    expect(s.listed.missed).toEqual([])
    // A missed turning point says what the rewrites rest on instead, or that none was made
    const other = scoreUpdates([run(key, unchanged([judgment('Story paragraph 1', 'rewrite', ['S3F1'])]))])
    expect(other.listed.missed.map(m => m.what)).toEqual(['S2F2', 'S2F3'])
    expect(other.listed.missed[0]!.seen).toBe('rewrites rest on S3F1')
    const none = scoreUpdates([run(key, unchanged([judgment('Story paragraph 1', 'unchanged')]))])
    expect(none.listed.missed[0]!.seen).toBe('no section rewritten')
  })

  it('never counts a section a planted fact frees as a false rewrite: code rewrites it once the fact is demoted', () => {
    const freed = fixture(
      'wrong-number',
      strict({ sections: [{ label: 'Story paragraph 1', why: 'S1F1 corrected' }], free: ['Story paragraph 2'], demote: ['S1F1'] }),
    )
    const result = unchanged(
      [judgment('Story paragraph 1', 'demoted-fact', ['S1F1']), judgment('Story paragraph 2', 'demoted-fact', ['S1F1'])],
      [{ ref: 'S1F1', contradictedBy: ['S2F1'], reason: 'r' }],
    )
    expect(scoreUpdates([run(freed, result)]).runs[0]!.falseRewrites).toEqual({ hit: 0, of: 0, share: null })
    expect(scoreUpdates([run({ ...freed, expected: { ...freed.expected, free: [] } }, result)]).runs[0]!.falseRewrites).toEqual({ hit: 1, of: 1, share: 1 })
  })

  it('judges a fixed line on its accuracy alone: its wording names the sections by design, never what changed in them', () => {
    const fixed = updated({
      note: {
        text: 'Updated: Story paragraph 1 rewritten after new reporting from News.',
        fallback: true,
        problems: ['p'],
        checked: 1,
        copied: 0,
        unsupported: 0,
      },
    })
    const s = scoreUpdates([
      run(planted, fixed, { accurate: true, complete: false, problem: 'Says nothing of what changed.' }),
      run(planted, fixed, { accurate: false, complete: true, problem: 'No such outlet.' }),
      run(planted, updated(), { accurate: true, complete: false, problem: 'Says nothing of why.' }),
    ])
    expect(s.runs[0]!.notes).toMatchObject({ hit: 1, of: 3 })
    expect(s.listed.notes.map(n => n.problem)).toEqual(['No such outlet.', 'Says nothing of why.'])
  })

  it('reads the notes: the judged share, the fixed lines, every written note the fact check found unsupported, and copying against the paragraphs', () => {
    const check = (copying: boolean): CheckPass => ({
      problems: copying ? [{ label: 'Story paragraph 1', text: 't', problem: 'repeats', kind: 'copying', by: 'code' }] : [],
      longestRuns: [],
      unjudged: [],
      numberHints: [],
      rechecked: ['Story paragraph 1', 'Title'],
    })
    const s = scoreUpdates([
      run(planted, updated({ checks: [check(true)] }), { accurate: true, complete: false, problem: 'Says nothing of why.' }),
      run(
        planted,
        updated({
          note: { text: 'Updated: Story paragraph 1 rewritten.', fallback: true, problems: ['p'], checked: 2, copied: 2, unsupported: 0 },
          checks: [check(false)],
        }),
      ),
      // Served after a repair round replaced a note the fact check found unsupported
      run(planted, updated({ note: { text: 'Better.', fallback: false, problems: [], checked: 2, copied: 0, unsupported: 1 } }), good),
    ])
    const r = s.runs[0]!
    // Records stored before the lines: the bar reads every note written, as it did then
    expect(r.notes).toEqual({
      hit: 1,
      of: 2,
      share: 0.5,
      served: 3,
      fallback: { hit: 1, of: 3, share: 1 / 3 },
      written: 5,
      unsupported: 1,
      flagged: 1,
      lines: { written: 0, dropped: 0, droppedUnsupported: 0 },
    })
    expect(r.copying).toEqual({ notes: { hit: 2, of: 5, share: 0.4 }, paragraphs: { hit: 1, of: 2, share: 0.5 } })
    expect(bar(s, 'unsupported')).toMatchObject({ value: 1, met: false })
    expect(bar(s, 'copying').value).toBeCloseTo(-0.1, 10)
    expect(bar(s, 'copying').met).toBe(true)
    expect(s.listed.notes).toEqual([{ id: 'floods:wrong-number', run: 1, note: 'The count is now 6,000.', problem: 'Says nothing of why.' }])
  })

  it('lists each note the fact check found unsupported with its problem, and each planted contradiction left standing with both facts', () => {
    const missed = fixture('wrong-number', strict({ sections: [{ label: 'Story paragraph 1', why: 'S1F1 corrected' }], demote: ['S1F1'] }))
    const s = scoreUpdates([
      {
        ...run(missed, unchanged([judgment('Story paragraph 1', 'rewrite', ['S2F1'])])),
        unsupported: [{ text: 'The count was 6,000 on May 2.', problem: 'No date given.' }],
      },
    ])
    expect(s.listed.unsupported).toEqual([{ id: 'floods:wrong-number', run: 1, note: 'The count was 6,000 on May 2.', problem: 'No date given.' }])
    expect(s.listed.undemoted).toEqual([
      {
        id: 'floods:wrong-number',
        run: 1,
        ref: 'S1F1',
        old: 'Floods displaced 4,000.',
        planted: 'Floods displaced 6,000.',
        seen: 'Story paragraph 1: rewrite',
      },
    ])
  })

  it('reads the unsupported bar on what readers get once a note is made of lines: a flagged line dropped counts as a cost, not a miss', () => {
    const line = (served: boolean, kind?: 'fact' | 'copying') => ({ text: 't', factIds: ['S2F1'], served, problems: kind ? [{ problem: 'p', kind }] : [] })
    const dropped = updated({
      note: {
        text: 'One.',
        fallback: false,
        problems: ['p'],
        checked: 1,
        copied: 1,
        unsupported: 1,
        lines: [line(true), line(false, 'fact'), line(false, 'copying')],
      },
    })
    const allDropped = updated({
      note: {
        text: 'Updated: Story paragraph 1 rewritten.',
        fallback: true,
        problems: ['p'],
        checked: 1,
        copied: 0,
        unsupported: 1,
        lines: [line(false, 'fact')],
      },
    })
    const s = scoreUpdates([run(planted, dropped, good), run(planted, allDropped, good)])
    expect(s.runs[0]!.notes).toMatchObject({ written: 2, unsupported: 0, flagged: 2, lines: { written: 4, dropped: 3, droppedUnsupported: 2 } })
    expect(bar(s, 'unsupported')).toMatchObject({ value: 0, met: true })

    // A line served though the fact check flagged it would reach readers: the bar fails
    const served = updated({ note: { text: 'One.', fallback: false, problems: [], checked: 1, copied: 0, unsupported: 1, lines: [line(true, 'fact')] } })
    expect(bar(scoreUpdates([run(planted, served, good)]), 'unsupported')).toMatchObject({ value: 1, met: false })
  })

  it('fails the unsupported bar on a record stored before the lines with fixed lines served after notes the fact check found unsupported', () => {
    const fixedAfterUnsupported = updated({
      note: { text: 'Updated: Story paragraph 1 rewritten.', fallback: true, problems: ['fails the fact check'], checked: 2, copied: 0, unsupported: 2 },
    })
    const s = scoreUpdates([run(planted, fixedAfterUnsupported, good), run(planted, fixedAfterUnsupported, good)])
    expect(s.runs[0]!.notes).toMatchObject({ served: 2, fallback: { hit: 2, of: 2, share: 1 }, written: 4, unsupported: 4 })
    expect(bar(s, 'unsupported')).toMatchObject({ value: 4, met: false })

    // Fixed lines no fact check read leave the bar unmeasured, and a record stored before the count reads none
    const unread = updated({ note: { text: 'Updated: Story paragraph 1 rewritten.', fallback: true, problems: ['quotes words'], checked: 0, copied: 0 } })
    expect(bar(scoreUpdates([run(planted, unread, good)]), 'unsupported')).toMatchObject({ value: null, met: null })
  })

  it('counts a stopped case without measuring it, and reads the bars on the mean over the runs', () => {
    const stopped: UpdateResult = { outcome: 'budget', demoted: [], next: null, record: record() }
    const s = scoreUpdates([run(planted, stopped), run(planted, updated(), good, 2), run(planted, unchanged(), null, 3)])
    expect(s.runs.map(r => [r.run, r.outcomes.budget, r.flagged.share])).toEqual([
      [1, 1, null],
      [2, 0, 1],
      [3, 0, 0],
    ])
    expect(bar(s, 'flagged')).toMatchObject({ value: 0.5, met: false, spread: { n: 2 } })
    expect(scoreUpdates([]).bars.every(b => b.value === null && b.met === null)).toBe(true)
  })
})

describe('bootstrapShare', () => {
  it('resamples whole stories, the same way every time, around the pooled share', () => {
    const stories = [
      { hit: 3, of: 3 },
      { hit: 2, of: 3 },
      { hit: 0, of: 3 },
      { hit: 3, of: 3 },
      { hit: 3, of: 3 },
    ]
    const i = bootstrapShare(stories)
    expect(i).toEqual(bootstrapShare(stories))
    expect(i.share).toBeCloseTo(11 / 15)
    expect(i.low).toBeLessThan(i.share!)
    expect(i.high).toBeGreaterThan(i.share!)
    expect(i.high).toBeLessThanOrEqual(1)
    expect(i.stories).toBe(5)
  })

  it('has no width when every story agrees, and no share without a measured story', () => {
    expect(
      bootstrapShare([
        { hit: 2, of: 2 },
        { hit: 1, of: 1 },
      ]),
    ).toMatchObject({ share: 1, low: 1, high: 1, stories: 2 })
    expect(bootstrapShare([{ hit: 0, of: 0 }])).toMatchObject({ share: null, low: null, high: null, stories: 0 })
  })
})

describe('storyIntervals', () => {
  const planted = fixture('wrong-number', strict({ sections: [{ label: 'Story paragraph 1', why: 'S1F1 corrected' }], demote: ['S1F1'] }))
  const other = { ...planted, id: 'drought:wrong-number', slug: 'drought' }

  it("pools each story's runs, then gives each bar's share over the stories with its interval, and the fixed lines' share", () => {
    const fixed = updated({ note: { text: 'Other details were brought up to date.', fallback: true, problems: [], checked: 0, copied: 0, unsupported: 0 } })
    const runs = [run(planted, updated(), good, 1), run(planted, updated(), good, 2), run(other, unchanged(), null, 1), run(other, fixed, good, 2)]
    const by = new Map(storyIntervals(runs).map(i => [i.name, i]))
    expect(by.get('flagged')).toMatchObject({ hit: 3, of: 4, stories: 2 })
    expect(by.get('notes')).toMatchObject({ hit: 3, of: 3, share: 1, low: 1, high: 1 })
    expect(by.get('fixed-lines')).toMatchObject({ hit: 1, of: 3 })
    expect(by.get('demoted')).toMatchObject({ hit: 3, of: 4 })
    expect(storyRows(runs).map(r => [r.slug, r.cases, r.flagged])).toEqual([
      ['floods', 2, { hit: 2, of: 2 }],
      ['drought', 2, { hit: 1, of: 2 }],
    ])
  })
})
