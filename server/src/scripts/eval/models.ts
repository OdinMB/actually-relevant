/**
 * One metered, cached, budget-guarded structured-output call for an eval arm.
 *
 * Calls go through the production client factory (`createChatModel`),
 * `withStructuredOutput` and production's message (`promptMessage`: a split
 * prompt with its cache breakpoint), so the eval exercises the exact request
 * the app sends. They are deliberately NOT wrapped in `withRetry`: parse
 * failures and declines are what the eval measures. Transport retries come
 * from ChatOpenAI's own `maxRetries: 3`. A call that fails, or one whose
 * attempt failed before a retry answered or was refused at the task cap, keeps
 * why (`failure`, `failedAttempts`; `lib/requestFailure.ts`), never in the
 * cache but in `failures.jsonl` beside it and the command's report.
 */
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { AIMessage } from '@langchain/core/messages'
import { toJsonSchema } from '@langchain/core/utils/json_schema'
import type { z } from 'zod'
import type { ReasoningEffort } from '../../config.js'
import { costOf, MODELS, priceOf } from '../../lib/apiPrices.js'
import { classifyOutcome, contentText, finishReasonOf, usageFrom, ZERO_USAGE } from '../../lib/llmUsage.js'
import { promptKey, promptMessage, promptText, takesCacheControls, type Prompt } from '../../lib/promptCache.js'
import { failureOfError, sanitizedMessage, watchAttempts, type FailedAttempt } from '../../lib/requestFailure.js'
import { Semaphore } from '../../lib/semaphore.js'
import { spendRefusalOf } from '../../lib/spendCap.js'
import { createChatModel } from '../../services/llm.js'
import type { Arm, CallRecord, ModelId, PlannedCall, SuiteContext } from './types.js'

/** Re-exported for the eval's own tests and callers; it lives with production's usage helpers. */
export { classifyOutcome }
/** The price table lives in `lib/`, where the task spend cap reads it too; re-exported for the eval's callers. */
export { costOf, MODELS }

const EFFORT_OUTPUT_FACTOR: Partial<Record<ReasoningEffort, number>> = { low: 0.4, medium: 1, high: 1.5 }

export function arm(model: ModelId, effort: ReasoningEffort): Arm {
  return { model, effort }
}

export function armKey(a: Arm): string {
  return `${a.model}@${a.effort}`
}

/** The model part of an arm key, for report text. */
export function modelOf(key: string): string {
  return key.split('@')[0] ?? key
}

const HAN = /\p{Script=Han}/gu

/** Rough input-token estimate: Han characters ≈ 1 token each, other text ≈ 4 chars per token. */
export function estimateInputTokens(text: string): number {
  const han = text.match(HAN)?.length ?? 0
  return Math.ceil(han + (text.length - han) / 4)
}

/** An upper bound: a split prompt's stable part is counted as written to the cache, never as read. */
export function estimateCallUsd(call: PlannedCall): number {
  const p = priceOf(call.arm.model)
  const effortFactor = EFFORT_OUTPUT_FACTOR[call.arm.effort] ?? 1
  const output = Math.round(call.baseOutputTokens * p.outputFactor * effortFactor)
  const cacheWrite = typeof call.prompt === 'string' || !takesCacheControls(call.arm.model) ? 0 : estimateInputTokens(call.prompt.stable)
  return costOf(call.arm.model, { input: estimateInputTokens(promptText(call.prompt)), cached: 0, cacheWrite, output, reasoning: 0 })
}

/** A split prompt sent with its breakpoint keys apart from its text sent whole (`promptKey`): the requests differ. */
export function cacheKey(a: Arm, schemaName: string, prompt: Prompt): string {
  return createHash('sha256')
    .update(`${armKey(a)}\n${schemaName}\n${promptKey(prompt, a.model)}`)
    .digest('hex')
}

/**
 * `name#<fingerprint of the JSON schema sent to the API>`. The cache key holds
 * the schema *name* only, so a call site whose Zod descriptions are being
 * tuned must use this name: otherwise an edit to a `.describe()` alone would
 * be served the answer to the old schema. eval:models keeps plain names, so
 * its phase-1 ledger entries stay reachable.
 */
export function versionedSchemaName(name: string, schema: z.ZodType): string {
  const fingerprint = createHash('sha256')
    .update(JSON.stringify(toJsonSchema(schema)))
    .digest('hex')
    .slice(0, 8)
  return `${name}#${fingerprint}`
}

// ---------------------------------------------------------------------------
// Eval context: cache + ledger + budget + concurrency
// ---------------------------------------------------------------------------

/**
 * The output tokens a live call is held at against the budget while it is in flight (before the
 * arm's output and effort factors): above what the eval's structured answers write, so a hold
 * rarely falls short of the call's real cost.
 */
