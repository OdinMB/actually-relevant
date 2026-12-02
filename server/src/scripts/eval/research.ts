/**
 * Research measurement for multi-source stories (design rollout step 1, "Measure"): runs
 * production's first research pass (`services/researchPass.ts`: research's steps, then the card
 * steps) on the newest published stories of the local database copy and reports what each step
 * costs, beside the researched drafts for a first look at quality.
 *
 *   npm run eval:research --prefix server -- --out ../DOCS/2026-11-12_research-eval --dry-run
 *   npm run eval:research --prefix server -- --out ../DOCS/2026-11-12_research-eval --limit 1
 *   npm run eval:research --prefix server -- --out ../DOCS/2026-11-12_research-eval --budget 3
 *
 * Reads the database through the read-only session and writes nothing to any database; its only
 * HTTP besides OpenAI is Tavily. Writes research-report.md and research-drafts.md into --out
 * (`-limit-N` for a --limit run) and its caches into --out/.cache. Prints only present/missing for
 * the keys and local/remote for the database. A live call or search needs a task spend cap
 * (`--cap <name>`, `taskCap.ts`); a cached or dry run needs none. See .context/model-eval.md.
 */
import 'dotenv/config'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { config } from '../../config.js'
import { failedCallsSection } from './failedCalls.js'
import { createEvalContext } from './models.js'
import { parseResearchOptions, type ResearchOptions } from './options.js'
import { classifyDb, openReadOnlyDb, readOnlyStatus } from './readOnlyDb.js'
import { coverageStoryBudgetUsd, deskEstimateUsd, expectedCredits, replayStoryBudgetUsd, storyBudgetUsd } from './research/costs.js'
import { coverageInEval, renderCoverageReport } from './research/coverage.js'
import { loadResearchFixtures, reusableResearchFixtures, type ResearchFixtures, type ResearchStory } from './research/fixtures.js'
import { researchStoryInEval, STEP_ESTIMATES, STEPS } from './research/pipeline.js'
import { renderDrafts, renderResearchReport, researchFileNames } from './research/report.js'
import { runStories } from './research/storyQueue.js'
import { createTavilyClient, replayedSearch, TAVILY_USD_PER_CREDIT } from './research/tavily.js'
import { installEvalCap } from './taskCap.js'

const usd = (v: number) => `$${v.toFixed(v < 1 ? 4 : 2)}`
const presence = (value: string | undefined) => (value ? 'present' : 'missing')

async function getFixtures(opts: ResearchOptions, cacheDir: string): Promise<ResearchFixtures> {
  const from = opts.replay ?? opts.coverage
  if (from !== undefined) {
    // A replay or coverage run takes the other folder's sample as it is, or nothing: its caches answer only those prompts
    const replayed = join(resolve(from), '.cache', 'research-fixtures.json')
    const fx = existsSync(replayed) ? reusableResearchFixtures(JSON.parse(readFileSync(replayed, 'utf8')), opts.size) : null
    if (!fx) throw new Error(`${opts.replay !== undefined ? '--replay' : '--coverage'}: no sample of size ${opts.size} and this version in ${replayed}`)
    console.log(`fixtures: taken from ${fx.createdAt} (${from})`)
    return fx
  }
  const file = join(cacheDir, 'research-fixtures.json')
  if (existsSync(file) && !opts.refreshFixtures) {
    const fx = reusableResearchFixtures(JSON.parse(readFileSync(file, 'utf8')), opts.size)
    if (fx) {
      console.log(`fixtures: cached from ${fx.createdAt} (database ${fx.dbClass}, read-only ${fx.readOnlyMode} mode); pass --refresh-fixtures to resample`)
      return fx
    }
    console.log('fixtures: the cached sample is of another size or version; resampling')
  }
  console.log(`database: ${classifyDb(process.env.DATABASE_URL ?? '')}`)
  const db = await openReadOnlyDb()
  try {
    console.log(`read-only session: ${await readOnlyStatus(db)} (${db.mode} mode)`)
    const fx = await loadResearchFixtures(db, opts.size)
    writeFileSync(file, JSON.stringify(fx, null, 1))
    return fx
  } finally {
    await db.close()
  }
}

