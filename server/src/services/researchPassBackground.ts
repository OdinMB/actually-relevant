/**
 * A research pass's background step (`.context/research-passes.md`, "Background"): after the article,
 * at most three short items the article relies on but does not explain (a term, the central figure's
 * baseline, a precedent), each of one or two sentences written from the pool's supported facts alone,
 * never a search. Each sentence goes through research's checks as an article item: it cites at least
 * one known fact, copies no source (`checkCopying` at `config.research.copiedRunWords`), and passes
 * research's fact check with its copying rules, all sentences in one call. A failing sentence is
 * dropped; an item with none left is not kept. A failure or a budget skip leaves no background and
 * never holds the article; a later pass whose step failed keeps the background its version had
 * (`keptBackground`). Pure: the metered call is injected, as the pass's other steps' are.
 */
import type { z } from 'zod'
import { config } from '../config.js'
import type { Prompt } from '../lib/promptCache.js'
import { BACKGROUND_PROMPT_VERSION, buildBackgroundPrompt } from '../prompts/background.js'
import { buildFactCheckPromptParts } from '../prompts/research.js'
import { backgroundSchema, type BackgroundDraft, type BackgroundKind } from '../schemas/background.js'
import { factCheckSchema, type FactCheck } from '../schemas/research.js'
import type { BackgroundItem } from './researchedStory.js'
import { evidenceFor, judgedProblems, numberHints, unjudgedLabels, type CheckedDraftItem, type PoolFact } from './researchChecks.js'
import { checkCopying, sourceLines, type WordingSource } from './researchCopying.js'
import type { ResearchEarlier, ResearchSource, StepCall, StepResult } from './researchPipeline.js'
import type { Article } from './researchPool.js'
import type { ModelTier } from './structuredCall.js'

/**
 * Whether passes write a Background section: a code constant, not a setting (the plan's switch, so
 * the step can be turned off without touching passes). False: the step makes no call and records `off`.
 */
export const BACKGROUND_ON: boolean = true

export const BACKGROUND_STEPS = ['background', 'background-check'] as const
export type BackgroundStep = (typeof BACKGROUND_STEPS)[number]

/**
 * The write on the large tier and the check on the small tier, research's own, as measured. The
 * medium tier was measured on the check on 2026-12-03 and not taken: it let both unsupported
 * general-knowledge sentences through as the small tier did, and dropped 6 sentences the strong judge
 * found supported, each as a close rendering (`.context/eval-baselines.md`, "Background in the article").
 */
export const BACKGROUND_STEP_TIERS: Record<BackgroundStep, ModelTier> = { background: 'large', 'background-check': 'small' }

export type BackgroundCall = <T>(step: BackgroundStep, schema: z.ZodType<T>, prompt: Prompt) => Promise<StepResult<T>>

/**
 * What became of the background: written (at least one item kept), none (nothing written or nothing
 * passed), failed (a call gave nothing), budget (a call was skipped), or off (`BACKGROUND_ON` false).
 * A pass that made no version records none at all (`background: null`).
 */
export type BackgroundOutcome = 'written' | 'none' | 'failed' | 'budget' | 'off'

export interface BackgroundRecord {
  outcome: BackgroundOutcome
  promptVersion: string | null
  calls: (Omit<StepCall, 'step'> & { step: BackgroundStep })[]
  /** Every sentence drafted, with the problems that dropped it (none for a kept one). */
  drafted: { item: number; subject: string; kind: BackgroundKind; text: string; factIds: string[]; problems: string[] }[]
  /** Why a call failed, safe to store. */
  error: string | null
}

export const emptyBackgroundRecord = (outcome: BackgroundOutcome): BackgroundRecord => ({
  outcome,
  promptVersion: null,
  calls: [],
  drafted: [],
  error: null,
})

/** What the step reads: the pool's pages with their usable facts, our earlier stories with theirs, and every page for the copying check. */
export interface BackgroundFacts {
  sources: ResearchSource[]
  earlier: ResearchEarlier[]
  /** Every page with all its facts, as the article's copying check reads them. */
  wording: WordingSource[]
}

/** The article as the step reads it: its paragraphs, then its "Why This Matters" bullets. */
export const articleText = (article: Pick<Article, 'story' | 'whyThisMatters'>): string =>
  [...article.story.map(p => p.text), ...article.whyThisMatters.map(w => `- ${w.text}`)].filter(Boolean).join('\n\n')

const sentenceLabel = (item: number, sentence: number) => `Background ${item + 1} sentence ${sentence + 1}`

/**
 * Writes and checks the background of one article. `items` is null when a call failed or was
 * skipped (the record says which), else the kept items, empty when none passed.
 */