export const HOLD_OUTPUT_TOKENS = 4_000
/** Why a call past the budget is answered `skipped`; a step that stops at the budget reads it. */
export const BUDGET_EXHAUSTED = 'budget exhausted'
/** Why a call the task spend cap had no room for is answered `skipped` (`lib/spendCap.ts`). */
export const SPEND_CAP_REACHED = 'stopped at the spend cap'
/** The start of why a call the spend guard refused is answered `skipped`: no cap, or a request the cap cannot bound. */
export const SPEND_REFUSED_PREFIX = 'refused by the spend guard: '

/** Whether a call was left unmade for want of money: the folder budget, the task cap, or no cap at all. */
export const stoppedBySpend = (error: string | undefined): boolean =>
  error === BUDGET_EXHAUSTED || error === SPEND_CAP_REACHED || (error?.startsWith(SPEND_REFUSED_PREFIX) ?? false)

export interface EvalContext extends SuiteContext {
  /** Total USD recorded in the ledger (all runs against this output dir), plus `externalSpendUsd`. */
  spentUsd(): number
  /** USD recorded by calls made in this process. */
  spentThisRunUsd(): number
  isCached(call: PlannedCall): boolean
  liveCalls(): number
  /** This process's calls that failed or had an attempt fail, in order: also in `failures.jsonl` beside the cache. */
  failures(): CallRecord[]
}

/** The log of failed calls beside a cache file: appended to, never read as a cache. */
export const failuresFileOf = (cacheFile: string): string => join(dirname(cacheFile), 'failures.jsonl')

/** A failed call as the failures log keeps it: who, what, why; no answer or prompt. */
const failureLine = (rec: CallRecord) => {
  const { at, key, arm: armKeyText, schema, outcome, error, failure, failedAttempts, latencyMs } = rec
  return { at, key, arm: armKeyText, schema, outcome, error, failure, failedAttempts, latencyMs }
}

export interface EvalContextOptions {
  cacheFile: string
  /**
   * Another folder's ledger, read and never written (eval:research's `--replay`): a call it answers
   * is a cache hit that costs this folder nothing, so `spentUsd()` counts this folder's own ledger alone.
   */
  baseCacheFile?: string
  budgetUsd: number
  concurrency: number
  limit?: number
  /** When true, any uncached call throws: a dry run must not reach the API. */
  offline: boolean
  /**
   * When true, an uncached call is not made and answers `skipped` ("not in the cache"), as a call
   * past the budget does: a rerun that costs nothing and goes on, its misses counted by the step.
   */
  cacheOnly?: boolean
  /**
   * Spend outside the model calls (eval:research's Tavily credits), added to the ledger total by
   * the budget guard and `spentUsd()`. Unset: none.
   */
  externalSpendUsd?: () => number
}

function readLedger(file: string): Map<string, CallRecord> {
  const records = new Map<string, CallRecord>()
  if (!existsSync(file)) return records
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue
    const rec = JSON.parse(line) as CallRecord
    records.set(rec.key, rec)
  }
  return records
}

