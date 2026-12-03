/**
 * The background measurement's run (`explainer.ts`), with its reads, cache and calls injected: write,
 * check, then either the check tier compared or the strong judge and the score. Each step's answers go
 * through the cache, so a rerun pays only for what is missing; a prompt variant writes again only the
 * stories `only` names and reuses the baseline's checks and verdicts where nothing changed.
 */
import type { Prompt } from '../../lib/promptCache.js'
import { buildBackgroundPrompt } from '../../prompts/background.js'
import type { BackgroundDraft } from '../../schemas/background.js'
import type { FactCheck } from '../../schemas/research.js'
import type { LegacyImport } from '../../services/legacyPool.js'
import {
  backgroundNeeds,
  buildJudgePrompt,
  checkStory,
  compareTiers,
  keptOf,
  needRows,
  prepareStory,
  summarize,
  type Checked,
  type Drafted,
  type Judged,
  type Key,
  type KeptItem,
  type Prepared,
} from './explainerScore.js'

export interface ExplainerOptions {
  /** Only the stories research fell back on, beside their single-source text. */
  fallback: boolean
  /** The fact check's tier on the background sentences; `medium` compares with the small tier's checks and stops. */
  checkTier: 'small' | 'medium'
  /** A prompt variant's name: its own drafts, checks and verdicts beside the baseline's. */
  variant?: string
  /** The stories a variant writes again, by slug (all when absent). */
  only?: string[]
}

export interface ExplainerDeps {
  inputs: { key: Key; storyId: string | null; read: LegacyImport | null; plain: string }[]
  /** The glossary headwords each story would get, by story id. */
  glossaryOf: Map<string, string[]>
  cache: { get<T>(name: string): T | null; put(name: string, value: unknown): void }
  write: (prompt: Prompt) => Promise<{ parsed: BackgroundDraft | null; outcome: string; costUsd: number; model: string }>
  check: (prompt: Prompt) => Promise<{ parsed: FactCheck | null; outcome: string; costUsd: number }>
  /** The strong judge; throws when it gives nothing. */
  judge: (prompt: string) => Promise<Judged>
  /** Called after each step, so the cap's spend is booked to it in `costs`. */
  mark: (step: string) => void
  costs: Record<string, number>
  log: (line: string) => void
}

export interface JudgedRow {
  slug: string
  answer: Judged | null
  outcome: string
  costUsd: number
}

export async function inPool<T, R>(items: T[], n: number, fn: (t: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await fn(items[i]!, i)
      }
    }),
  )
  return out
}

/** The suffix of a run's file names: the check tier when not small, then the variant. */
export const runSuffix = (o: Pick<ExplainerOptions, 'checkTier' | 'variant'>) =>
  [o.checkTier === 'small' ? '' : `-${o.checkTier}`, o.variant ? `-${o.variant}` : ''].join('')

const sameItems = (a: KeptItem[], b: KeptItem[]) => JSON.stringify(a) === JSON.stringify(b)

