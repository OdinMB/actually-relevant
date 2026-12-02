/**
 * The `update` step's scores against the plan's bars (`.plans/2026-11-17_research-passes.md`, "Evals
 * and the gate"), each run of the fixtures scored on its own and the bars read on the mean over the
 * runs (ADR-0066):
 *
 * - `flagged`: of the expected changes (a section a changed figure or a planted correction makes
 *   wrong, a turning point some rewrite rests on, or rests on a fact of a later entry that supersedes
 *   it or on a figure value of its own report), the share the judge flagged on the right section; at
 *   least 90%. Each run says how its turning points were met, on their own facts, on newer ones or on
 *   their report's figures.
 * - `false-rewrites`: of the sections a case expects unchanged (its strict cases only; a section a
 *   planted fact frees is neither), the share rewritten; at most 10%.
 * - `identical`: of the sections no change names, in an updated version, the share byte-identical
 *   to the version before; a code assertion, 100%.
 * - `demoted`: of the planted contradictions, the share whose old fact was demoted; at least 90%.
 * - `false-demotions`: of the cases, the share demoting a fact they do not expect; at most 5%.
 * - `notes`: of the served notes the strong judge read, the share accurate and complete; at least 90%.
 *   A fixed line counts on its accuracy alone: its words name the sections, never what changed in them.
 * - `unsupported`: the served notes (fixed lines aside) with a line production's fact check found
 *   unsupported; none. Since 2026-11-30, with the owner's approval of dropping a flagged line rather
 *   than failing the note, this measures what readers get; before, every note written counted, each
 *   repair round's and one the fixed line was served after (reported beside it as `flagged`, with
 *   the lines written and dropped). The fixed lines' share of the served notes is reported too.
 * - `copying`: the share of written notes a copying check flagged, against the rewritten sections'
 *   share; no higher.
 *
 * A case the budget or a failed call stopped (`budget`, `technical`) is counted but measured by no
 * bar. Pure.
 */
import { sectionTexts, versionArticle } from '../../../services/articleVersions.js'
import { draftItems } from '../../../services/researchChecks.js'
import type { UpdateOutcome, UpdateRecord, UpdateResult } from '../../../services/researchPassLater.js'
import { spread, type Spread } from '../repeats.js'
import type { UpdateCaseKind, UpdateExpected, UpdateFixture } from './updateFixtures.js'

export const FLAGGED_BAR = 0.9
export const FALSE_REWRITE_BAR = 0.1
export const DEMOTED_BAR = 0.9
export const FALSE_DEMOTION_BAR = 0.05
export const NOTE_BAR = 0.9
/** Misses, false rewrites and demotions, and notes judged short, listed for a read (30 until the larger sample of 2026-11-30). */
export const MAX_LISTED = 120

export interface NoteVerdict {
  accurate: boolean
  complete: boolean
  problem: string
}

/** One case's run of production's article step, with the strong judge's verdict on its note. */
export interface UpdateRun {
  fixture: UpdateFixture
  /** 1-based. */
  run: number
  result: UpdateResult
  /** Null when the result has no note, or the judge gave no verdict. */
  note: NoteVerdict | null
  /** The facts the served note cites, as its call answered; absent for a fixed line or when not known. */
  noteFacts?: string[]
  /** Each note the fact check found unsupported, any round, with its problem; absent for none. */
  unsupported?: UnsupportedNote[]
}

/** A written note the fact check found unsupported, and the problem it named. */
export interface UnsupportedNote {
  text: string
  problem: string
}

const REWRITTEN = new Set(['rewrite', 'demoted-fact'])
const MEASURED = (r: UpdateRun) => r.result.outcome !== 'budget' && r.result.outcome !== 'technical'
const share = (part: number, whole: number) => (whole === 0 ? null : part / whole)
const partOf = (label: string) => label.replace(/\s+\d+$/, '')
const isPlanted = (kind: UpdateCaseKind) => kind === 'wrong-number' || kind === 'wrong-year'

/**
 * How a turning point was met: a rewrite rests on its own fact, on a newer fact of its window, or on
 * a figure value of its own report (the owner, 2026-11-30: that rewrite brings the story to the
 * turning point's report), or none does.
 */
function turningMet(f: UpdateExpected['facts'][number], rewritten: UpdateRecord['judgments']): 'own' | 'newer' | 'report' | null {
  if (rewritten.some(j => j.founding.includes(f.ref))) return 'own'
  if (rewritten.some(j => j.founding.some(ref => f.supersededBy.includes(ref)))) return 'newer'
  return rewritten.some(j => j.founding.some(ref => f.sameReport?.includes(ref))) ? 'report' : null
}

