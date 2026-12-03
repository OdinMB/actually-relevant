/**
 * The eval's adapter to production's research pass (`services/researchPass.ts`): eval:research and
 * `eval:overviews --steps context` run the very steps a first pass runs, with the eval's own step
 * caller. Each step's tier maps to a constant arm (never read from `config`, as in the rest of the
 * eval), and calls go through the eval context (cache, ledger, budget, semaphore) under versioned
 * schema names: research's steps under research's, the card steps under the context step's
 * (`overview-context-<step>`), so both evals ask the cache alike; run k ≥ 2 under its own cache key
 * (`repeats.ts`). Gap searches go through the eval's cached Tavily client, the request built by
 * production's `tavilyRequestFor` and each result shaped by `searchResultFrom`; no opt-out policy
 * (recorded as `optOutChecked: false`). Also the eval-only desk estimate per step.
 */
import type { z } from 'zod'
import { dedupConfirmationSchema } from '../../../schemas/llm.js'
import {
  coverageExtractionSchema,
  deriveSchema,
  leadSchema,
  earlierSchema,
  extractionSchema,
  factCheckSchema,
  queriesSchema,
  repairSchema,
  writeSchema,
} from '../../../schemas/research.js'
import { backgroundSchema } from '../../../schemas/background.js'
import { judgeSchema, noteSchema } from '../../../schemas/researchPass.js'
import { CARD_EVAL_GATE } from '../../../services/cardGate.js'
import type { ResearchStory } from '../../../services/researchInput.js'
import { runResearchPass, type PassDeps, type PassInput, type PassResult } from '../../../services/researchPass.js'
import { passCalls } from '../../../services/researchPassRecord.js'
import { CARD_STEPS, PASS_STEP_TIERS, passStepEffort, PASS_STEPS, type CardStep, type PassCall, type PassStep } from '../../../services/researchPassSteps.js'
import type { StepName as ResearchStep, StoryResearch as PassResearch } from '../../../services/researchPipeline.js'
import { EMPTY_POOL } from '../../../services/researchPool.js'
import { storyLayout } from '../../../services/storyContextLayout.js'
import { searchResultFrom, tavilyRequestFor } from '../../../services/storyContextSources.js'
import { arm, versionedSchemaName } from '../models.js'
import { runSchemaName } from '../repeats.js'
import { ZERO_USAGE } from '../../../lib/llmUsage.js'
import type { Arm, PlannedCall, SuiteContext } from '../types.js'
import type { TavilyResponse, TavilySearch } from './tavily.js'

/** Every step of a first pass: research's, then the card steps. */
export const STEPS = PASS_STEPS
export type StepName = PassStep
export type StepCall = ReturnType<typeof passCalls>[number]
/** One first pass as eval:research reads it: research's record, with every call the pass made and the whole pass's credits. */
export type StoryResearch = Omit<PassResearch, 'calls'> & { calls: StepCall[] }
export type { DropKind, ResearchEarlier, ResearchSource } from '../../../services/researchPipeline.js'

/** Production's tier defaults today, as constants. */
export const SMALL = arm('gpt-6-luna', 'low')
export const MEDIUM = arm('gpt-6-luna', 'medium')
export const LARGE = arm('gpt-6.1-sol', 'medium')

const TIER_ARMS: Record<(typeof PASS_STEP_TIERS)[StepName], Arm> = { small: SMALL, medium: MEDIUM, large: LARGE }

/** Each step's tier arm, an extraction step at production's extraction effort on its tier's model (`passStepEffort`). */
export const STEP_ARMS = Object.fromEntries(
  STEPS.map(step => {
    const tierArm = TIER_ARMS[PASS_STEP_TIERS[step]]
    const effort = passStepEffort(step)
    return [step, effort ? arm(tierArm.model, effort) : tierArm]
  }),
) as Record<StepName, Arm>

export interface StepEstimate {
  /** Tokens per researched story; output includes reasoning. */
  input: number
  output: number
  /** A row of the design's desk estimate ("Model cost: desk estimate, then measurement"). */
  inDesign: boolean
}

/**
 * The design's desk estimate per story, plus the calls it has no row for: the neighbour
 * confirmation, a repair round (`rewrite`, counted here with its fact check; sized for the old
 * whole-draft rewrite, not yet measured), the derived fields written again (`derive`, with its
 * check), and the card steps (a structure call, 3 fact-check calls over 50 to 60 facts, and since
 * 2026-11-29 two card questions, up to 4 extractions, two drafts at the large tier and the box check;
 * a desk estimate, not yet measured).
 */
