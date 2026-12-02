/**
 * Tavily's news search for eval:research: production's HTTP client (`lib/tavily.ts`) behind the
 * eval's own cache and credit ledger.
 *
 * Responses are cached in `.cache/tavily.jsonl`, keyed by the request body, so a resumed run pays
 * nothing twice and later prompts stay stable; the key travels in the Authorization header, so it
 * is in neither the cache key nor the file. A dry run never reaches Tavily. A search the task spend
 * cap refuses (`lib/spendCap.ts`) throws the pipeline's `BudgetExhaustedError`, so a pass stops at
 * the cap as it stops at the folder's budget.
 */
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { TAVILY_USD_PER_CREDIT } from '../../../lib/apiPrices.js'
import { spendRefusalOf } from '../../../lib/spendCap.js'
import { BudgetExhaustedError } from '../../../services/researchPipeline.js'
import {
  CREDITS_PER_SEARCH,
  searchTavily,
  TAVILY_DEPTH,
  tavilyRequestBody,
  type TavilyOptions,
  type TavilyResult,
  type TavilySearch,
} from '../../../lib/tavily.js'

export { CREDITS_PER_SEARCH, TAVILY_DEPTH, TAVILY_USD_PER_CREDIT }
export type { TavilySearch }

export const TAVILY_FREE_CREDITS_PER_MONTH = 1000

export interface TavilyResponse {
  results: TavilyResult[]
  /** Credits this request cost when it was made (also for a cached answer). */
  credits: number
  cached: boolean
}

export interface TavilyClient {
  search(request: TavilySearch): Promise<TavilyResponse>
  /** Every credit recorded in the cache file: this folder's Tavily ledger. */
  creditsRecorded(): number
  liveRequests(): number
}

export interface TavilyClientOptions extends TavilyOptions {
  cacheFile: string
  apiKey: string | undefined
  /** When true, any uncached search throws: a dry run must not reach Tavily. */
  offline: boolean
  /** Another folder's cache, read and never written (`--replay`): its answers are hits whose credits this folder's ledger does not count. */
  baseCacheFile?: string
  /** When true, a search neither cache answers throws without a request (`--replay`: the searches come before the article). */
  cacheOnly?: boolean
}

/** Why a replay's search found no answer: it would have been sent live. */
export const NOT_REPLAYED = 'search not in the replayed cache'

interface CacheLine {
  key: string
  request: ReturnType<typeof tavilyRequestBody>
  response: { results: TavilyResult[]; credits: number }
  at: string
}

function requestKey(body: ReturnType<typeof tavilyRequestBody>): string {
  return createHash('sha256').update(JSON.stringify(body)).digest('hex')
}

function readCache(file: string): Map<string, CacheLine> {
  const lines = new Map<string, CacheLine>()
  if (!existsSync(file)) return lines
  const all = readFileSync(file, 'utf8').split('\n')
  all.forEach((line, i) => {
    if (!line.trim()) return
    try {
      const entry = JSON.parse(line) as CacheLine
      lines.set(entry.key, entry)
    } catch (err) {
      // A last line cut off by an interrupted run is skipped; a broken line elsewhere is a real problem.
      if (all.slice(i + 1).some(l => l.trim())) throw err
      console.warn(`tavily cache: skipped an unfinished last line in ${file}`)
    }
  })
  return lines
}

/** A replay's client: a search its caches lack is counted (`onMiss`) before it fails its story's coverage. */
export function replayedSearch(client: TavilyClient, onMiss: () => void): TavilyClient {
  return {
    ...client,
    search: request =>
      client.search(request).catch((err: unknown) => {
        if (err instanceof Error && err.message === NOT_REPLAYED) onMiss()
        throw err
      }),
  }
}

export function createTavilyClient(options: TavilyClientOptions): TavilyClient {
  mkdirSync(dirname(options.cacheFile), { recursive: true })
  const cache = readCache(options.cacheFile)
  const base = options.baseCacheFile ? readCache(options.baseCacheFile) : new Map<string, CacheLine>()
  let credits = [...cache.values()].reduce((sum, line) => sum + line.response.credits, 0)
  let live = 0

  return {
    async search(request) {
      const body = tavilyRequestBody(request)
      const key = requestKey(body)
      const hit = cache.get(key) ?? base.get(key)
      if (hit) return { ...hit.response, cached: true }
      if (options.offline) throw new Error('offline run tried to call Tavily')
      if (options.cacheOnly) throw new Error(NOT_REPLAYED)
      const apiKey = options.apiKey
      if (!apiKey) throw new Error('TAVILY_API_KEY is missing')
      live++
      const response = await searchTavily(request, apiKey, options.retry ? { retry: options.retry } : {}).catch((err: unknown) => {
        if (!spendRefusalOf(err)) throw err
        // The spend guard sent nothing: no request, and the pipeline stops at the budget, as at the folder's own
        live--
        throw new BudgetExhaustedError()
      })
      const line: CacheLine = { key, request: body, response, at: new Date().toISOString() }
      appendFileSync(options.cacheFile, JSON.stringify(line) + '\n')
      cache.set(key, line)
      credits += response.credits
      return { ...response, cached: false }
    },
    creditsRecorded: () => credits,
    liveRequests: () => live,
  }
}