/** Whether the judge's verdict makes a served note good: accurate and complete, a fixed line accurate. */
const goodNote = (r: UpdateRun) => r.note !== null && r.note.accurate && (r.note.complete || r.result.record.note?.fallback === true)

interface Count {
  of: number
  hit: number
  share: number | null
}
const count = (hit: number, of: number): Count => ({ of, hit, share: share(hit, of) })

export interface UpdateRunScore {
  run: number
  cases: number
  outcomes: Record<UpdateOutcome, number>
  flagged: Count
  /**
   * The turning points expected, and those met on their own fact, on a newer one of their window, or
   * only on their own report's figures (all three count in `flagged` since 2026-11-30);
   * `flaggedWithoutReport` leaves the last out, the bar's measure before that day (report only).
   */
  turning: { of: number; own: number; newer: number; report: number }
  flaggedWithoutReport: Count
  falseRewrites: Count
  identical: Count
  demoted: Count
  falseDemotions: Count
  /**
   * The strong judge's verdicts (`hit` good of `of` judged); the notes served, the fixed lines among
   * them and their share; the notes the fact check read (`written`); the served notes with a line it
   * found unsupported (`unsupported`, the bar: what readers get, since the owner approved dropping a
   * flagged line on 2026-11-30); the notes written with such a line before the drop (`flagged`, the
   * bar's measure before, report only); and the lines written, dropped for any check, and dropped as
   * unsupported (report only: the cost of the drop).
   */
  notes: Count & {
    served: number
    fallback: Count
    written: number
    unsupported: number
    flagged: number
    lines: { written: number; dropped: number; droppedUnsupported: number }
  }
  copying: { notes: Count; paragraphs: Count }
}

/** The sections no change names, and how many of them read byte for byte as before. */
function identity(r: UpdateRun): { of: number; hit: number } {
  const next = r.result.next
  if (!next) return { of: 0, hit: 0 }
  const { version, pool } = r.fixture.input
  const before = sectionTexts(versionArticle(version, pool), version.research)
  const after = [...sectionTexts(next.article, next.research)]
  // By where each changed section was: a rewrite after a dropped section moves up into its label
  const named = new Set(next.changes.map(c => c.from))
  let of = 0
  let hit = 0
  for (const [label, text] of before) {
    if (named.has(label)) continue
    of++
    const json = JSON.stringify(text)
    if (after.some(([l, t]) => partOf(l) === partOf(label) && JSON.stringify(t) === json)) hit++
  }
  return { of, hit }
}

/** The rewritten sections' checks: how many cited sections were checked, and how many a copying check flagged. */
function paragraphCopying(r: UpdateRun): { of: number; hit: number } {
  let of = 0
  let hit = 0
  for (const pass of r.result.record.checks) {
    const labels = (pass.rechecked ?? []).filter(l => /^(Story paragraph|Why This Matters|Caveat) \d+$/.test(l))
    of += labels.length
    hit += labels.filter(l => pass.problems.some(p => p.label === l && p.kind === 'copying')).length
  }
  return { of, hit }
}

