/**
 * The coverage steps measured on their own (`eval:research --coverage <folder>`): production's
 * `extractCoverage` as a first pass runs it (own sources, queries, the search and the second search,
 * opt-outs and the filter, the extraction with the structured fields), on another folder's sample,
 * that folder's caches read and never written, and nothing after it. Its rate is the step's own: the
 * stories that reach the write with at least one usable report besides the article (the owner's step
 * principle, 2026-12-01). The report renders that rate, each story's outcome and second query, and
 * each second search's kept sources with their first fact, for a reader to check they report the
 * story's event. The report is pure.
 */
import { extractCoverage, fallbackOf, emptyResearch, recordingCall, type StoryResearch } from '../../../services/researchPipeline.js'
import type { FallbackCategory } from '../../../services/researchChecks.js'
import type { ResearchStory } from '../../../services/researchInput.js'
import type { SuiteContext } from '../types.js'
import { passCall, type SearchClient } from './pipeline.js'
import { dropTotals, wilson } from './report.js'

export type CoverageOutcome = 'reached' | FallbackCategory | 'budget'

export interface CoverageRun {
  story: { id: string; title: string; slug: string | null }
  outcome: CoverageOutcome
  /** The stop's reason; null for a story that reached the write. */
  stop: string | null
  research: StoryResearch
}

/** A first pass's coverage steps on one story, through the eval context. Never throws. */
export async function coverageInEval(story: ResearchStory, d: { ctx: SuiteContext; tavily: SearchClient; latestDate?: string }): Promise<CoverageRun> {
  const r = emptyResearch(story.id, false)
  const raw = passCall(d.ctx)
  const call = recordingCall(raw, r)
  const head = { story: { id: story.id, title: story.published.title, slug: story.slug }, research: r }
  try {
    // A first pass's request, byte for byte: its extraction asks for the structured fields, its pool is empty
    await extractCoverage(story, { call: raw, tavily: d.tavily, relevanceMin: 0, latestDate: d.latestDate }, call, r, { structured: true })
    return { ...head, outcome: 'reached', stop: null }
  } catch (err) {
    const f = fallbackOf(err)
    return { ...head, outcome: f.failed === 'budget' ? 'budget' : f.category, stop: f.failed }
  }
}

export function coverageRate(runs: CoverageRun[]) {
  const reached = runs.filter(r => r.outcome === 'reached').length
  const byOutcome = new Map<CoverageOutcome, number>()
  for (const r of runs.filter(r => r.outcome !== 'reached')) byOutcome.set(r.outcome, (byOutcome.get(r.outcome) ?? 0) + 1)
  const seconds = runs.filter(r => r.research.searches.some(s => s.second))
  return {
    reached,
    total: runs.length,
    ...wilson(reached, runs.length),
    byOutcome: [...byOutcome.entries()].sort((a, b) => b[1] - a[1]),
    second: { made: seconds.length, reached: seconds.filter(r => r.outcome === 'reached').length },
  }
}

const usd = (v: number) => `$${v.toFixed(4)}`
const pct = (x: number | null) => (x === null ? '—' : `${(100 * x).toFixed(1)}%`)
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\s+/g, ' ')

export interface CoverageReportInput {
  generatedAt: string
  from: string
  runs: CoverageRun[]
  thisRunUsd: number
  liveSearches: number
  liveCredits: number
}

export function renderCoverageReport(input: CoverageReportInput): string {
  const { runs } = input
  const rate = coverageRate(runs)
  const secondQuery = (r: CoverageRun) => r.research.searches.find(s => s.second)?.query ?? '—'
  const out: string[] = [
    '# Coverage measurement (eval:research --coverage)',
    '',
    `Generated ${input.generatedAt}. The coverage steps of a first pass (own sources, queries, searches, filter, extraction) on ${runs.length} stories of ${input.from}'s sample, its caches read and never written; nothing after the extraction runs. This run: model calls ${usd(input.thisRunUsd)}, ${input.liveSearches} live searches (${input.liveCredits} credits).`,
    '',
    '## The step’s rate',
    '',
    `Reached the write with at least one usable report besides the article: ${rate.reached} of ${rate.total} (${pct(rate.total === 0 ? null : rate.reached / rate.total)}; Wilson 95% ${pct(rate.low)}–${pct(rate.high)}).`,
    `Stopped before the write: ${rate.byOutcome.length === 0 ? 'none' : rate.byOutcome.map(([o, k]) => `\`${o}\` ${k}`).join(', ')}.`,
    `Second searches: made for ${rate.second.made} stories, ${rate.second.reached} of them reached the write.`,
    '',
    '## Per story',
    '',
    '| # | Story | Outcome | Second search | Sources kept |',
    '|---|---|---|---|---|',
    ...runs.map(
      (r, i) =>
        `| ${i + 1} | ${cell(r.story.title)} | ${r.outcome} | ${cell(secondQuery(r))} | ${cell(r.research.sources.map(s => s.outlet).join(', ') || '—')} |`,
    ),
    '',
    '## Second searches',
    '',
    'Each story whose first search left no usable report: its queries, then the sources kept with each one’s first fact, to check they report the story’s own event.',
  ]
  for (const r of runs.filter(x => x.research.searches.some(s => s.second))) {
    out.push('', `### ${r.story.title} (${r.outcome})`, '')
    for (const s of r.research.searches) out.push(`- ${s.second ? 'Second' : 'First'} search: “${s.query}” (${s.language}), ${s.results} results`)
    for (const s of r.research.sources)
      out.push(`- ${s.id} ${s.outlet} · [${s.url}](${s.url}) · ${s.relation} · ${s.kind}: ${s.facts[0]?.statement ?? '(no fact)'}`)
  }
  const drops = dropTotals(runs.map(r => r.research))
  out.push('', '## Dropped sources', '', '| Dropped because | Sources |', '|---|---|')
  for (const [kind, k] of Object.entries(drops)) out.push(`| ${kind} | ${k} |`)
  return `${out.join('\n')}\n`
}
