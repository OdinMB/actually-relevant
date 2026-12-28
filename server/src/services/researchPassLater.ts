/**
 * A later research pass's article step (`.context/research-passes.md`, "The later pass"; ADR-0068):
 * the judge of each section of the current version against the facts the pass found, the demotions
 * it names, the rewrite of the flagged sections alone (research's repair prompt in an update's
 * framing, merged by `withRepairs`, so every other section stays byte for byte), research's checks
 * and repair rounds on what the rewrite changed, the drops, the new version's projection with every
 * untouched section frozen as readers saw it, and the Update note, checked like a paragraph, with
 * its fixed-line fallback. The rules are `researchPassUpdate.ts`'s. No I/O of its own: the calls are
 * injected, so the `update` eval replays it on planted facts.
 */
import type { z } from 'zod'
import { config } from '../config.js'
import type { Prompt } from '../lib/promptCache.js'
import { sanitizedError } from '../lib/runErrors.js'
import { buildFactCheckPromptParts } from '../prompts/research.js'
import { buildJudgePromptParts, buildNotePrompt, buildUpdateRewritePromptParts, type PassFactBrief } from '../prompts/researchPass.js'
import { factCheckSchema, repairSchema } from '../schemas/research.js'
import { judgeSchema, noteSchema, type JudgeAnswer } from '../schemas/researchPass.js'
import { isPageSection, renameCited, sourceRenames, versionArticle, withFrozen } from './articleVersions.js'
import {
  draftItems,
  dropFailing,
  evidenceFor,
  judgedProblems,
  numberHints,
  withoutWriterNotes,
  type CitationProblem,
  type DraftItem,
  type PoolFact as CitableFact,
} from './researchChecks.js'
import { checkCopying, sourceLines } from './researchCopying.js'
import { buildResearchedStory, type CitedText, type ResearchedSource, type ResearchedStory } from './researchedStory.js'
import {
  citableFacts,
  recheck,
  repairDraft,
  stopReason,
  type CheckContext,
  type CheckPass,
  type CheckState,
  type StepCaller,
  type StepResult,
} from './researchPipeline.js'
import { researchView, usable, type Article, type ArticleVersionData, type Pool, type PoolFact, type VersionChange } from './researchPool.js'
import {
  checkNote,
  demotions,
  fallbackNote,
  NOTE_LABEL,
  NOTE_MAX_WORDS,
  noteFacts,
  rewriteTargets,
  servedNote,
  versionChanges,
  type Demotion,
  type Demotions,
  type RuleFact,
  type SectionJudgment,
} from './researchPassUpdate.js'
import { fitLines, noteLines, type LineFact, type NoteLine } from './researchPassNoteLines.js'
import { repairTargets, storyItems, withRepairs } from './researchRepair.js'

/** The later pass's own steps; its checks and repair rounds are research's (`fact-check`, `rewrite`, `derive`). */
export const LATER_STEPS = ['judge', 'update', 'note'] as const
export type LaterStep = (typeof LATER_STEPS)[number]

/** The tier each later step starts on; the `update` eval decides whether one moves (D6). */
export const LATER_STEP_TIERS: Record<LaterStep, 'small' | 'medium'> = { judge: 'medium', update: 'medium', note: 'medium' }

export type LaterCall = <T>(step: LaterStep, schema: z.ZodType<T>, prompt: Prompt) => Promise<StepResult<T>>

export interface UpdateDeps {
  /** The metered call for the judge, the rewrite and the note, each recorded in the update's record. */
  call: LaterCall
  /** Research's recorded call for the checks and repair rounds of the rewritten sections and the note's fact check. */
  research: StepCaller
  /** Whether an error thrown in the rewrite or its checks may pass on a second attempt (`transientFailure` in production); none, it never does. */
  transient?(err: unknown): boolean
}

export interface UpdateInput {
  /** `YYYY-MM-DD`: the story's day, as the judge reads it. */
  storyDay: string
  /** The story's current version. */
  version: ArticleVersionData
  /** The pool after this pass's searches and fact check, before its demotions. */
  pool: Pick<Pool, 'sources' | 'facts'>
  /** The refs of the facts this pass added. */
  fresh: ReadonlySet<string>
}