function runScore(run: number, runs: UpdateRun[]): UpdateRunScore {
  const outcomes = { updated: 0, unchanged: 0, update_failed: 0, budget: 0, technical: 0 } satisfies Record<UpdateOutcome, number>
  for (const r of runs) outcomes[r.result.outcome]++
  const measured = runs.filter(MEASURED)
  const tally: Record<'flagged' | 'falseRewrites' | 'identical' | 'demoted' | 'falseDemotions' | 'paragraphs', [hit: number, of: number]> = {
    flagged: [0, 0],
    falseRewrites: [0, 0],
    identical: [0, 0],
    demoted: [0, 0],
    falseDemotions: [0, 0],
    paragraphs: [0, 0],
  }
  const add = (k: keyof typeof tally, hit: number, of: number) => {
    tally[k][0] += hit
    tally[k][1] += of
  }
  const notes = { served: 0, fallback: 0, unsupported: 0, flagged: 0, lines: 0, dropped: 0, droppedUnsupported: 0, judged: 0, good: 0, written: 0, copied: 0 }
  const turning = { of: 0, own: 0, newer: 0, report: 0 }
  let reportOnly = 0
  for (const r of measured) {
    const { expected, kind } = r.fixture
    const judgments = r.result.record.judgments
    const rewritten = judgments.filter(j => REWRITTEN.has(j.outcome))
    const rewrittenLabels = new Set(rewritten.map(j => j.label))
    add('flagged', expected.sections.filter(s => rewrittenLabels.has(s.label)).length, expected.sections.length)
    for (const f of expected.facts) {
      const met = turningMet(f, rewritten)
      turning.of++
      if (met) turning[met]++
      add('flagged', met ? 1 : 0, 1)
      reportOnly += met === 'report' ? 1 : 0
    }
    if (expected.strict) {
      const wanted = new Set([...expected.sections.map(s => s.label), ...expected.free])
      const others = judgments.filter(j => !wanted.has(j.label) && j.outcome !== 'follows-opening')
      add('falseRewrites', others.filter(j => REWRITTEN.has(j.outcome)).length, others.length)
    }
    const same = identity(r)
    add('identical', same.hit, same.of)
    const demoted = new Set(r.result.demoted.map(d => d.ref))
    if (isPlanted(kind)) add('demoted', expected.demote.filter(ref => demoted.has(ref)).length, expected.demote.length)
    add('falseDemotions', [...demoted].some(ref => !expected.demote.includes(ref)) ? 1 : 0, 1)
    const p = paragraphCopying(r)
    add('paragraphs', p.hit, p.of)
    const note = r.result.record.note
    if (r.result.next && note) {
      notes.served++
      if (note.fallback) notes.fallback++
      if (r.note) {
        notes.judged++
        if (goodNote(r)) notes.good++
      }
      notes.written += note.checked
      notes.copied += note.copied
      notes.flagged += note.unsupported ?? 0
      // What readers get: a served line the fact check found unsupported (a record before the lines: the note as written)
      notes.unsupported += note.lines
        ? note.fallback || !note.lines.some(l => l.served && l.problems.some(p => p.kind === 'fact'))
          ? 0
          : 1
        : (note.unsupported ?? 0)
      notes.lines += note.lines?.length ?? 0
      notes.dropped += note.lines?.filter(l => !l.served).length ?? 0
      notes.droppedUnsupported += note.lines?.filter(l => !l.served && l.problems.some(p => p.kind === 'fact')).length ?? 0
    }
  }
  const c = (k: keyof typeof tally) => count(...tally[k])
  return {
    run,
    cases: runs.length,
    outcomes,
    flagged: c('flagged'),
    turning,
    flaggedWithoutReport: count(tally.flagged[0] - reportOnly, tally.flagged[1]),
    falseRewrites: c('falseRewrites'),
    identical: c('identical'),
    demoted: c('demoted'),
    falseDemotions: c('falseDemotions'),
    notes: {
      ...count(notes.good, notes.judged),
      served: notes.served,
      fallback: count(notes.fallback, notes.served),
      written: notes.written,
      unsupported: notes.unsupported,
      flagged: notes.flagged,
      lines: { written: notes.lines, dropped: notes.dropped, droppedUnsupported: notes.droppedUnsupported },
    },
    copying: { notes: count(notes.copied, notes.written), paragraphs: c('paragraphs') },
  }
}

export const UPDATE_BAR_NAMES = ['flagged', 'false-rewrites', 'identical', 'demoted', 'false-demotions', 'notes', 'unsupported', 'copying'] as const
export type UpdateBarName = (typeof UPDATE_BAR_NAMES)[number]

export interface UpdateBar {
  name: UpdateBarName
  /** The mean over the runs; null when no run measured it. `copying` is the notes' share less the paragraphs'. */
  value: number | null
  spread: Spread | null
  met: boolean | null
}

const copyingGap = (s: UpdateRunScore) =>
  s.copying.notes.share === null || s.copying.paragraphs.share === null
    ? s.copying.notes.share === 0
      ? 0
      : null
    : s.copying.notes.share - s.copying.paragraphs.share

const BAR_RULES: { name: UpdateBarName; of: (s: UpdateRunScore) => number | null; ok: (v: number) => boolean }[] = [
  { name: 'flagged', of: s => s.flagged.share, ok: v => v >= FLAGGED_BAR },
  { name: 'false-rewrites', of: s => s.falseRewrites.share, ok: v => v <= FALSE_REWRITE_BAR },
  { name: 'identical', of: s => s.identical.share, ok: v => v === 1 },
  { name: 'demoted', of: s => s.demoted.share, ok: v => v >= DEMOTED_BAR },
  { name: 'false-demotions', of: s => s.falseDemotions.share, ok: v => v <= FALSE_DEMOTION_BAR },
  { name: 'notes', of: s => s.notes.share, ok: v => v >= NOTE_BAR },
  // Unmeasured only when the fact check read no note; a fixed line served after dropped lines shows in the fallback share and the lines dropped
  { name: 'unsupported', of: s => (s.notes.written === 0 ? null : s.notes.unsupported), ok: v => v === 0 },
  { name: 'copying', of: copyingGap, ok: v => v <= 0 },
]

