import { describe, expect, it } from 'vitest'
import { renderOverviewReport } from './report.js'
import type { UpdateStepReport } from './update.js'
import { updateLines } from './updateReport.js'
import { scoreUpdates } from './updateScore.js'

const report = (over: Partial<UpdateStepReport> = {}): UpdateStepReport => ({
  half: 'judge',
  repeat: 3,
  keys: 9,
  left: [{ what: 'floods-b', reason: 'no researched version: not found, or never researched' }],
  stories: 4,
  cases: { key: 3, 'wrong-number': 4, 'wrong-year': 2, benign: 4 },
  unplaced: 1,
  stated: [],
  lacking: [],
  refused: [],
  source: { kind: 'legacy' },
  ceiling: false,
  deskUsd: null,
  skipped: [],
  judge: { estimate: { calls: 12, uncached: 12, usd: 0.3 }, stopped: null },
  score: scoreUpdates([]),
  ...over,
})

describe('updateLines', () => {
  it('names the cases, what was left out, the bars and the per-run table', () => {
    const text = updateLines(report()).join('\n')
    expect(text).toContain('**Cases:** 3 key, 4 wrong-number, 2 wrong-year, 4 benign, from 4 researched stories of 9 answer keys (half judge)')
    expect(text).toContain('- Left out: floods-b: no researched version')
    expect(text).toContain('- 1 changed figure values have a quote no section holds')
    expect(text).toContain('**Strong judge on the notes:** 12 calls (12 uncached)')
    expect(text).toContain(
      "| Expected changes flagged on the right section (a turning point: some rewrite rests on it, on a newer fact of its window or on its own report's figures) | at least 90.0% | n/a | n/a | no verdicts |",
    )
    expect(text).toContain('| Cases demoting a fact they do not expect | at most 5.0% |')
  })

  it('gives each measure pooled with its story-level interval, and a row a story', () => {
    const text = updateLines(
      report({
        intervals: [{ name: 'notes', hit: 45, of: 50, share: 0.9, low: 0.82, high: 0.96, stories: 20 }],
        storyRows: [{ slug: 'floods-a', cases: 9, flagged: { hit: 2, of: 3 }, notes: { hit: 3, of: 3 }, fixed: { hit: 1, of: 3 } }],
      }),
    ).join('\n')
    expect(text).toContain('### Story-level intervals')
    expect(text).toContain('| Notes accurate and complete (a fixed line: accurate) | 45 / 50 (90.0%) | 82.0% to 96.0% | 20 | at least 90.0% |')
    expect(text).toContain('| floods-a | 9 | 2 / 3 | 3 / 3 | 1 / 3 |')
  })

  it("says where pass-pool's stories came from: the checkpoints, every must entry, or a spread sample of them", () => {
    const checkpoints = updateLines(report({ source: { kind: 'pool', covered: 17, mustEntries: 178 } })).join('\n')
    expect(checkpoints).toContain("pass-pool researches 17 of the half's 178 must entries (the stands' checkpoint stories)")
    const every = updateLines(report({ source: { kind: 'pool', covered: 178, mustEntries: 178, scope: 'update' } })).join('\n')
    expect(every).toContain("pass-pool researches every one of the half's 178 must entries (`--pool-stories update`)")
    const sample = updateLines(report({ limit: 60, source: { kind: 'pool', covered: 60, mustEntries: 178, scope: 'update' } })).join('\n')
    expect(sample).toContain("pass-pool researches 60 of the half's 178 must entries, a spread sample (`--pool-stories update` with `--limit 60`")
    expect(sample).not.toContain('smoke run')
    expect(updateLines(report({ limit: 3 })).join('\n')).toContain('a smoke run, not evidence')
  })

  it('says when the first passes were replayed from another folder, with the limit they were researched under', () => {
    const saved = updateLines(
      report({ source: { kind: 'pool', covered: 100, mustEntries: 178, scope: 'update', saved: { folder: '../g', limit: 100 } } }),
    ).join('\n')
    expect(saved).toContain("Each story's version is version 1 of a `pass-pool` first pass saved in `../g` and replayed (`--first-passes`), not run again")
    expect(saved).toContain("pass-pool researches 100 of the half's 178 must entries, a spread sample (`--pool-stories update` with `--limit 100`")
  })

  it('gives each run its fixed lines served and its notes the fact check found unsupported', () => {
    const c = (hit: number, of: number) => ({ hit, of, share: of === 0 ? null : hit / of })
    const run = {
      run: 1,
      cases: 2,
      outcomes: { updated: 2, unchanged: 0, update_failed: 0, budget: 0, technical: 0 },
      flagged: c(2, 2),
      turning: { of: 3, own: 1, newer: 1, report: 1 },
      flaggedWithoutReport: c(1, 2),
      falseRewrites: c(0, 1),
      identical: c(4, 4),
      demoted: c(1, 1),
      falseDemotions: c(0, 2),
      notes: { ...c(1, 2), served: 2, fallback: c(1, 2), written: 3, unsupported: 0, flagged: 2, lines: { written: 5, dropped: 2, droppedUnsupported: 1 } },
      copying: { notes: c(0, 3), paragraphs: c(0, 2) },
    }
    const text = updateLines(report({ score: { ...scoreUpdates([]), runs: [run] } })).join('\n')
    expect(text).toContain(
      '| Notes good | Fixed lines served | Notes unsupported: served / written with one / written | Note lines dropped (unsupported) / chosen |',
    )
    expect(text).toContain('| 1 / 2 (50.0%) | 1 / 2 (50.0%) | 0 / 2 / 3 | 2 (1) / 5 |')
    // Report only: what dropping a flagged line cost
    expect(text).toContain('**Note lines dropped** (report only): 2 of 5 chosen lines over the runs, 1 of them as unsupported')
    // How each run met its turning points: on their own facts, on a newer one of the window, or on their report's figures
    expect(text).toContain('| Flagged | Turning points: own / newer / report / of | Flagged without report |')
    expect(text).toContain('| 2 / 2 (100.0%) | 1 / 1 / 1 / 3 | 1 / 2 (50.0%) |')
    // Beside the bar, report only: the share as measured before 2026-11-30
    expect(text).toContain("**Flagged without the turning points met only on their own report's figures** (report only")
  })

  it('lists the notes the fact check found unsupported and the planted contradictions left standing', () => {
    const score = {
      ...scoreUpdates([]),
      listed: {
        ...scoreUpdates([]).listed,
        unsupported: [{ id: 'floods-a:key', run: 2, note: 'Cases rose.', problem: 'No rise stated.' }],
        undemoted: [
          { id: 'floods-a:wrong-year', run: 1, ref: 'S1F2', old: 'It began in 2026.', planted: 'It began in 2025.', seen: 'Story paragraph 1: unchanged' },
        ],
      },
    }
    const text = updateLines(report({ score })).join('\n')
    expect(text).toContain('**Note lines a check flagged** (unsupported as the fact check found it, else the check named; a dropped one marked):')
    expect(text).toContain('- floods-a:key (run 2): "Cases rose.": No rise stated.')
    expect(text).toContain('**Planted contradictions not demoted:**')
    expect(text).toContain('- floods-a:wrong-year (run 1): S1F2 "It began in 2026." against "It began in 2025." (judged: Story paragraph 1: unchanged)')
  })

  it('lists the turning points left out as already stated and the plants the sanity check refused', () => {
    const text = updateLines(
      report({
        stated: [{ id: 'floods-a:key', what: 'response: Army opens relief camps' }],
        refused: [
          { slug: 'floods-a', kind: 'wrong-number', change: '22 → 33', reason: 'day' },
          { slug: 'floods-a', kind: 'wrong-year', change: '2026 → 2025', reason: 'period' },
          { slug: 'floods-b', kind: 'wrong-number', change: '100% → 150%', reason: 'share' },
        ],
      }),
    ).join('\n')
    expect(text).toContain('- 1 turning point the story already states: left out of the expectations.')
    expect(text).toContain('- 3 planted values refused by the sanity check (day 1, share 1, period 1)')
    expect(text).toContain('- floods-a:key: response: Army opens relief camps')
    expect(text).toContain('- floods-a wrong-number: 22 → 33: a day of the month')
  })

  it("lists the turning points left out as a figure the first pass's draft lacks", () => {
    const text = updateLines(report({ lacking: [{ id: 'floods-a:key', what: 'spread: Displaced top 9,000' }] })).join('\n')
    expect(text).toContain("- 1 turning point on a figure the first pass's draft does not state: left out of the expectations (the first pass's miss).")
    expect(text).toContain("**Turning points on a figure the first pass's draft does not state (left out):**")
    expect(text).toContain('- floods-a:key: spread: Displaced top 9,000')
  })

  it('says when the judge did not run, and gives the report its section', () => {
    const stopped = report({ judge: { estimate: { calls: 2, uncached: 2, usd: 0.05 }, stopped: '2 uncached calls and OPENAI_API_KEY is missing' } })
    expect(updateLines(stopped).join('\n')).toContain('**The strong judge did not run:** 2 uncached calls and OPENAI_API_KEY is missing')
    const page = renderOverviewReport({ generatedAt: 'now', steps: ['update'], update: stopped, skipped: [], thisRunUsd: 0, folderUsd: 0, budgetUsd: 3 })
    expect(page).toContain("## A later pass's updates against the bars")
  })
})