/** `unchanged`: nothing to rewrite; `update_failed`: a section that cannot be dropped still failed, and the article stays as it is. */
export type UpdateOutcome = 'updated' | 'unchanged' | 'update_failed' | 'budget' | 'technical'

/** Everything the article step did, stored in the pass's record. */
export interface UpdateRecord {
  calls: (Omit<StepResult<unknown>, 'parsed'> & { step: LaterStep })[]
  /** Each section with the judge's verdict and what code made of it. */
  judgments: SectionJudgment[]
  demoted: Demotion[]
  superseded: Demotions['superseded']
  /** The checks of the rewritten sections, as research records a repair round's. */
  checks: CheckPass[]
  /** What the checks still found once the rounds were done (the dropped sections' among them). */
  problems: CitationProblem[]
  /** The section an `update_failed` failed on. */
  failedOn: string | null
  /**
   * The note served, whether it is the fixed line, what the checks found, and of the notes written,
   * how many the fact check and copying checks ran on (`checked`), how many of those a copying check
   * flagged in any line (`copied`: the eval's copying bar) and how many the fact check found
   * unsupported in any line, before the drop (`unsupported`). Since 2026-11-30 a note is made of
   * lines code wrote and the model chose: `lines` holds each chosen line with its checks' problems
   * and whether it was served (a flagged line is dropped), `factIds` the served note's facts. A
   * record stored before reads `unsupported`, `lines` and `factIds` as absent; one stored before the
   * lines counted every note round written.
   */
  note: {
    text: string
    fallback: boolean
    problems: string[]
    checked: number
    copied: number
    unsupported?: number
    factIds?: string[]
    lines?: CheckedLine[]
  } | null
  /** Why the step failed, safe to store. */
  error: string | null
}

export interface UpdateResult {
  outcome: UpdateOutcome
  /** This pass's demotions, which the pool takes whatever the outcome. */
  demoted: Demotion[]
  /** The new version's article, projection, changes and note, when `updated`. */
  next: { article: Article; research: ResearchedStory; changes: VersionChange[]; note: CitedText } | null
  record: UpdateRecord
  /**
   * For a `technical` outcome on an error thrown in the rewrite or its checks: whether it may pass
   * (`UpdateDeps.transient`). Absent where a call answered with the failure, which the caller's
   * metered call notes.
   */
  transient?: boolean
}

/** An earlier pass's demotion as a problem line: who it was contradicted by, or that an editor dropped it. */
const earlierReason = (f: PoolFact) =>
  f.drop?.reason === 'editor' ? 'an editor dropped it' : `contradicted by ${f.drop?.contradictedBy.join(', ') || 'newer reporting'}`