export const STEP_ESTIMATES: Record<StepName, StepEstimate> = {
  confirm: { input: 1500, output: 500, inDesign: false },
  queries: { input: 2000, output: 500, inDesign: true },
  extract: { input: 15000, output: 10000, inDesign: true },
  earlier: { input: 3000, output: 500, inDesign: true },
  write: { input: 12000, output: 4500, inDesign: true },
  'fact-check': { input: 5000, output: 1000, inDesign: true },
  rewrite: { input: 17000, output: 5500, inDesign: false },
  derive: { input: 3000, output: 2000, inDesign: false },
  structure: { input: 5000, output: 1500, inDesign: false },
  // The cards since 2026-11-29: two questions (one a card type), up to 4 extractions, two drafts at the large tier
  'card-question': { input: 8000, output: 1600, inDesign: false },
  'gap-extract': { input: 12000, output: 8000, inDesign: false },
  'figure-check': { input: 7000, output: 2500, inDesign: false },
  // Measured 2026-11-29 on the judged half: 17 calls on 13 stories, about 1,700 input and 420 output tokens a call
  'record-check': { input: 2500, output: 600, inDesign: false },
  'facts-check': { input: 18000, output: 4500, inDesign: false },
  'card-draft': { input: 6000, output: 4000, inDesign: false },
  'box-check': { input: 5000, output: 1500, inDesign: false },
  // A later pass's article step: the plan's "with rewrite" row less its checks, which count under fact-check
  judge: { input: 6000, output: 1500, inDesign: false },
  update: { input: 12000, output: 3000, inDesign: false },
  note: { input: 2500, output: 400, inDesign: false },
  // The background after the article: measured 2026-12-03 at about $0.0125 a story for the write (large tier) and well under a cent for its check
  background: { input: 9000, output: 1500, inDesign: false },
  'background-check': { input: 4000, output: 1000, inDesign: false },
}

/** The later pass's steps and the background's: neither research's nor a card step. */
type LaterStep = Exclude<StepName, ResearchStep | CardStep>

/** The later pass's and the background's steps, under their own names. */
const LATER_SCHEMA_NAMES = {
  judge: versionedSchemaName('pass-judge', judgeSchema),
  update: versionedSchemaName('pass-update', repairSchema),
  note: versionedSchemaName('pass-note', noteSchema),
  background: versionedSchemaName('pass-background', backgroundSchema),
  'background-check': versionedSchemaName('pass-background-check', factCheckSchema),
} satisfies Record<LaterStep, string>

const RESEARCH_SCHEMA_NAMES = {
  ...LATER_SCHEMA_NAMES,
  confirm: versionedSchemaName('research-confirm', dedupConfirmationSchema),
  queries: versionedSchemaName('research-queries', queriesSchema),
  extract: versionedSchemaName('research-extract', extractionSchema),
  earlier: versionedSchemaName('research-earlier', earlierSchema),
  write: versionedSchemaName('research-write', writeSchema),
  'fact-check': versionedSchemaName('research-fact-check', factCheckSchema),
  rewrite: versionedSchemaName('research-repair', repairSchema),
  derive: versionedSchemaName('research-derive', deriveSchema),
} satisfies Record<ResearchStep | LaterStep, string>

const COVERAGE_EXTRACT_SCHEMA_NAME = versionedSchemaName('research-extract-structured', coverageExtractionSchema)
const LEAD_SCHEMA_NAME = versionedSchemaName('research-lead', leadSchema)

/** Each card step's schema name, by step and schema: a card's draft has one schema a card type. */
const cardNames = new Map<CardStep, Map<z.ZodType, string>>()

const isCardStep = (step: StepName): step is CardStep => Object.hasOwn(CARD_STEPS, step)

/** Research's step under research's name, a later pass's under `pass-<step>`; a card step under its context step's, `overview-context-<step>#<schema fingerprint>`, computed once a schema. */
function schemaNameOf(step: StepName, schema: z.ZodType): string {
  // A pass's extraction asks for the structured fields too: its own schema, under its own name
  if (step === 'extract' && schema === coverageExtractionSchema) return COVERAGE_EXTRACT_SCHEMA_NAME
  // The opening paragraph written again is a derive call with its own schema
  if (step === 'derive' && schema === leadSchema) return LEAD_SCHEMA_NAME
  if (!isCardStep(step)) return RESEARCH_SCHEMA_NAMES[step]
  const names = cardNames.get(step) ?? new Map<z.ZodType, string>()
  cardNames.set(step, names)
  let name = names.get(schema)
  if (name === undefined) {
    name = versionedSchemaName(`overview-context-${CARD_STEPS[step]}`, schema)
    names.set(schema, name)
  }
  return name
}

/**
 * The steps a replay (`--replay`) pays for: the first pass's article, its write, its fact check, the
 * repair rounds and the derived fields. Everything before them is answered from the replayed caches.
 */
export const ARTICLE_STEPS: ReadonlySet<StepName> = new Set<StepName>(['write', 'fact-check', 'rewrite', 'derive'])

/**
 * The card steps that come only after the article: a replay leaves them unrun, since the article is
 * what it measures and their questions read the new version. The card checks that judge the pool's
 * facts before the article (`structure`, `figure-check`, `record-check`, `facts-check`) replay from the cache.
 */
export const CARD_WRITING_STEPS: ReadonlySet<StepName> = new Set<StepName>(['card-question', 'gap-extract', 'card-draft', 'box-check'])

