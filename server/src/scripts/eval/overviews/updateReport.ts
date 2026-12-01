/** The overview report's `update` section: the later pass's article step against the bars (`update.ts`, `updateScore.ts`). Pure. */
import { num, pct } from '../checks.js'
import { spread } from '../repeats.js'
import type { CallEstimate } from './callBudget.js'
import { cell, metText, quoted, spreadText, usd } from './reportText.js'
import type { UpdateStepReport } from './update.js'
import { UPDATE_CASE_KINDS } from './updateFixtures.js'
import { REFUSAL_REASONS, type RefusalReason } from './updatePlants.js'
import {
  DEMOTED_BAR,
  FALSE_DEMOTION_BAR,
  FALSE_REWRITE_BAR,
  FLAGGED_BAR,
  MAX_LISTED,
  NOTE_BAR,
  BOOTSTRAP_SAMPLES,
  type StoryMeasure,
  type StoryShare,
  type UpdateBar,
  type UpdateBarName,
  type UpdateRunScore,
} from './updateScore.js'

const estimateText = (e: CallEstimate) => `${e.calls} calls (${e.uncached} uncached) ≈ ${usd(e.usd)}`

const BAR_TEXT: Record<UpdateBarName, { measure: string; bar: string; show: (v: number) => string }> = {
  flagged: {
    measure:
      "Expected changes flagged on the right section (a turning point: some rewrite rests on it, on a newer fact of its window or on its own report's figures)",
    bar: `at least ${pct(FLAGGED_BAR)}`,
    show: pct,
  },
  'false-rewrites': {
    measure: 'Sections a strict case expects unchanged that were rewritten (not those a planted fact frees)',
    bar: `at most ${pct(FALSE_REWRITE_BAR)}`,
    show: pct,
  },
  identical: { measure: 'Sections no change names, byte-identical in the new version (a code assertion)', bar: '100%', show: pct },
  demoted: { measure: 'Planted contradictions whose old fact was demoted', bar: `at least ${pct(DEMOTED_BAR)}`, show: pct },
  'false-demotions': { measure: 'Cases demoting a fact they do not expect', bar: `at most ${pct(FALSE_DEMOTION_BAR)}`, show: pct },
  notes: { measure: 'Served notes the strong judge finds accurate and complete (a fixed line: accurate)', bar: `at least ${pct(NOTE_BAR)}`, show: pct },
  unsupported: {
    measure: "Served notes with a line production's fact check found unsupported (what readers get: a flagged line is dropped; a fixed line is none)",
    bar: 'none',
    show: v => num(v, 1),
  },
  copying: { measure: "Notes' copying-flag share less the rewritten sections' share", bar: 'at most 0', show: v => `${(v * 100).toFixed(1)} points` },
}

const STORY_TEXT: Record<StoryMeasure, { measure: string; bar: string }> = {
  flagged: { measure: 'Expected changes flagged on the right section', bar: `at least ${pct(FLAGGED_BAR)}` },
  'false-rewrites': { measure: 'Sections a strict case expects unchanged that were rewritten', bar: `at most ${pct(FALSE_REWRITE_BAR)}` },
  demoted: { measure: 'Planted contradictions demoted', bar: `at least ${pct(DEMOTED_BAR)}` },
  'false-demotions': { measure: 'Cases demoting a fact they do not expect', bar: `at most ${pct(FALSE_DEMOTION_BAR)}` },
  notes: { measure: 'Notes accurate and complete (a fixed line: accurate)', bar: `at least ${pct(NOTE_BAR)}` },
  unsupported: { measure: 'Served notes with a line the fact check found unsupported', bar: 'none' },
  'fixed-lines': { measure: 'Served notes that are the fixed line only', bar: 'report only' },
}