/** Runs the later pass's article step. Never throws: a failed call is a `technical` or `budget` outcome. */
export async function updateArticle(input: UpdateInput, deps: UpdateDeps): Promise<UpdateResult> {
  const record: UpdateRecord = { calls: [], judgments: [], demoted: [], superseded: [], checks: [], problems: [], failedOn: null, note: null, error: null }
  const done = (outcome: UpdateOutcome, next: UpdateResult['next'] = null): UpdateResult => ({ outcome, demoted: record.demoted, next, record })
  const call: LaterCall = async (step, schema, prompt) => {
    const res = await deps.call(step, schema, prompt)
    const { parsed: _parsed, ...rest } = res
    record.calls.push({ ...rest, step })
    return res
  }
  let skipped = false
  const research: StepCaller = async (step, schema, prompt) => {
    const res = await deps.research(step, schema, prompt)
    if (res.outcome === 'skipped') skipped = true
    return res
  }

  const article = versionArticle(input.version, input.pool)
  const sources = new Map(input.pool.sources.map(s => [s.ref, s]))
  const brief = (f: PoolFact): PassFactBrief => {
    const s = sources.get(f.sourceRef)
    return {
      id: f.ref,
      statement: f.statement,
      measures: f.measures,
      supportingSentence: f.supportingSentence,
      outlet: s?.outlet ?? '',
      date: s?.date ?? null,
      asOf: f.structured?.asOf ?? null,
    }
  }
  const rule = (fs: PoolFact[]) => new Map<string, RuleFact>(fs.map(f => [f.ref, { measures: f.measures, asOf: f.structured?.asOf ?? null }]))
  const fresh = input.pool.facts.filter(f => input.fresh.has(f.ref) && usable(f) && sources.get(f.sourceRef)?.origin !== 'earlier')
  const old = input.pool.facts.filter(f => !input.fresh.has(f.ref) && usable(f))

  // The judge, when the pass found anything: nothing new can make a section wrong
  let judged: JudgeAnswer = { turningPoints: [], sections: [], contradicted: [] }
  if (fresh.length > 0) {
    const items = draftItems(article)
    const citedIds = new Set(items.flatMap(i => i.factIds))
    const res = await call(
      'judge',
      judgeSchema,
      buildJudgePromptParts({
        storyDay: input.storyDay,
        sections: items.map(i => ({ label: i.label, text: i.text, factIds: i.cited ? i.factIds : null })),
        cited: input.pool.facts.filter(f => citedIds.has(f.ref)).map(brief),
        fresh: fresh.map(brief),
      }),
    )
    if (res.outcome === 'skipped') return done('budget')
    if (res.parsed === null) {
      record.error = `judge: ${res.outcome}`
      return done('technical')
    }
    judged = res.parsed
  }

  const d = demotions(judged.contradicted, { old: rule(old), fresh: rule(fresh) })
  record.demoted = d.demoted
  record.superseded = d.superseded
  const demotedNow = new Map(d.demoted.map(x => [x.ref, x]))
  const pool = { sources: input.pool.sources, facts: input.pool.facts.map(f => (demotedNow.has(f.ref) ? { ...f, status: 'demoted' as const } : f)) }
  const demoted = new Map(pool.facts.filter(f => f.status === 'demoted').map(f => [f.ref, demotedNow.get(f.ref)?.reason ?? earlierReason(f)]))
  const freshRefs = new Set(fresh.map(f => f.ref))
  const plan = rewriteTargets(article, judged.sections, { fresh: freshRefs, demoted }, judged.turningPoints)
  record.judgments = plan.judgments
  if (plan.targets.length === 0) return done('unchanged')

  // The rewrite of the targets alone, then research's checks and rounds on what it changed
  const writable = researchView(pool, usable)
  const ctx: CheckContext = { facts: citableFacts(writable.sources, writable.earlier), sources: researchView(pool).sources, call: research }
  const state: CheckState<Article> = { draft: article, checks: [], problems: plan.standing, rewritten: false }
  let repaired: Article
  try {
    const targets = repairTargets(article, plan.targets)
    const res = await call(
      'update',
      repairSchema,
      buildUpdateRewritePromptParts({ sources: writable.sources, earlier: writable.earlier, story: storyItems(article), repairs: targets }),
    )
    if (res.outcome === 'skipped') return done('budget')
    if (res.parsed === null) {
      record.error = `update: ${res.outcome}`
      return done('technical')
    }
    state.rewritten = true
    const merged = withRepairs(article, withoutWriterNotes(res.parsed), targets)
    let current = article
    if (merged.rewritten.length > 0) {
      if (!(await recheck(merged.draft, merged.rewritten, ctx, state))) return done('budget')
      current = merged.draft
    }
    repaired = await repairDraft(current, writable, ctx, state)
    if (skipped) return done('budget')
  } catch (err) {
    // A check's stop is a call that answered with its failure; any other error was thrown, and is stored by name
    const stop = stopReason(err)
    record.error = stop ?? sanitizedError(err)
    if (skipped) return done('budget')
    return stop === null ? { ...done('technical'), transient: deps.transient?.(err) ?? false } : done('technical')
  } finally {
    record.checks = state.checks
    record.problems = state.problems
  }

  // Sections still failing are dropped, unless the article cannot do without one: it then stays as it is
  const kept = dropFailing(repaired, state.problems)
  if ('failed' in kept) {
    record.failedOn = kept.failedOn
    record.error = kept.failed
    return done('update_failed')
  }
  const failing = new Set(state.problems.map(p => p.label))
  const dropped = new Set(
    draftItems(repaired)
      .filter(i => i.cited && failing.has(i.label))
      .map(i => i.label),
  )
  const final = kept.draft
  // The quote is never rewritten: it keeps the source readers saw it credited to
  const built = {
    ...buildResearchedStory({ draft: final, sources: writable.sources, earlier: writable.earlier }),
    quoteSourceId: input.version.research.quoteSourceId,
  }
  const { changes, frozen } = versionChanges({ article, research: input.version.research }, { article: final, research: built }, dropped)
  if (changes.length === 0) return done('unchanged')

  const contradictors = new Map(
    pool.facts.filter(f => f.status === 'demoted').map(f => [f.ref, demotedNow.get(f.ref)?.contradictedBy ?? f.drop?.contradictedBy ?? []]),
  )
  const written = await writeNote(
    {
      before: article,
      article: final,
      changes,
      plan: plan.judgments,
      fresh: freshRefs,
      contradictors,
      demotedNow,
      superseded: d.superseded,
      pool,
      ctx,
      call,
      research,
    },
    record,
  )
  // The note cites by the pool's ids, as the rebuilt sections do: both take the same new ids where the
  // version before gave one to another source, and the version lists the note's sources with its own
  const next = { ...built, sources: [...built.sources, ...written.sources.filter(s => !built.sources.some(b => b.id === s.id))] }
  const note = renameCited(written.note, sourceRenames(next, input.version.research))
  const projection = withFrozen(next, input.version.research, frozen, [note])
  return done('updated', { article: final, research: projection, changes, note })
}