export interface UpdateListed {
  /** `seen`: what the judge made of it, the section's outcome and reason, or for a turning point what the rewrites rest on instead. */
  missed: { id: string; run: number; what: string; why: string; seen: string }[]
  falseRewrites: { id: string; run: number; label: string; reason: string }[]
  falseDemotions: { id: string; run: number; ref: string; reason: string }[]
  notes: { id: string; run: number; note: string; problem: string }[]
  /** Every note the fact check found unsupported, each round's. */
  unsupported: { id: string; run: number; note: string; problem: string }[]
  /** Planted contradictions whose old fact stayed: both statements, and how the judge read the sections citing it. */
  undemoted: { id: string; run: number; ref: string; old: string; planted: string; seen: string }[]
}

export interface UpdateScore {
  runs: UpdateRunScore[]
  bars: UpdateBar[]
  listed: UpdateListed
}

function listed(runs: UpdateRun[]): UpdateListed {
  const out: UpdateListed = { missed: [], falseRewrites: [], falseDemotions: [], notes: [], unsupported: [], undemoted: [] }
  for (const r of runs.filter(MEASURED)) {
    const { id, expected, input } = r.fixture
    const judgments = r.result.record.judgments
    const rewritten = judgments.filter(j => REWRITTEN.has(j.outcome))
    const sectionSeen = (label: string) => {
      const j = judgments.find(x => x.label === label)
      return j ? `${j.outcome}${j.reason ? `: ${j.reason}` : ''}` : 'not judged'
    }
    const founding = [...new Set(rewritten.flatMap(j => j.founding))]
    const turningSeen = founding.length > 0 ? `rewrites rest on ${founding.join(', ')}` : 'no section rewritten'
    for (const s of expected.sections)
      if (!rewritten.some(j => j.label === s.label)) out.missed.push({ id, run: r.run, what: s.label, why: s.why, seen: sectionSeen(s.label) })
    for (const f of expected.facts) if (!turningMet(f, rewritten)) out.missed.push({ id, run: r.run, what: f.ref, why: f.why, seen: turningSeen })
    if (expected.strict) {
      for (const j of rewritten) {
        if (!expected.sections.some(s => s.label === j.label) && !expected.free.includes(j.label))
          out.falseRewrites.push({ id, run: r.run, label: j.label, reason: j.reason })
      }
    }
    for (const d of r.result.demoted) if (!expected.demote.includes(d.ref)) out.falseDemotions.push({ id, run: r.run, ref: d.ref, reason: d.reason })
    if (r.note && !goodNote(r)) out.notes.push({ id, run: r.run, note: r.result.record.note?.text ?? '', problem: r.note.problem })
    for (const u of r.unsupported ?? []) out.unsupported.push({ id, run: r.run, note: u.text, problem: u.problem })
    const demoted = new Set(r.result.demoted.map(d => d.ref))
    const statement = new Map(input.pool.facts.map(f => [f.ref, f.statement]))
    const planted = [...input.fresh].map(ref => statement.get(ref) ?? ref).join(' / ')
    const citing = draftItems(versionArticle(input.version, input.pool)).filter(i => i.cited)
    for (const ref of expected.demote.filter(x => !demoted.has(x))) {
      const seen = citing
        .filter(i => i.factIds.includes(ref))
        .map(i => `${i.label}: ${judgments.find(j => j.label === i.label)?.outcome ?? 'not judged'}`)
        .join('; ')
      out.undemoted.push({ id, run: r.run, ref, old: statement.get(ref) ?? '', planted, seen })
    }
  }
  return {
    missed: out.missed.slice(0, MAX_LISTED),
    falseRewrites: out.falseRewrites.slice(0, MAX_LISTED),
    falseDemotions: out.falseDemotions.slice(0, MAX_LISTED),
    notes: out.notes.slice(0, MAX_LISTED),
    unsupported: out.unsupported.slice(0, MAX_LISTED),
    undemoted: out.undemoted.slice(0, MAX_LISTED),
  }
}

// ---------------------------------------------------------------------------
// Intervals at the story level (report only, 2026-11-30)
// ---------------------------------------------------------------------------

/** Bootstrap resamples of the stories; fixed, as the seed is, so a rerun prints the same interval. */
export const BOOTSTRAP_SAMPLES = 4000
const BOOTSTRAP_SEED = 20261130