function printPlan(fx: ResearchFixtures, stories: ResearchStory[], spentUsd: number, budgetUsd: number): void {
  const count = (has: (s: ResearchStory) => boolean) => stories.filter(has).length
  console.log(`sample: ${fx.stories.length} stories published up to ${fx.anchor.slice(0, 10)}; researching ${stories.length}`)
  console.log(
    `  with cluster members ${count(s => s.clusterMembers.length > 0)}, with ±14-day neighbours ${count(s => s.neighbours.length > 0)}, ` +
      `with earlier candidates ${count(s => s.earlier.length > 0)}, non-English ${count(s => s.original.language !== 'en')}`,
  )
  for (const s of fx.shortfalls) console.log(`  shortfall: ${s}`)
  console.log('desk estimate per story:')
  for (const step of STEPS) {
    const e = STEP_ESTIMATES[step]
    console.log(`  ${step}: ${e.input} in / ${e.output} out ≈ ${usd(deskEstimateUsd(step))}${e.inDesign ? '' : ' (not in the design)'}`)
  }
  const design = STEPS.filter(s => STEP_ESTIMATES[s].inDesign).reduce((sum, s) => sum + deskEstimateUsd(s), 0)
  const all = STEPS.reduce((sum, s) => sum + deskEstimateUsd(s), 0)
  const credits = stories.reduce((sum, s) => sum + expectedCredits(s.original.language), 0)
  console.log(
    `estimate for ${stories.length} stories: model calls ${usd(design * stories.length)} (design rows) to ${usd(all * stories.length)} (a confirmation, one repair round, the derived fields and the card steps each); ` +
      `Tavily about ${credits} credits (${usd(credits * TAVILY_USD_PER_CREDIT)} counted as paid)`,
  )
  console.log(`folder spend so far ${usd(spentUsd)}; budget ${usd(budgetUsd)} (a cap on the folder's model ledger plus its Tavily credits)`)
}

async function main(): Promise<void> {
  const opts = parseResearchOptions(process.argv.slice(2))
  const cap = installEvalCap(opts.cap)
  const out = resolve(opts.out)
  const cacheDir = join(out, '.cache')
  mkdirSync(cacheDir, { recursive: true })
  console.log(`OPENAI_API_KEY: ${presence(process.env.OPENAI_API_KEY)}; TAVILY_API_KEY: ${presence(process.env.TAVILY_API_KEY)}`)
  console.log(cap.line())

  const fx = await getFixtures(opts, cacheDir)
  const skip = opts.skip ?? 0
  const stories = fx.stories.slice(skip, opts.limit === undefined ? undefined : skip + opts.limit)
  if (opts.coverage !== undefined) return runCoverage(opts, fx, stories, cacheDir, cap)
  const replayCache = opts.replay === undefined ? null : join(resolve(opts.replay), '.cache')
  const tavily = createTavilyClient({
    cacheFile: join(cacheDir, 'tavily.jsonl'),
    apiKey: process.env.TAVILY_API_KEY,
    offline: opts.dryRun,
    ...(replayCache ? { baseCacheFile: join(replayCache, 'tavily.jsonl'), cacheOnly: true } : {}),
  })
  const ctx = createEvalContext({
    cacheFile: join(cacheDir, 'calls.jsonl'),
    ...(replayCache ? { baseCacheFile: join(replayCache, 'calls.jsonl') } : {}),
    budgetUsd: opts.budget,
    concurrency: opts.concurrency,
    offline: opts.dryRun,
    externalSpendUsd: () => tavily.creditsRecorded() * TAVILY_USD_PER_CREDIT,
  })
  printPlan(fx, stories, ctx.spentUsd(), opts.budget)
  if (replayCache)
    console.log(
      `replay of ${opts.replay}: steps before the article from its caches, the cards not run; the article's steps at most about ${usd(replayStoryBudgetUsd())} a story by the desk estimate, ${usd(replayStoryBudgetUsd() * stories.length)} for ${stories.length}`,
    )
  if (opts.dryRun) {
    console.log('dry run: no OpenAI or Tavily call made; wrote only .cache/research-fixtures.json')
    return
  }
  if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is missing')
  // A replay sends no search: the searches come before the article
  if (!process.env.TAVILY_API_KEY && !replayCache) throw new Error('TAVILY_API_KEY is missing')

  const relevanceMin = config.selection.relevanceMin
  /** A replay's steps before the article its caches lacked, by story (a search's as `search`). */
  const misses = new Map<string, string[]>()
  const missed = (storyId: string, step: string) => misses.set(storyId, [...(misses.get(storyId) ?? []), step])
  const run = await runStories(stories, {
    concurrency: opts.concurrency,
    budgetUsd: opts.budget,
    spentUsd: () => ctx.spentUsd(),
    storyUsd: s => (replayCache ? replayStoryBudgetUsd() : storyBudgetUsd(s.original.language)),
    run: s =>
      researchStoryInEval(s, {
        ctx,
        tavily: replayCache ? replayedSearch(tavily, () => missed(s.id, 'search')) : tavily,
        relevanceMin,
        latestDate: fx.createdAt,
        ...(opts.run !== undefined ? { run: opts.run } : {}),
        ...(replayCache ? { replay: { isCached: c => ctx.isCached(c), onMiss: step => missed(s.id, step) } } : {}),
      }),
    onDone: (s, r, finished) =>
      console.log(
        `[${finished}/${stories.length}] ${s.id}: ${r.verdict.kind === 'fallback' ? `fallback (${r.verdict.reason})` : r.verdict.kind}${misses.has(s.id) ? ` (replay misses: ${misses.get(s.id)!.join(', ')})` : ''}; folder spend ${usd(ctx.spentUsd())}`,
      ),
  })
  for (const s of run.skipped) console.log(`${s.storyId}: skipped, ${s.reason}`)
  if (misses.size > 0) console.log(`replay: ${misses.size} stories had steps before the article the replayed caches lacked (listed in the report)`)

  const names = researchFileNames({ ...(opts.skip !== undefined ? { skip: opts.skip } : {}), ...(opts.limit !== undefined ? { limit: opts.limit } : {}) })
  writeFileSync(
    join(out, names.report),
    renderResearchReport({
      generatedAt: new Date().toISOString(),
      fixtures: fx,
      stories,
      results: run.results,
      skipped: run.skipped,
      ...(opts.limit !== undefined ? { limit: opts.limit } : {}),
      ...(opts.skip !== undefined ? { skip: opts.skip } : {}),
      ...(opts.replay !== undefined
        ? {
            replay: {
              from: opts.replay,
              run: opts.run ?? 1,
              misses: stories.filter(s => misses.has(s.id)).map(s => ({ storyId: s.id, steps: misses.get(s.id)! })),
            },
          }
        : {}),
      budgetUsd: opts.budget,
      spentUsd: ctx.spentUsd(),
      thisRunUsd: ctx.spentThisRunUsd(),
      creditsRecorded: tavily.creditsRecorded(),
      relevanceMin,
    }) +
      failedCallsSection(ctx.failures()) +
      cap.section(),
  )
  writeFileSync(join(out, names.drafts), renderDrafts({ stories, results: run.results, siteUrl: config.siteUrl }))
  console.log(cap.line())
  console.log(`wrote ${join(out, names.report)} and ${names.drafts}; Tavily requests this run: ${tavily.liveRequests()}, model calls: ${ctx.liveCalls()}`)
}