/** A replay's rule for the steps before the article: answered from the cache alone, a miss counted and never sent. */
export interface Replay {
  isCached(call: PlannedCall): boolean
  onMiss(step: StepName): void
}

/** Why a replay left a call unmade: the cards are not run, or a step before the article was not in the replayed cache. */
export const CARDS_NOT_RUN = 'cards not run (--replay)'
export const NOT_REPLAYED = 'not in the replayed cache (--replay)'

/**
 * Production's step caller for the eval: the step's constant arm, the eval context, run k's cache key.
 * In a replay, only the article's steps may reach the API (`ARTICLE_STEPS`, `Replay`).
 */
export function passCall(ctx: SuiteContext, run = 1, replay?: Replay): PassCall {
  return async (step, schema, prompt) => {
    const a = STEP_ARMS[step]
    // A replay's run k draws the article's steps again and replays every other step as run 1 made it
    const schemaName = runSchemaName(schemaNameOf(step, schema), replay && !ARTICLE_STEPS.has(step) ? 1 : run)
    const unmade =
      !replay || ARTICLE_STEPS.has(step)
        ? null
        : CARD_WRITING_STEPS.has(step)
          ? CARDS_NOT_RUN
          : replay.isCached({ arm: a, schemaName, prompt, baseOutputTokens: 0 })
            ? null
            : NOT_REPLAYED
    if (unmade) {
      if (unmade === NOT_REPLAYED) replay?.onMiss(step)
      return { parsed: null, outcome: 'skipped', usage: ZERO_USAGE, costUsd: 0, model: a.model }
    }
    const rec = await ctx.call(a, schemaName, schema, prompt)
    return { parsed: rec.outcome === 'ok' ? rec.parsed : null, outcome: rec.outcome, usage: rec.usage, costUsd: rec.costUsd, model: a.model }
  }
}

export interface SearchClient {
  search(request: TavilySearch): Promise<TavilyResponse>
}

/** What a gap search found, for the replay's hindsight check. */
export interface SearchLog {
  /** `YYYY-MM-DD`. */
  endDate: string
  dates: (string | null)[]
}

/**
 * Production's gap search request on the eval's cached client, each answer's result dates to `log`.
 * A cached answer counts the credits it cost when made, so a story's cost is what production would
 * pay without its own 7-day cache.
 */
export function evalSearch(tavily: SearchClient, log: (entry: SearchLog) => void = () => {}): PassDeps['search'] {
  return async request => {
    const answer = await tavily.search(tavilyRequestFor(request))
    log({ endDate: request.endDate, dates: answer.results.map(r => r.publishedDate) })
    return { results: answer.results.map(searchResultFrom), credits: answer.credits, cached: false }
  }
}

/**
 * A first pass's input from a research fixture alone: an empty pool, no version, the assessed text as
 * the story's places (the fixtures do not hold the research column), and no earlier stories' facts.
 */
export function firstPassInput(story: ResearchStory): PassInput {
  const p = story.published
  return {
    passId: `eval-${story.id}`,
    story,
    pool: EMPTY_POOL,
    version: null,
    lastPassDay: null,
    carried: [],
    plan: null,
    cardsOwed: false,
    // The story's own day: a first pass's window is research's, around the article
    today: story.datePublished.slice(0, 10),
    current: {
      title: p.title,
      summary: p.summary,
      layout: storyLayout({
        url: story.original.url,
        summary: p.summary,
        relevanceReasons: p.whyThisMatters || null,
        antifactors: p.caveats || null,
        research: null,
      }),
    },
    storyDay: story.datePublished.slice(0, 10),
    reusable: [],
  }
}

export interface EvalPassDeps {
  ctx: SuiteContext
  tavily: SearchClient
  /** Publish bar for the gate (`config.selection.relevanceMin`). */
  relevanceMin: number
  /** Caps the coverage window's end: the fixtures' sampling time, or a replayed story's day. */
  latestDate?: string
  run?: number
  /** A replay: only the article's steps may reach the API (`passCall`). */
  replay?: Replay
  log?: (entry: SearchLog) => void
  /**
   * Why the pass builds no cards: production's card gate unless given, so the eval's passes build
   * cards only where production's do; the `context` step, which measures the cards, passes null.
   */
  cardGate?: string | null
}

/** Production's first pass on one input through the eval context. Never throws. */
export function passInEval(input: PassInput, d: EvalPassDeps): Promise<PassResult> {
  return runResearchPass(input, {
    call: passCall(d.ctx, d.run, d.replay),
    tavily: d.tavily,
    search: evalSearch(d.tavily, d.log),
    relevanceMin: d.relevanceMin,
    latestDate: d.latestDate,
    cardGate: d.cardGate === undefined ? CARD_EVAL_GATE : d.cardGate,
  })
}

/** eval:research's run of one story: production's first pass, read as research's record. Never throws. */
export async function researchStoryInEval(story: ResearchStory, d: EvalPassDeps): Promise<StoryResearch> {
  const result = await passInEval(firstPassInput(story), d)
  return { ...result.record.research, verdict: result.verdict, calls: passCalls(result.record), credits: result.credits }
}