/** Each measure pooled over the runs with its story-level interval, then a row a story (report only). */
function intervalLines(r: UpdateStepReport): string[] {
  if (!r.intervals || r.intervals.length === 0) return []
  const range = (i: StoryShare) => (i.low === null || i.high === null ? 'n/a' : `${pct(i.low)} to ${pct(i.high)}`)
  return [
    '### Story-level intervals',
    '',
    `Each measure pooled over all runs, with a 95% interval from resampling whole stories (${BOOTSTRAP_SAMPLES} resamples, fixed seed): a story's cases and runs move together, so the interval holds the story-to-story spread and the run-to-run noise. Report only: the bars above are read on the mean over the runs.`,
    '',
    '| Measure | Pooled | 95% interval | Stories | Bar |',
    '|---|---|---|---|---|',
    ...r.intervals.map(
      i => `| ${STORY_TEXT[i.name].measure} | ${i.hit} / ${i.of} (${pct(i.share)}) | ${range(i)} | ${i.stories} | ${STORY_TEXT[i.name].bar} |`,
    ),
    '',
    ...(r.storyRows && r.storyRows.length > 0
      ? [
          '| Story | Case runs | Flagged | Notes good | Fixed lines |',
          '|---|---|---|---|---|',
          ...r.storyRows.map(
            s => `| ${s.slug} | ${s.cases} | ${s.flagged.hit} / ${s.flagged.of} | ${s.notes.hit} / ${s.notes.of} | ${s.fixed.hit} / ${s.fixed.of} |`,
          ),
          '',
        ]
      : []),
  ]
}

const barRow = (b: UpdateBar) => {
  const t = BAR_TEXT[b.name]
  return `| ${t.measure} | ${t.bar} | ${b.value === null ? 'n/a' : t.show(b.value)} | ${spreadText(b.spread)} | ${metText(b.met)} |`
}

const share = (c: { hit: number; of: number; share: number | null }) => `${c.hit} / ${c.of} (${pct(c.share)})`

/** Which of the half's must entries pass-pool researched. */
function poolText(s: Extract<UpdateStepReport['source'], { kind: 'pool' }>, limit: number | undefined): string {
  if (s.scope !== 'update')
    return `pass-pool researches ${s.covered} of the half's ${s.mustEntries} must entries (the stands' checkpoint stories), and the others are not read.`
  if (limit === undefined) return `pass-pool researches every one of the half's ${s.mustEntries} must entries (\`--pool-stories update\`).`
  return `pass-pool researches ${s.covered} of the half's ${s.mustEntries} must entries, a spread sample (\`--pool-stories update\` with \`--limit ${limit}\`: in turn from each development, in a fixed hash order within each), and the others are not read.`
}

/** Where the stories' versions and pools came from. */
const sourceText = (s: UpdateStepReport['source'], limit?: number) => {
  if (s.kind !== 'pool') return "Each story's version is the one the legacy import makes; the facts it cites count as supported."
  if (s.saved)
    return `Each story's version is version 1 of a \`pass-pool\` first pass saved in \`${s.saved.folder}\` and replayed (\`--first-passes\`), not run again, and its pool that pass's, with its fact check's verdicts; ${poolText(s, s.saved.limit)}`
  return `Each story's version is version 1 of the \`pass-pool\` step's first pass in this run, and its pool that pass's, with its fact check's verdicts; ${poolText(s, limit)}`
}

/** The dry run's line: the cases, at most where the passes have yet to run, where the stories come from, and the desk estimate. */
export function updateEstimateLine(r: UpdateStepReport): string {
  const total = UPDATE_CASE_KINDS.reduce((n, k) => n + r.cases[k], 0)
  const from =
    r.source.kind === 'pool'
      ? `pass-pool's first passes, which research ${r.source.covered} of the half's ${r.source.mustEntries} must entries (at most: whether a pass keeps a draft and a cited fact can be planted is known only once it ran)`
      : 'the legacy import of stored research'
  return `update: ${r.ceiling ? 'at most ' : ''}${total} cases (${UPDATE_CASE_KINDS.map(k => `${r.cases[k]} ${k}`).join(', ')}) from ${r.stories} stories × ${r.repeat} run(s), the stories from ${from}; desk estimate up to ${usd(r.deskUsd ?? 0)} (each case's reserve and the note judge)`
}