/**
 * `--coverage <folder>`: the coverage steps alone on that folder's sample, its caches as the base
 * (read, never written); a call or search they lack is made, paid for and cached in --out.
 */
async function runCoverage(
  opts: ResearchOptions,
  fx: ResearchFixtures,
  stories: ResearchStory[],
  cacheDir: string,
  cap: ReturnType<typeof installEvalCap>,
): Promise<void> {
  const base = join(resolve(opts.coverage!), '.cache')
  const tavily = createTavilyClient({
    cacheFile: join(cacheDir, 'tavily.jsonl'),
    apiKey: process.env.TAVILY_API_KEY,
    offline: opts.dryRun,
    baseCacheFile: join(base, 'tavily.jsonl'),
  })
  const ctx = createEvalContext({
    cacheFile: join(cacheDir, 'calls.jsonl'),
    baseCacheFile: join(base, 'calls.jsonl'),
    budgetUsd: opts.budget,
    concurrency: opts.concurrency,
    offline: opts.dryRun,
    externalSpendUsd: () => tavily.creditsRecorded() * TAVILY_USD_PER_CREDIT,
  })
  const perStory = (s: ResearchStory) => coverageStoryBudgetUsd(s.original.language)
  console.log(
    `coverage of ${opts.coverage}: ${stories.length} stories, the steps before the article only, ${usd(perStory(stories[0]!))} a story at most by the desk estimate; folder spend so far ${usd(ctx.spentUsd())} of ${usd(opts.budget)}`,
  )
  if (opts.dryRun) return
  if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is missing')
  if (!process.env.TAVILY_API_KEY) throw new Error('TAVILY_API_KEY is missing')
  const run = await runStories(stories, {
    concurrency: opts.concurrency,
    budgetUsd: opts.budget,
    spentUsd: () => ctx.spentUsd(),
    storyUsd: perStory,
    run: s => coverageInEval(s, { ctx, tavily, latestDate: fx.createdAt }),
    onDone: (s, r, finished) => console.log(`[${finished}/${stories.length}] ${s.id}: ${r.outcome}; folder spend ${usd(ctx.spentUsd())}`),
  })
  for (const s of run.skipped) console.log(`${s.storyId}: skipped, ${s.reason}`)
  const tag = researchFileNames({
    ...(opts.skip !== undefined ? { skip: opts.skip } : {}),
    ...(opts.limit !== undefined ? { limit: opts.limit } : {}),
  }).report.replace('research-report', 'coverage-report')
  const file = join(resolve(opts.out), tag)
  writeFileSync(
    file,
    renderCoverageReport({
      generatedAt: new Date().toISOString(),
      from: opts.coverage!,
      runs: run.results,
      thisRunUsd: ctx.spentThisRunUsd(),
      liveSearches: tavily.liveRequests(),
      liveCredits: tavily.creditsRecorded(),
    }) +
      failedCallsSection(ctx.failures()) +
      cap.section(),
  )
  // Each story's kept sources, for comparing with another run's
  writeFileSync(
    file.replace(/\.md$/, '.json'),
    JSON.stringify(
      run.results.map(r => ({
        id: r.story.id,
        slug: r.story.slug,
        outcome: r.outcome,
        stop: r.stop,
        searches: r.research.searches,
        sources: r.research.sources.map(s => s.url),
      })),
      null,
      1,
    ),
  )
  console.log(cap.line())
  console.log(`wrote ${file}; Tavily requests this run: ${tavily.liveRequests()}, model calls: ${ctx.liveCalls()}`)
}

main().catch(err => {
  console.error(`research eval failed: ${err instanceof Error ? err.message : String(err)}`)
  process.exit(1)
})