/** The note with its citations, and the sources it cites besides the original (pool refs as ids). */
interface CitedNote {
  note: CitedText
  sources: ResearchedSource[]
}

interface NoteContext {
  /** The article before this update, whose rewritten sections' facts the note may cite for what changed. */
  before: Article
  article: Article
  changes: VersionChange[]
  plan: SectionJudgment[]
  fresh: ReadonlySet<string>
  /** Every demoted fact of the pool, with the facts that contradicted it. */
  contradictors: ReadonlyMap<string, readonly string[]>
  demotedNow: ReadonlyMap<string, Demotion>
  superseded: Demotions['superseded']
  pool: Pick<Pool, 'sources' | 'facts'>
  ctx: CheckContext
  call: LaterCall
  research: StepCaller
}

/**
 * The Update note: lines code writes from the records of the facts the changes rest on (`noteFacts`,
 * then `noteLines`: the value now, the earlier value, the credit and the date each fact's sentence
 * states), of which the model chooses some and their order (`buildNotePrompt`), at most
 * `NOTE_MAX_WORDS` words (`fitLines`). Each chosen line then goes through research's fact check and
 * both copying checks as an item of its own, and **a line any check flags is dropped**, the rest
 * served (the owner's approval of 2026-11-30); the note is the fixed line (`fallbackNote`) only when no
 * line is left, when what is left fails the code checks (`checkNote`), when there is no line to choose
 * or the budget or a failed call leaves none chosen. A note that names not every change, or lost a
 * line, is served with code's closing sentence (`servedNote`), which no check reads.
 */