export async function writeBackground(
  article: Pick<Article, 'story' | 'whyThisMatters'>,
  facts: BackgroundFacts,
  call: BackgroundCall,
): Promise<{ items: BackgroundItem[] | null; record: BackgroundRecord }> {
  const record: BackgroundRecord = { ...emptyBackgroundRecord('none'), promptVersion: BACKGROUND_PROMPT_VERSION }
  const recorded = async <T>(step: BackgroundStep, schema: z.ZodType<T>, prompt: Prompt) => {
    const res = await call(step, schema, prompt)
    record.calls.push({ step, outcome: res.outcome, usage: res.usage, costUsd: res.costUsd, model: res.model })
    return res
  }
  const stop = (res: StepResult<unknown>, what: string) => {
    record.outcome = res.outcome === 'skipped' ? 'budget' : 'failed'
    record.error = res.outcome === 'skipped' ? null : `${what}: ${res.outcome}`
    return { items: null, record }
  }

  const written = await recorded<BackgroundDraft>(
    'background',
    backgroundSchema,
    buildBackgroundPrompt({ article: articleText(article), sources: facts.sources, earlier: facts.earlier }),
  )
  if (written.outcome !== 'ok' || !written.parsed) return stop(written, 'background')
  const drafts = written.parsed.items.slice(0, 3).map(i => ({ ...i, sentences: i.sentences.slice(0, 2) }))

  const known = new Map<string, PoolFact>([...facts.sources, ...facts.earlier].flatMap(s => s.facts.map(f => [f.id, f] as const)))
  const checked = await checkBackground(drafts, known, facts.wording, prompt => recorded<FactCheck>('background-check', factCheckSchema, prompt))
  if ('failed' in checked) return stop(checked.failed, 'background check')
  record.drafted = checked.drafted
  const kept = drafts
    .map((it, ii) => ({
      subject: it.subject.trim(),
      kind: it.kind,
      sentences: record.drafted.filter(d => d.item === ii && d.problems.length === 0).map(d => ({ text: d.text, factIds: d.factIds })),
    }))
    .filter(it => it.sentences.length > 0)
  record.outcome = kept.length > 0 ? 'written' : 'none'
  return { items: kept, record }
}

export type BackgroundSentence = BackgroundRecord['drafted'][number]

/**
 * Research's checks on drafted background sentences, as an article's items are checked: each must
 * cite at least one known fact, copy no source, and pass the fact check (one call for all of them,
 * none when nothing was drafted). Each sentence comes back with the problems that drop it, or
 * `failed` with the check call's result when it gave nothing. The measurement replays it on another
 * tier (`scripts/eval/explainer.ts`).
 */
export async function checkBackground<R extends { parsed: FactCheck | null; outcome: string }>(
  drafts: BackgroundDraft['items'],
  known: Map<string, PoolFact>,
  wording: WordingSource[],
  check: (prompt: Prompt) => Promise<R>,
): Promise<{ drafted: BackgroundSentence[] } | { failed: R }> {
  const flat = drafts.flatMap((it, ii) => it.sentences.map((s, si) => ({ ii, label: sentenceLabel(ii, si), ...s })))
  if (flat.length === 0) return { drafted: [] }
  const items: CheckedDraftItem[] = flat.map(s => {
    const evidence = evidenceFor(s.factIds, known)
    return { item: { part: 'story', label: s.label, text: s.text, cited: true, factIds: s.factIds }, evidence, numberHints: numberHints(s.text, evidence) }
  })
  const lines = sourceLines(wording)
  const copying = checkCopying(
    items.map(x => x.item),
    wording,
    config.research.copiedRunWords,
  ).problems
  const res = await check(
    buildFactCheckPromptParts(
      items.map(x => ({ label: x.item.label, text: x.item.text, facts: x.evidence, numbersNotFound: x.numberHints })),
      lines,
      [...known.values()],
    ),
  )
  if (res.outcome !== 'ok' || !res.parsed) return { failed: res }
  const unjudged = new Set(unjudgedLabels(res.parsed, items))
  const judged = judgedProblems(res.parsed, items, lines)
  return {
    drafted: flat.map(s => ({
      item: s.ii,
      subject: drafts[s.ii]!.subject,
      kind: drafts[s.ii]!.kind,
      text: s.text,
      factIds: s.factIds,
      problems: [
        ...(s.factIds.length === 0 ? ['cites no fact'] : []),
        ...s.factIds.filter(id => !known.has(id)).map(id => `cites ${id}, which does not exist`),
        ...copying.filter(c => c.label === s.label).map(c => c.problem),
        ...judged.filter(c => c.label === s.label).map(c => c.problem),
        ...(unjudged.has(s.label) ? ['the fact check gave no verdict'] : []),
      ],
    })),
  }
}

/**
 * The background a later pass keeps from its version when the pool did not change, or when its own
 * step failed: each sentence whose cited facts are all still usable, each item that keeps one. Null
 * when the version had none.
 */
export function keptBackground(items: BackgroundItem[] | null | undefined, isUsable: (ref: string) => boolean): BackgroundItem[] | null {
  if (!items) return null
  return items
    .map(it => ({ ...it, sentences: it.sentences.filter(s => s.factIds.length > 0 && s.factIds.every(isUsable)) }))
    .filter(it => it.sentences.length > 0)
}
