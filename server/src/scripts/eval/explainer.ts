/**
 * Explainer measurement (2026-12-03; Direction 2 of `.plans/completed/2026-12-03_explainer.md`, now a pass's Background step, `.context/research-passes.md`): short
 * background items written from a researched story's evidence pool alone, after its article, and
 * judged against the gap keys' needs. Not a product step; nothing is written to the database.
 *
 *   1. write: for each gap-key story, the pool and article a first research pass would read
 *      (`readLegacyImport`: the newest research run's sources and facts, and the published researched
 *      text), and one large-tier call on production's background prompt that picks at most 3 things
 *      the article relies on but does not explain and writes 1 to 2 sentences on each, citing pool
 *      facts. No search.
 *   2. check: production's check on each sentence (`checkBackground`: cites nothing, cites a missing
 *      fact, copies a source; research's fact check with its copying rules, on the small tier unless
 *      `--check-tier` names another). A failing sentence is dropped; an item with none left is not shown.
 *   3. judge: one strong-judge call per story (gpt-6.1-sol at high, as the `context` step's judge):
 *      each need's main point read three ways (the article alone, the article with the kept items,
 *      and whether any pool fact states it at all), each kept sentence against its cited facts, and
 *      whether each kept item explains what a glossary entry the story would get already explains.
 *
 * The run itself is `explainerRun.ts`; this file reads the keys, the copy and the cache, and makes the calls.
 *
 * Run: DATABASE_URL=<eval copy> OPENAI_API_KEY=… npx tsx src/scripts/eval/explainer.ts --out <dir> --cap <name>
 * Each step's answers are cached in --out, so a rerun pays only for what is missing.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { z } from 'zod'
import { config } from '../../config.js'
import { createChatModel } from '../../services/llm.js'
import { promptText, type Prompt } from '../../lib/promptCache.js'
import { backgroundSchema } from '../../schemas/background.js'
import { factCheckSchema } from '../../schemas/research.js'
import { readLegacyImport } from '../../services/legacyPool.js'
import { openReadOnlyDb } from './readOnlyDb.js'
import { installEvalCap } from './taskCap.js'
import { glossaryHeadwords, judgeSchema, type Judged, type Key } from './explainerScore.js'
import { runExplainer, type ExplainerOptions } from './explainerRun.js'

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}
const OUT = arg('out') ?? 'explainer-out'
const GLOSSARY = arg('glossary') // the glossary measurement's folder: its per-story terms and merge
const options: ExplainerOptions = {
  fallback: process.argv.includes('--fallback'),
  // The fact check's tier on the background sentences (2026-12-03, the build's first check): `medium`
  // checks the cached drafts again and compares with the small tier's checks and the strong judge's
  // verdicts on the same sentences, then stops (no judge call)
  checkTier: (arg('check-tier') ?? 'small') as 'small' | 'medium',
  // A prompt variant (the build's second check): its own drafts and checks, judged again only for the
  // stories whose kept items changed (the others take the baseline's cached verdicts); `--only` limits
  // the stories written again, by slug
  variant: arg('variant'),
  only: arg('only')?.split(','),
}
mkdirSync(OUT, { recursive: true })
const KEYS_DIR = fileURLToPath(new URL('./overviews/gapKeys/', import.meta.url))

const readJson = <T>(file: string) => JSON.parse(readFileSync(file, 'utf8')) as T
const writeJson = (name: string, value: unknown) => writeFileSync(join(OUT, `${name}.json`), JSON.stringify(value, null, 2))

/** One structured call on a production tier at its effort; the task cap meters it, so the per-step costs come from the cap. */
async function call<T>(tier: 'small' | 'medium' | 'large', schema: z.ZodType<T>, prompt: Prompt) {
  const { name, reasoningEffort } = config.llm.models[tier]
  try {
    const parsed = (await createChatModel({ name, reasoningEffort })
      .withStructuredOutput(schema)
      .invoke([{ role: 'user', content: promptText(prompt) }])) as T
    return { parsed, outcome: 'ok', costUsd: 0, model: name }
  } catch (err) {
    return { parsed: null, outcome: `error: ${(err as Error).message}`, costUsd: 0, model: name }
  }
}

async function main() {
  const cap = installEvalCap(arg('cap'))
  const spent = () => Number(/this command \$([0-9.]+)/.exec(cap.line())?.[1] ?? 0)
  const costs: Record<string, number> = {}
  let last = 0
  const mark = (step: string) => {
    const now = spent()
    costs[step] = (costs[step] ?? 0) + now - last
    last = now
    console.log(`${step}: ${cap.line()}`)
  }

  const keys = readdirSync(KEYS_DIR)
    .filter(f => f.endsWith('.json'))
    .map(f => readJson<Key>(join(KEYS_DIR, f)))

  // The glossary a story would get: the headwords its named terms map to, of terms in at least 3 stories
  const glossaryOf = GLOSSARY
    ? glossaryHeadwords(
        readJson<Record<string, string[]>>(join(GLOSSARY, '1b-terms.json')),
        readJson<{ headword: string; members: string[] }[]>(join(GLOSSARY, '1b-merge.json')),
      )
    : new Map<string, string[]>()

  const db = await openReadOnlyDb()
  const inputs = await db.read(async d => {
    const out = []
    for (const key of keys) {
      const [row] = await d.$queryRaw<{ id: string; plain: string }[]>`
        SELECT id, concat_ws(E'\n\n', title, summary, relevance_reasons) AS plain FROM stories WHERE slug = ${key.slug} AND status = 'published'`
      out.push(row ? { key, storyId: row.id, read: await readLegacyImport(d, row.id), plain: row.plain } : { key, storyId: null, read: null, plain: '' })
    }
    return out
  })
  await db.close()

  const judge = createChatModel({ name: 'gpt-6.1-sol', reasoningEffort: 'high' })
  const result = await runExplainer(options, {
    inputs,
    glossaryOf,
    cache: {
      get: <T>(name: string) => (existsSync(join(OUT, `${name}.json`)) ? readJson<T>(join(OUT, `${name}.json`)) : null),
      put: writeJson,
    },
    write: prompt => call('large', backgroundSchema, prompt),
    check: prompt => call(options.checkTier, factCheckSchema, prompt),
    judge: async prompt => (await judge.withStructuredOutput(judgeSchema).invoke([{ role: 'user', content: prompt }])) as Judged,
    mark,
    costs,
    log: line => console.log(line),
  })

  if (result.kind === 'compare') {
    writeJson(`check-compare${result.suffix}`, result.compare)
    console.log(JSON.stringify(result.compare, null, 2))
  } else {
    writeJson(`summary${result.suffix}`, result.summary)
    writeJson(`items${result.suffix}`, result.items)
    writeJson(`needs${result.suffix}`, result.rows)
    console.log(JSON.stringify(result.summary, null, 2))
  }
  console.log(cap.line())
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