const runRow = (s: UpdateRunScore) =>
  `| ${s.run} | ${s.cases} | ${s.outcomes.updated} / ${s.outcomes.unchanged} / ${s.outcomes.update_failed} / ${s.outcomes.budget + s.outcomes.technical} | ${share(s.flagged)} | ${s.turning.own} / ${s.turning.newer} / ${s.turning.report} / ${s.turning.of} | ${share(s.flaggedWithoutReport)} | ${share(s.falseRewrites)} | ${share(s.identical)} | ${share(s.demoted)} | ${share(s.falseDemotions)} | ${share(s.notes)} | ${share(s.notes.fallback)} | ${s.notes.unsupported} / ${s.notes.flagged} / ${s.notes.written} | ${s.notes.lines.dropped} (${s.notes.lines.droppedUnsupported}) / ${s.notes.lines.written} | ${share(s.copying.notes)} vs ${share(s.copying.paragraphs)} |`

/**
 * Flagged again without the turning points a rewrite met only on its own report's figures (the same
 * entry's values, not its event), which the bar counts since the owner's decision of 2026-11-30:
 * report only, the measure before that day, so earlier baselines compare.
 */
function withoutReportLines(r: UpdateStepReport): string[] {
  const s = spread(r.score.runs.map(x => x.flaggedWithoutReport.share))
  if (!s) return []
  const met = r.score.runs.reduce((n, x) => n + x.turning.report, 0)
  return [
    `**Flagged without the turning points met only on their own report's figures** (report only; the bar's measure before 2026-11-30): ${spreadText(s)}, ${met} such turning points over the runs.`,
    '',
  ]
}

/**
 * What dropping a flagged note line costs (report only, the owner's approval of 2026-11-30): the
 * lines chosen and dropped over the runs, those dropped as unsupported, and the notes written with
 * an unsupported line before the drop (the unsupported bar's measure before that day).
 */
function droppedLines(r: UpdateStepReport): string[] {
  const runs = r.score.runs
  const chosen = runs.reduce((n, x) => n + x.notes.lines.written, 0)
  if (chosen === 0) return []
  const dropped = runs.reduce((n, x) => n + x.notes.lines.dropped, 0)
  const unsupported = runs.reduce((n, x) => n + x.notes.lines.droppedUnsupported, 0)
  const flagged = spread(runs.map(x => (x.notes.written === 0 ? null : x.notes.flagged)))
  return [
    `**Note lines dropped** (report only): ${dropped} of ${chosen} chosen lines over the runs, ${unsupported} of them as unsupported, the rest for copying or a failed check. Notes written with an unsupported line before the drop (the bar's measure before 2026-11-30): ${flagged ? `${num(flagged.mean, 1)} a run (${num(flagged.min, 0)} to ${num(flagged.max, 0)})` : 'n/a'}.`,
    '',
  ]
}

/** The refusals counted by reason, in the order the checks run: `day 2, share 1`. */
const refusalCounts = (refused: UpdateStepReport['refused']) =>
  (Object.keys(REFUSAL_REASONS) as RefusalReason[])
    .flatMap(reason => {
      const n = refused.filter(r => r.reason === reason).length
      return n > 0 ? [`${reason} ${n}`] : []
    })
    .join(', ')