async function writeNote(n: NoteContext, record: UpdateRecord): Promise<CitedNote> {
  const now = new Map(draftItems(n.article).map(i => [i.label, i]))
  const was = new Map(draftItems(n.before).map(i => [i.label, i]))
  const rewritten = n.changes.filter(c => c.after !== null)
  const founding = n.plan.flatMap(j => j.founding)
  const links = noteFacts({
    after: rewritten.flatMap(c => now.get(c.section)?.factIds ?? []),
    founding,
    before: rewritten.flatMap(c => was.get(c.from)?.factIds ?? []),
    demoted: n.contradictors,
    superseded: n.superseded,
  })
  const offered = links.map(l => l.ref)
  const byRef = new Map(n.pool.facts.map(f => [f.ref, f]))
  const sources = new Map(n.pool.sources.map(s => [s.ref, s]))
  const facts: LineFact[] = links.flatMap(l => {
    const f = byRef.get(l.ref)
    const s = f && sources.get(f.sourceRef)
    if (!f || !s) return []
    return [
      {
        ref: l.ref,
        statement: f.statement,
        support: f.supportingSentence,
        outlet: s.outlet,
        record: f.structured,
        fresh: n.fresh.has(l.ref),
        corrects: l.corrects,
        newerThan: l.newerThan,
      },
    ]
  })
  // The changed sections resting on each fact: those citing it now or before, and those it founded
  const resting = new Map<string, Set<string>>()
  for (const c of n.changes) {
    const refs = [
      ...(c.after !== null ? (now.get(c.section)?.factIds ?? []) : []),
      ...(was.get(c.from)?.factIds ?? []),
      ...(n.plan.find(j => j.label === c.from)?.founding ?? []),
    ]
    for (const ref of refs) resting.set(ref, (resting.get(ref) ?? new Set()).add(c.section))
  }
  // A line code's own copying check refuses (a long statement repeats its fact's words) is not offered: it could only be dropped
  const refused: string[] = []
  const lines = noteLines(facts, ref => [...(resting.get(ref) ?? [])]).filter(l => {
    const item: DraftItem = { part: 'note', label: NOTE_LABEL, text: l.text, cited: true, factIds: l.factIds }
    const found = checkCopying([item], n.ctx.sources, config.research.copiedRunWords).problems
    refused.push(...found.map(p => `not offered: "${l.text}" ${p.problem}`))
    return found.length === 0
  })
  // The note may cite the demoted facts it is offered, so its checks read them beside the usable ones
  const view = researchView(n.pool, f => usable(f) || n.contradictors.has(f.ref))
  const checkFacts = citableFacts(view.sources, view.earlier)
  const changes = n.changes.map(c => ({ label: c.section, before: c.before?.text ?? '', after: c.after?.text ?? null }))
  const cite = (text: string, factIds: string[]): CitedNote => {
    const built = buildResearchedStory({ draft: { story: [], whyThisMatters: [{ text, factIds }], caveats: [], quoteSourceId: '' }, ...view })
    return { note: built.whyThisMatters[0]!, sources: built.sources.filter(s => s.origin !== 'original') }
  }
  const counts = { checked: 0, copied: 0, unsupported: 0 }
  let checked: CheckedLine[] = []

  // The fixed line, citing the new or demoted facts the changed sections rest on, and naming their outlets
  const fixed = (problems: string[]): CitedNote => {
    const newer = offered.filter(ref => n.fresh.has(ref) || n.contradictors.has(ref))
    const outletRefs = [...newer, ...founding.flatMap(ref => (n.fresh.has(ref) ? [ref] : (n.demotedNow.get(ref)?.contradictedBy ?? [])))]
    const outlets = outletRefs.flatMap(ref => {
      const f = byRef.get(ref)
      return f && !n.contradictors.has(ref) ? [sources.get(f.sourceRef)?.outlet ?? ''] : []
    })
    const text = fallbackNote(n.changes, outlets)
    record.note = { text, fallback: true, problems: [...refused, ...problems], ...counts, lines: checked }
    return cite(text, newer)
  }

  if (lines.length === 0) return fixed(['no fact found since gives a line'])
  const res = await n.call('note', noteSchema, buildNotePrompt({ changes, lines }))
  if (res.parsed === null) return fixed([`note: ${res.outcome}`])
  const fit = fitLines(lines, res.parsed.lines, NOTE_MAX_WORDS)
  if (fit.kept.length === 0) return fixed(['no line chosen'])
  const found = await checkedLines(fit.kept, checkFacts, n.ctx, n.research)
  if (found === 'skipped') return fixed(['the budget skipped the fact check'])
  counts.checked = 1
  if (found.some(l => l.problems.some(p => p.kind === 'copying'))) counts.copied = 1
  if (found.some(l => l.problems.some(p => p.kind === 'fact'))) counts.unsupported = 1
  const kept = fit.kept.filter((_, i) => found[i]!.problems.length === 0)
  checked = found.map((l, i) => ({ ...l, served: found[i]!.problems.length === 0 }))
  const problems = found.flatMap(l => l.problems.map(p => `"${l.text}" ${p.problem}`))
  if (kept.length === 0) return fixed(problems)
  const text = kept.map(l => l.text).join(' ')
  const factIds = [...new Set(kept.flatMap(l => l.factIds))]
  const coded = checkNote({ text, factIds }, { known: new Set(facts.map(f => f.ref)), fresh: n.fresh, demoted: new Set(n.contradictors.keys()) })
  if (coded.length > 0) {
    checked = checked.map(l => ({ ...l, served: false }))
    return fixed([...problems, ...coded])
  }
  // Every change named: the model says so, nothing chosen was left out or dropped, and each changed page section rests on a line served
  const covered = new Set(kept.flatMap(l => l.sections))
  const every =
    res.parsed.namesEveryChange && !fit.trimmed && kept.length === fit.kept.length && n.changes.every(c => !isPageSection(c.section) || covered.has(c.section))
  const served = servedNote(text, every)
  record.note = { text: served, fallback: false, problems: [...refused, ...problems], ...counts, factIds, lines: checked }
  return cite(served, factIds)
}