export async function runExplainer(o: ExplainerOptions, d: ExplainerDeps) {
  const cached = async <T>(name: string, make: () => Promise<T>): Promise<T> => {
    const hit = d.cache.get<T>(name)
    if (hit !== null) return hit
    const value = await make()
    d.cache.put(name, value)
    return value
  }
  const suffix = runSuffix(o)
  const variant = o.variant
  const rewritten = (slug: string) => !variant || !o.only || o.only.includes(slug)

  // ---------- inputs
  const prepared: Prepared[] = []
  const skipped: { slug: string; why: string }[] = []
  for (const { key, storyId, read, plain } of d.inputs) {
    const p = storyId && read ? prepareStory(key, storyId, read, plain, o.fallback) : { why: 'not a published story in the copy' }
    if ('why' in p) skipped.push({ slug: key.slug, why: p.why })
    else prepared.push(p)
  }
  d.log(`stories: ${prepared.length} of ${d.inputs.length}; skipped: ${JSON.stringify(skipped)}`)
  const slugs = prepared.map(p => p.key.slug)

  // ---------- 1 write (a variant writes only the stories `only` names; the others keep the baseline's drafts)
  const baseDrafts = variant ? d.cache.get<Drafted[]>('1-drafts') : null
  const drafts = await cached(variant ? `1-drafts-${variant}` : '1-drafts', async () =>
    inPool(prepared, 6, async (p): Promise<Drafted> => {
      const base = baseDrafts?.find(x => x.slug === p.key.slug)
      if (base && !rewritten(p.key.slug)) return base
      // The background prompt is production's (`prompts/background.ts`), with no earlier stories
      const res = await d.write(buildBackgroundPrompt({ article: p.article, sources: p.briefs, earlier: [] }))
      return { slug: p.key.slug, outcome: res.outcome, costUsd: res.costUsd, model: res.model, draft: res.parsed }
    }),
  )
  d.mark('1 write')

  // ---------- 2 check (a story whose draft is the baseline's takes the baseline's check on that tier)
  const tierSuffix = o.checkTier === 'small' ? '' : `-${o.checkTier}`
  const baseChecks = variant ? d.cache.get<Checked[]>(`2-checks${tierSuffix}`) : null
  const checks = await cached(`2-checks${suffix}`, async () =>
    inPool(prepared, 6, async (p, i) => {
      const base = baseChecks?.find(c => c.slug === p.key.slug)
      if (base && !rewritten(p.key.slug)) return base
      return checkStory(p, drafts[i]!.draft, d.check)
    }),
  )
  d.mark('2 check')

  // ---------- 2b the check tier compared: its checks against the small tier's and the strong judge's verdicts
  if (o.checkTier !== 'small' && !variant) {
    const compare = compareTiers(
      o.checkTier,
      slugs,
      drafts,
      d.cache.get<Checked[]>('2-checks') ?? [],
      checks,
      d.cache.get<JudgedRow[]>('3-judged') ?? [],
      d.costs['2 check'] ?? 0,
    )
    return { kind: 'compare' as const, suffix, compare }
  }

  // ---------- 3 judge (a variant's story whose kept items are the baseline's takes the baseline's verdicts)
  const kept = keptOf(slugs, drafts, checks)
  const baseJudged = variant ? d.cache.get<JudgedRow[]>('3-judged') : null
  const baseKept = variant ? keptOf(slugs, d.cache.get<Drafted[]>('1-drafts') ?? [], d.cache.get<Checked[]>('2-checks') ?? []) : null
  const judged = await cached(`3-judged${suffix}`, async () =>
    inPool(prepared, 2, async (p, i): Promise<JudgedRow> => {
      const base = baseJudged?.find(j => j.slug === p.key.slug)
      if (base && baseKept && sameItems(baseKept[i]!, kept[i]!)) return base
      const needs = backgroundNeeds(p.key)
      if (needs.length === 0 && kept[i]!.length === 0) return { slug: p.key.slug, answer: null, outcome: 'nothing to judge', costUsd: 0 }
      const facts = new Map([...p.facts.entries()].map(([id, f]) => [id, { statement: f.statement, outlet: p.outlets.get(id) ?? '' }]))
      try {
        const answer = await d.judge(buildJudgePrompt(p.article, kept[i]!, facts, needs, d.glossaryOf.get(p.storyId) ?? []))
        return { slug: p.key.slug, answer, outcome: 'ok', costUsd: 0 }
      } catch (err) {
        return { slug: p.key.slug, answer: null, outcome: `error: ${(err as Error).message}`, costUsd: 0 }
      }
    }),
  )
  d.mark('3 judge')

  // ---------- score
  const answers = judged.map(j => j.answer)
  const rows = prepared.flatMap((p, i) => needRows(p.key, answers[i] ?? null))
  const summary = summarize({ stories: prepared.length, skipped, drafts, checks, kept, answers, rows, costs: d.costs })
  const items = prepared.map((p, i) => ({
    slug: p.key.slug,
    kept: kept[i],
    dropped: checks[i]!.sentences.filter(s => s.problems.length > 0),
    judgedItems: answers[i]?.items ?? [],
    judgedSentences: answers[i]?.sentences ?? [],
  }))
  return { kind: 'summary' as const, suffix, summary, items, rows }
}