export function updateLines(r: UpdateStepReport): string[] {
  const judge = r.judge
  const l = r.score.listed
  const cases = Object.entries(r.cases)
    .map(([k, n]) => `${n} ${k}`)
    .join(', ')
  // A --limit on pass-pool's spread sample sizes the sample; on any other source it is a smoke run
  const sample = r.source.kind === 'pool' && r.source.scope === 'update'
  const smoke = r.limit !== undefined && !sample ? `, the first ${r.limit} stories: a smoke run, not evidence` : ''
  return [
    `**Cases:** ${r.ceiling ? 'at most ' : ''}${cases}, from ${r.stories} researched stories of ${r.keys} answer keys (half ${r.half}${smoke}), each run ${r.repeat} time${r.repeat === 1 ? '' : 's'} through production's later-pass article step (\`updateArticle\`) with the eval's cached calls. ${sourceText(r.source, r.limit)}`,
    ...(r.unplaced > 0 ? [`- ${r.unplaced} changed figure values have a quote no section holds: left out of the expectations.`] : []),
    ...(r.stated.length > 0
      ? [`- ${r.stated.length} turning point${r.stated.length === 1 ? '' : 's'} the story already states: left out of the expectations.`]
      : []),
    ...((r.lacking ?? []).length > 0
      ? [
          `- ${r.lacking!.length} turning point${r.lacking!.length === 1 ? '' : 's'} on a figure the first pass's draft does not state: left out of the expectations (the first pass's miss).`,
        ]
      : []),
    ...(r.refused.length > 0
      ? [
          `- ${r.refused.length} planted values refused by the sanity check (${refusalCounts(r.refused)}); each correction case planted the next change that made sense, on the first cited fact a section states where one did.`,
        ]
      : []),
    ...(r.deskUsd !== null ? [`- Dry run: desk estimate up to ${usd(r.deskUsd)} (each case's reserve and the note judge).`] : []),
    ...r.left.map(x => `- Left out: ${x.what}: ${cell(x.reason)}`),
    ...r.skipped.map(s => `- Not run: ${s.storyId}: ${s.reason}`),
    '',
    ...(judge?.stopped
      ? [`**The strong judge did not run:** ${cell(judge.stopped)} (${estimateText(judge.estimate)}). The notes bar has no verdicts.`, '']
      : judge
        ? [`**Strong judge on the notes:** ${estimateText(judge.estimate)}.`, '']
        : []),
    'Means over the runs. A case the budget or a failed call stopped is counted, not measured.',
    '',
    '| Measure | Bar | Mean | Across runs | Verdict |',
    '|---|---|---|---|---|',
    ...r.score.bars.map(barRow),
    '',
    ...withoutReportLines(r),
    ...droppedLines(r),
    ...intervalLines(r),
    '### Per run',
    '',
    '| Run | Cases | Updated / unchanged / failed / stopped | Flagged | Turning points: own / newer / report / of | Flagged without report | False rewrites | Identical | Demoted | False demotions | Notes good | Fixed lines served | Notes unsupported: served / written with one / written | Note lines dropped (unsupported) / chosen | Copying: notes vs sections |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...r.score.runs.map(runRow),
    '',
    '### For a read',
    '',
    ...(l.missed.length > 0
      ? ['**Expected changes not flagged:**', '', ...l.missed.map(m => `- ${m.id} (run ${m.run}): ${m.what}: ${cell(m.why)} (judged: ${cell(m.seen)})`), '']
      : []),
    ...(l.falseRewrites.length > 0
      ? ['**False rewrites:**', '', ...l.falseRewrites.map(f => `- ${f.id} (run ${f.run}): ${f.label}: ${quoted(f.reason)}`), '']
      : []),
    ...(l.falseDemotions.length > 0
      ? ['**False demotions:**', '', ...l.falseDemotions.map(f => `- ${f.id} (run ${f.run}): ${f.ref}: ${quoted(f.reason)}`), '']
      : []),
    ...(l.notes.length > 0 ? ['**Notes judged short:**', '', ...l.notes.map(n => `- ${n.id} (run ${n.run}): ${quoted(n.note)}: ${cell(n.problem)}`), ''] : []),
    ...(l.unsupported.length > 0
      ? [
          '**Note lines a check flagged** (unsupported as the fact check found it, else the check named; a dropped one marked):',
          '',
          ...l.unsupported.map(n => `- ${n.id} (run ${n.run}): ${quoted(n.note)}: ${cell(n.problem)}`),
          '',
        ]
      : []),
    ...(l.undemoted.length > 0
      ? [
          '**Planted contradictions not demoted:**',
          '',
          ...l.undemoted.map(
            u => `- ${u.id} (run ${u.run}): ${u.ref} ${quoted(u.old)} against ${quoted(u.planted)} (judged: ${cell(u.seen || 'no section cites it')})`,
          ),
          '',
        ]
      : []),
    ...(r.stated.length > 0 ? ['**Turning points the story already states (left out):**', '', ...r.stated.map(s => `- ${s.id}: ${cell(s.what)}`), ''] : []),
    ...((r.lacking ?? []).length > 0
      ? ["**Turning points on a figure the first pass's draft does not state (left out):**", '', ...r.lacking!.map(s => `- ${s.id}: ${cell(s.what)}`), '']
      : []),
    ...(r.refused.length > 0
      ? [
          '**Planted values the sanity check refused:**',
          '',
          ...r.refused.slice(0, MAX_LISTED).map(x => `- ${x.slug} ${x.kind}: ${x.change}: ${REFUSAL_REASONS[x.reason]}`),
          '',
        ]
      : []),
  ]
}