/** A note line as its checks left it: its text and facts, what they found, and whether it was served. */
export interface CheckedLine {
  text: string
  factIds: string[]
  /** `fact`: the fact check found it unsupported; `copying`: a copying check flagged it; `failed`: the fact-check call gave no answer. */
  problems: { problem: string; kind: 'fact' | 'copying' | 'failed' }[]
  served: boolean
}

/**
 * Research's fact check and both copying checks on each line as an item of its own (labels "Update
 * note 1", "Update note 2", …), in one fact-check call: each line's problems (a failed call is a
 * problem of every line, not a verdict that it is unsupported); `skipped` when the budget skipped it.
 */
async function checkedLines(
  chosen: NoteLine[],
  facts: ReadonlyMap<string, CitableFact>,
  ctx: CheckContext,
  call: StepCaller,
): Promise<Omit<CheckedLine, 'served'>[] | 'skipped'> {
  const items = chosen.map((l, i) => {
    const item: DraftItem = { part: 'note', label: `${NOTE_LABEL} ${i + 1}`, text: l.text, cited: true, factIds: l.factIds }
    const evidence = evidenceFor(l.factIds, facts)
    return { item, evidence, numberHints: numberHints(l.text, evidence) }
  })
  const lines = sourceLines(ctx.sources)
  const copying = checkCopying(
    items.map(i => i.item),
    ctx.sources,
    config.research.copiedRunWords,
  )
  const res = await call(
    'fact-check',
    factCheckSchema,
    buildFactCheckPromptParts(
      items.map(i => ({ label: i.item.label, text: i.item.text, facts: i.evidence, numbersNotFound: i.numberHints })),
      lines,
      [...facts.values()],
    ),
  )
  if (res.outcome === 'skipped') return 'skipped'
  const judged = res.parsed === null ? [] : judgedProblems(res.parsed, items, lines)
  return items.map(({ item }, i) => ({
    text: chosen[i]!.text,
    factIds: chosen[i]!.factIds,
    problems: [
      ...copying.problems.filter(p => p.label === item.label).map(p => ({ problem: p.problem, kind: 'copying' as const })),
      ...judged.filter(p => p.label === item.label).map(p => ({ problem: p.problem, kind: p.kind })),
      ...(res.parsed === null ? [{ problem: `fact-check: ${res.outcome}`, kind: 'failed' as const }] : []),
    ],
  }))
}
