/**
 * The `pass-pool` step (`.context/model-eval.md`, "Overview evals"; plan "Evals and bars"): production's
 * first research pass (`passInEval`) run in memory on the must entries the stands' checkpoints read
 * (`checkpointStories`: the newest few at each checkpoint, not every must entry, to keep the eval's
 * research spend small), so the `stands` and `replay` steps have evidence of the kind production would
 * offer once passes have run on those stories. Its searches end on each story's day, as the `context`
 * step's do; it writes nothing. The resulting pools' usable, structured page facts go to those steps
 * as members' facts, each with an id of its own (a fact a pass found in memory has none); the members
 * not researched offer none. The same pools, as context reads them (`cardFacts`), are what
 * `--facts pool` samples for the fact check, and with the figures each pass's figure check removed
 * (`record.context.removedFigures`) for the figure check. The `update` step takes each pass's version 1
 * and pool too (`poolUpdateStory`), its fact check's verdicts as they are; a pass that kept no draft
 * gives it none. With `--pool-stories update` it researches every must entry `update` reads in the
 * half instead (`passPoolStories`), for `update` alone. Run 1 only: the pools are the steps' input,
 * not a measure. Stories start only while the budget covers one more first pass.
 */
import { createHash } from 'node:crypto'
import type { PassInput, PassResult } from '../../../services/researchPass.js'
import type { MemberFact } from '../../../services/overviewStands.js'
import { cardFacts } from '../../../services/researchPool.js'
import type { SearchClient } from '../research/pipeline.js'
import { passInEval } from '../research/pipeline.js'
import { runStories, type SkippedStory } from '../research/storyQueue.js'
import type { PoolStoryScope } from '../options.js'
import type { SuiteContext } from '../types.js'
import { FIRST_PASS_RESERVE_USD } from './context.js'
import type { StoryFacts } from './contextFacts.js'
import { inDevelopmentHalf, isLabelDevelopment } from './developmentHalves.js'
import type { KeyFile } from './keyFiles.js'
import { mustEntriesOn, type AnswerKey } from './keySchema.js'
import { checkpointsOf } from './replayScore.js'
import { updateSlugs, type UpdateStory } from './updateFixtures.js'

/**
 * Must entries researched for each stands checkpoint: the newest this many published on or before
 * its day. Three keep every checkpoint's evidence from more than one story (each first pass gives
 * several facts) while the judged half needs 38 first passes instead of its 121 must entries.
 */
export const MEMBERS_PER_CHECKPOINT = 3

/**
 * The must entries a development's stands checkpoints read most (`checkpointsOf`, on the base must
 * entries, so no checkpoint moves): at each, the newest `perCheckpoint` it holds on that day under the
 * center in force (`mustEntriesOn`), the key's order breaking a tie of days; each once, in the key's
 * order, a center's after the base ones. Pure.
 */
export function checkpointStories(key: AnswerKey, perCheckpoint: number = MEMBERS_PER_CHECKPOINT): string[] {
  const read = new Set(checkpointsOf(key).flatMap(p => mustEntriesOn(key, p.day).slice(-perCheckpoint)))
  return [...key.entries, ...key.centers.flatMap(c => c.entries)].filter(e => read.has(e)).map(e => e.slug)
}

export interface PassPoolOptions {
  ctx: SuiteContext
  tavily: SearchClient
  files: KeyFile[]
  half: 'tune' | 'judge' | 'all'
  /** Which stories it researches (`POOL_STORY_SCOPES`); the checkpoint stories when absent. */
  scope?: PoolStoryScope
  /** A first pass's input per slug (`loadPassInputsBySlug`, cached), null for a story with none. */
  inputs(slugs: string[]): Promise<Map<string, PassInput | null>>
  relevanceMin: number
  concurrency: number
  budgetUsd: number
  spentUsd: () => number
  limit?: number
}

export interface PassPoolReport {
  /** The must entries of the half's developments, of which `stories` are the ones the checkpoints read (with `scope` `update`: the update step's must entries in the half). */
  mustEntries: number
  /** Which stories it researched; the checkpoint stories when absent. */
  scope?: PoolStoryScope
  stories: number
  /** Stories whose pass gave at least one offerable fact. */
  withFacts: number
  facts: number
  skipped: SkippedStory[]
  left: { what: string; reason: string }[]
  costUsd: number
}

/** A pool's offerable facts as members' facts: page facts only, each with its row id or one made for it. */
export function poolMemberFacts(storyId: string, pool: { sources: MemberFact['source'][]; facts: MemberFact['fact'][] }): MemberFact[] {
  return pool.facts.flatMap(f => {
    const source = pool.sources.find(s => s.ref === f.sourceRef)
    if (!source || source.origin === 'earlier') return []
    return [{ storyId, published: true, fact: { ...f, id: f.id ?? `${storyId}:${f.ref}` }, source }]
  })
}