export function createEvalContext(options: EvalContextOptions): EvalContext {
  mkdirSync(dirname(options.cacheFile), { recursive: true })
  const ledger = readLedger(options.cacheFile)
  const base = options.baseCacheFile ? readLedger(options.baseCacheFile) : new Map<string, CallRecord>()
  const cachedRecord = (key: string) => ledger.get(key) ?? base.get(key)
  const semaphore = new Semaphore(options.concurrency)
  const external = options.externalSpendUsd ?? (() => 0)
  let spent = [...ledger.values()].reduce((sum, r) => sum + r.costUsd, 0)
  let spentThisRun = 0
  let live = 0
  /** The holds of the live calls in flight (`HOLD_OUTPUT_TOKENS`), released as each is recorded or fails. */
  let held = 0
  const failed: CallRecord[] = []

  /** A call that failed, or had an attempt fail, is listed and logged with why. */
  function noted<T>(rec: CallRecord<T>): CallRecord<T> {
    if (!rec.failure && !rec.failedAttempts) return rec
    failed.push(rec)
    appendFileSync(failuresFileOf(options.cacheFile), JSON.stringify(failureLine(rec)) + '\n')
    return rec
  }

  function record<T>(rec: CallRecord<T>): CallRecord<T> {
    // Errors are not cached, so a resumed run retries them; they cost nothing.
    if (rec.outcome === 'error' || rec.outcome === 'skipped') return noted(rec)
    // An attempt that failed before the answer is this run's: a later hit is not told of it again
    const { failedAttempts, ...cached } = rec
    appendFileSync(options.cacheFile, JSON.stringify(cached) + '\n')
    ledger.set(rec.key, cached)
    spent += rec.costUsd
    spentThisRun += rec.costUsd
    return noted(rec)
  }

  /** Why a call failed, and its attempts that did: the last attempt the spend guard noted, else the error it threw. */
  const failureFields = (attempts: FailedAttempt[], err: unknown): Pick<CallRecord, 'failure' | 'failedAttempts'> => {
    const last = attempts.at(-1)
    const failure = last ? { status: last.status, type: last.type, message: last.message } : err === null ? undefined : failureOfError(err)
    return { ...(failure ? { failure } : {}), ...(attempts.length > 0 ? { failedAttempts: attempts } : {}) }
  }

  /**
   * A live call starts only while the recorded spend, the external spend, the holds of the calls in
   * flight and its own hold stay within the budget. The check and the hold are one synchronous step
   * before the call's first await, so two calls cannot both pass on one remaining slice; what is left
   * of an overshoot is how far a call's real cost exceeds its hold.
   */
  async function invoke<T>(a: Arm, schemaName: string, schema: z.ZodType<T>, prompt: Prompt, key: string): Promise<CallRecord<T>> {
    const base = { key, arm: armKey(a), schema: schemaName, at: new Date().toISOString() }
    const unmadeBecause = (error: string): CallRecord<T> => ({
      ...base,
      outcome: 'skipped',
      parsed: null,
      content: '',
      finishReason: null,
      usage: ZERO_USAGE,
      costUsd: 0,
      latencyMs: 0,
      error,
    })
    const hold = options.cacheOnly ? 0 : estimateCallUsd({ arm: a, schemaName, prompt, baseOutputTokens: HOLD_OUTPUT_TOKENS })
    const unmade = options.cacheOnly ? 'not in the cache (--cache-only)' : spent + external() + held + hold > options.budgetUsd ? BUDGET_EXHAUSTED : null
    if (unmade) return unmadeBecause(unmade)
    const model = createChatModel({ name: a.model, reasoningEffort: a.effort })
    const structured = model.withStructuredOutput(schema, { includeRaw: true })
    const started = Date.now()
    live++
    held += hold
    /** The attempts of this call the spend guard noted as failed (`lib/requestFailure.ts`): what a retry hides. */
    const attempts: FailedAttempt[] = []
    try {
      const result = await watchAttempts(attempts, () => structured.invoke([promptMessage(prompt, a.model)]))
      const latencyMs = Date.now() - started
      const raw = result.raw as AIMessage
      const content = contentText(raw)
      const finishReason = finishReasonOf(raw)
      const parsed = (result.parsed ?? null) as T | null
      const usage = usageFrom(raw)
      return record({
        ...base,
        outcome: classifyOutcome({ parsed, content, finishReason }),
        parsed,
        content,
        finishReason,
        usage,
        costUsd: costOf(a.model, usage),
        latencyMs,
        ...(attempts.length > 0 ? { failedAttempts: attempts } : {}),
      })
    } catch (err) {
      const refusal = spendRefusalOf(err)
      if (refusal) {
        // The spend guard sent nothing: no answer, no cost and no live call, as a call past the budget;
        // unless an attempt before it was sent and failed, and the guard refused its retry
        if (attempts.length === 0) live--
        return noted({
          ...unmadeBecause(refusal.kind === 'cap-reached' ? SPEND_CAP_REACHED : `${SPEND_REFUSED_PREFIX}${refusal.message}`),
          ...failureFields(attempts, null),
        })
      }
      return record<T>({
        ...base,
        outcome: classifyOutcome({ error: err }),
        parsed: null,
        content: '',
        finishReason: null,
        usage: ZERO_USAGE,
        costUsd: 0,
        latencyMs: Date.now() - started,
        error: sanitizedMessage(err instanceof Error ? err.message : String(err), 500),
        ...failureFields(attempts, err),
      })
    } finally {
      // Released in the same step that recorded the real cost: no other call sees both or neither
      held -= hold
    }
  }

  return {
    limit: options.limit,
    async call<T>(a: Arm, schemaName: string, schema: z.ZodType<T>, prompt: Prompt): Promise<CallRecord<T>> {
      const key = cacheKey(a, schemaName, prompt)
      const hit = cachedRecord(key)
      if (hit) return hit as CallRecord<T>
      if (options.offline) throw new Error(`offline run tried to call ${armKey(a)} (${schemaName})`)
      return semaphore.run(() => invoke(a, schemaName, schema, prompt, key))
    },
    spentUsd: () => spent + external(),
    spentThisRunUsd: () => spentThisRun,
    isCached: call => cachedRecord(cacheKey(call.arm, call.schemaName, call.prompt)) !== undefined,
    liveCalls: () => live,
    failures: () => [...failed],
  }
}