/** mulberry32: a small seeded generator, so the intervals are deterministic. */
function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A pooled share with its 95% interval. */
export interface StoryShare {
  hit: number
  of: number
  share: number | null
  low: number | null
  high: number | null
  /** Stories that measured it (`of` above 0): the unit resampled. */
  stories: number
}

/**
 * The pooled share over the stories (each story's runs summed), and its 95% percentile interval from
 * resampling whole stories with replacement: a story's cases and runs move together, so the interval
 * holds the story-to-story spread and the run-to-run noise within each, and never treats a story's
 * repeats as independent. Pure and deterministic.
 */
export function bootstrapShare(perStory: readonly { hit: number; of: number }[], samples: number = BOOTSTRAP_SAMPLES): StoryShare {
  const measured = perStory.filter(s => s.of > 0)
  const hit = measured.reduce((n, s) => n + s.hit, 0)
  const of = measured.reduce((n, s) => n + s.of, 0)
  if (measured.length === 0) return { hit, of, share: null, low: null, high: null, stories: 0 }
  const next = seeded(BOOTSTRAP_SEED)
  const shares: number[] = []
  for (let b = 0; b < samples; b++) {
    let h = 0
    let o = 0
    for (let i = 0; i < measured.length; i++) {
      const s = measured[Math.floor(next() * measured.length)]!
      h += s.hit
      o += s.of
    }
    shares.push(h / o)
  }
  shares.sort((a, b) => a - b)
  const at = (q: number) => shares[Math.min(shares.length - 1, Math.max(0, Math.floor(q * shares.length)))]!
  return { hit, of, share: hit / of, low: at(0.025), high: at(0.975), stories: measured.length }
}

export const STORY_MEASURES = ['flagged', 'false-rewrites', 'demoted', 'false-demotions', 'notes', 'unsupported', 'fixed-lines'] as const
export type StoryMeasure = (typeof STORY_MEASURES)[number]

/** One story's tallies over all its cases and runs. */
export interface StoryRow {
  slug: string
  /** Case runs. */
  cases: number
  flagged: { hit: number; of: number }
  notes: { hit: number; of: number }
  fixed: { hit: number; of: number }
}

const tallyOf = (s: UpdateRunScore): Record<StoryMeasure, { hit: number; of: number }> => ({
  flagged: s.flagged,
  'false-rewrites': s.falseRewrites,
  demoted: s.demoted,
  'false-demotions': s.falseDemotions,
  notes: s.notes,
  // Served notes with a line the fact check found unsupported, of the notes served
  unsupported: { hit: s.notes.unsupported, of: s.notes.served },
  'fixed-lines': s.notes.fallback,
})

/** Each story's runs scored together, in the order the stories first appear. */
function byStory(runs: UpdateRun[]): { slug: string; score: UpdateRunScore }[] {
  const slugs = [...new Set(runs.map(r => r.fixture.slug))]
  return slugs.map(slug => ({
    slug,
    score: runScore(
      0,
      runs.filter(r => r.fixture.slug === slug),
    ),
  }))
}

/** Each story's tallies over its cases and runs, for the report's per-story table. Pure. */
export function storyRows(runs: UpdateRun[]): StoryRow[] {
  return byStory(runs).map(({ slug, score }) => ({
    slug,
    cases: score.cases,
    flagged: { hit: score.flagged.hit, of: score.flagged.of },
    notes: { hit: score.notes.hit, of: score.notes.of },
    fixed: { hit: score.notes.fallback.hit, of: score.notes.fallback.of },
  }))
}

/**
 * Each measure pooled over all runs with its story-level 95% interval (`bootstrapShare`); the
 * fixed lines' share of the served notes and the served notes with an unsupported line among them.
 * Report only: the bars are still read on the mean over the runs. Pure.
 */
export function storyIntervals(runs: UpdateRun[]): ({ name: StoryMeasure } & StoryShare)[] {
  const stories = byStory(runs).map(s => tallyOf(s.score))
  return STORY_MEASURES.map(name => ({ name, ...bootstrapShare(stories.map(s => s[name])) }))
}

export function scoreUpdates(runs: UpdateRun[]): UpdateScore {
  const numbers = [...new Set(runs.map(r => r.run))].sort((a, b) => a - b)
  const scores = numbers.map(n =>
    runScore(
      n,
      runs.filter(r => r.run === n),
    ),
  )
  const bars = BAR_RULES.map(rule => {
    const s = spread(scores.map(rule.of))
    return { name: rule.name, value: s?.mean ?? null, spread: s, met: s ? rule.ok(s.mean) : null }
  })
  return { runs: scores, bars, listed: listed(runs) }
}