/** A first pass as the `update` step reads a story: its version 1 and its pool, the pass's verdicts as they are; null when it kept no draft. Pure. */
export function poolUpdateStory(slug: string, storyDay: string, pass: Pick<PassResult, 'version' | 'pool'>): UpdateStory | null {
  if (!pass.version) return null
  return { slug, storyDay, version: pass.version, pool: { sources: pass.pool.sources, facts: pass.pool.facts } }
}

/** The salt of `spreadOrder`'s hash: fixed, so a `--limit` sample is the same stories on every run. */
const SPREAD_SALT = 'pass-pool-update-order'

/**
 * The `update` step's must entries in the half (`updateSlugs`), each once, in turn from each key (in
 * the keys' order) and within a key in a fixed salted-hash order, not by date: the first N are a
 * sample spread over the developments and their course, the same on every run. Pure.
 */
function spreadOrder(keys: AnswerKey[], half: PassPoolOptions['half']): string[] {
  const rank = (slug: string) => createHash('sha256').update(`${SPREAD_SALT}:${slug}`).digest('hex')
  const seen = new Set<string>()
  const queues = keys.map(k => {
    const mine = updateSlugs([k], half).filter(s => !seen.has(s))
    for (const s of mine) seen.add(s)
    return mine.sort((a, b) => rank(a).localeCompare(rank(b)))
  })
  const out: string[] = []
  for (let i = 0; queues.some(q => i < q.length); i++) for (const q of queues) if (i < q.length) out.push(q[i]!)
  return out
}

/**
 * The stories the step researches, each once, the first `limit` of them, and the half's must entries
 * for scale: with `checkpoints`, every development's `checkpointStories` in the half, against the
 * must entries of the half's developments; with `update`, the `update` step's must entries in the half,
 * all of them. Pure.
 */
export function passPoolStories(
  files: readonly KeyFile[],
  half: PassPoolOptions['half'],
  limit?: number,
  scope: PoolStoryScope = 'checkpoints',
): { slugs: string[]; mustEntries: number } {
  if (scope === 'update') {
    const all = spreadOrder(
      files.flatMap(f => (f.key && f.errors.length === 0 && !isLabelDevelopment(f.key.id) ? [f.key] : [])),
      half,
    )
    return { slugs: limit !== undefined ? all.slice(0, limit) : all, mustEntries: all.length }
  }
  const keys = files.flatMap(f => (f.key && f.errors.length === 0 && inDevelopmentHalf(f.key.id, half) ? [f.key] : []))
  const all = [...new Set(keys.flatMap(k => checkpointStories(k)))]
  return {
    slugs: limit !== undefined ? all.slice(0, limit) : all,
    mustEntries: new Set(keys.flatMap(k => k.entries.filter(e => e.join === 'must').map(e => e.slug))).size,
  }
}

/**
 * The step's run: the report, each researched story's members' facts by story id, each story's
 * facts as context reads them by slug, with the figures its pass removed, in the order researched
 * (`--facts pool`), and each researched story as the `update` step reads it, by slug.
 */
export async function runPassPool(
  o: PassPoolOptions,
): Promise<{ report: PassPoolReport; facts: Map<string, MemberFact[]>; stories: StoryFacts[]; updates: Map<string, UpdateStory | null> }> {
  const { slugs, mustEntries } = passPoolStories(o.files, o.half, o.limit, o.scope)
  const inputs = await o.inputs(slugs)
  const left = slugs.filter(s => !inputs.get(s)).map(s => ({ what: s, reason: 'no first-pass input: not published here, or no text' }))
  const queued = slugs.flatMap(s => {
    const input = inputs.get(s)
    return input ? [{ id: s, input }] : []
  })
  const before = o.spentUsd()
  const done = await runStories(queued, {
    concurrency: o.concurrency,
    budgetUsd: o.budgetUsd,
    spentUsd: o.spentUsd,
    storyUsd: () => FIRST_PASS_RESERVE_USD,
    run: async ({ id, input }) => {
      const pass = await passInEval(input, { ctx: o.ctx, tavily: o.tavily, relevanceMin: o.relevanceMin, latestDate: input.storyDay, run: 1 })
      return {
        storyId: input.story.id,
        facts: poolMemberFacts(input.story.id, pass.pool),
        story: { slug: id, title: input.current.title, facts: cardFacts(pass.pool), removed: pass.record.context.removedFigures },
        update: poolUpdateStory(id, input.storyDay, pass),
      }
    },
  })
  const facts = new Map(done.results.map(r => [r.storyId, r.facts]))
  return {
    facts,
    stories: done.results.map(r => r.story),
    updates: new Map(done.results.map(r => [r.story.slug, r.update])),
    report: {
      mustEntries,
      ...(o.scope ? { scope: o.scope } : {}),
      stories: queued.length,
      withFacts: done.results.filter(r => r.facts.length > 0).length,
      facts: done.results.reduce((s, r) => s + r.facts.length, 0),
      skipped: done.skipped,
      left,
      costUsd: o.spentUsd() - before,
    },
  }
}
