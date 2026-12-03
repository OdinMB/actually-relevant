/**
 * Explainer measurement (2026-12-03; Direction 2 of `.plans/2026-12-03_explainer.md`): short
 * background items written from a researched story's evidence pool alone, after its article, and
 * judged against the gap keys' needs. Not a product step; nothing is written to the database.
 *
 *   1. write: for each gap-key story, the pool and article a first research pass would read
 *      (`readLegacyImport`: the newest research run's sources and facts, and the published researched
 *      text), and one large-tier call that picks at most 3 things the article relies on but does not
 *      explain and writes 1 to 2 sentences on each, citing pool facts. No search.
 *   2. check: research's own checks on each sentence, as the glossary's entries are checked (code:
 *      cites nothing, cites a missing fact, copies a source; research's small-tier fact check with
 *      its copying rules). A failing sentence is dropped; an item with none left is not shown.
 *   3. judge: one strong-judge call per story (gpt-6.1-sol at high, as the `context` step's judge):
 *      each need's main point read three ways (the article alone, the article with the kept items,
 *      and whether any pool fact states it at all), each kept sentence against its cited facts, and
 *      whether each kept item explains what a glossary entry the story would get already explains.
 *
 * Run: DATABASE_URL=<eval copy> OPENAI_API_KEY=… npx tsx src/scripts/eval/explainer.ts --out <dir> --cap <name>
 * Each step's answers are cached in --out, so a rerun pays only for what is missing.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { config } from '../../config.js'
import { createChatModel } from '../../services/llm.js'
import { escapeXml } from '../../lib/xml.js'
import { FACTS_INTRO, buildFactCheckPromptParts, factsBlock, type PoolSourceBrief } from '../../prompts/research.js'
import { factCheckSchema, type FactCheck } from '../../schemas/research.js'
import { evidenceFor, judgedProblems, numberHints, unjudgedLabels, type CheckedDraftItem, type PoolFact } from '../../services/researchChecks.js'
import { checkCopying, sourceLines, type WordingSource } from '../../services/researchCopying.js'
import { readLegacyImport } from '../../services/legacyPool.js'
import { promptText } from '../../lib/promptCache.js'
import { openReadOnlyDb } from './readOnlyDb.js'
import { installEvalCap } from './taskCap.js'

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}
const OUT = arg('out') ?? 'explainer-out'
const GLOSSARY = arg('glossary') // the glossary measurement's folder: its per-story terms and merge
const FALLBACK = process.argv.includes('--fallback')
mkdirSync(OUT, { recursive: true })
const KEYS_DIR = fileURLToPath(new URL('./overviews/gapKeys/', import.meta.url))
const BACKGROUND_SLOTS = new Set(['compared', 'key_term'])

const cached = async <T>(name: string, make: () => Promise<T>): Promise<T> => {
  const file = join(OUT, `${name}.json`)
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as T
  const value = await make()
  writeFileSync(file, JSON.stringify(value, null, 2))
  return value
}

async function inPool<T, R>(items: T[], n: number, fn: (t: T, i: number) => Promise<R>): Promise<R[]> {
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

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9.%' -]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

interface KeyNeed {
  id: string
  slot: string
  need: string
  kind: string
  importance: string
  inStory: string | null
  accepts: string
}
interface Key {
  slug: string
  title: string
  needs: KeyNeed[]
}

/** One structured call on a production tier at its effort; the task cap meters it, so the per-step costs come from the cap. */
async function call<T>(
  tier: 'small' | 'large',
  schema: z.ZodType<T>,
  prompt: string,
): Promise<{ parsed: T | null; outcome: string; costUsd: number; model: string }> {
  const { name, reasoningEffort } = config.llm.models[tier]
  try {
    const parsed = (await createChatModel({ name, reasoningEffort })
      .withStructuredOutput(schema)
      .invoke([{ role: 'user', content: prompt }])) as T
    return { parsed, outcome: 'ok', costUsd: 0, model: name }
  } catch (err) {
    return { parsed: null, outcome: `error: ${(err as Error).message}`, costUsd: 0, model: name }
  }
}

// ---------- the explainer prompt (a candidate production prompt)
const explainerSchema = z.object({
  items: z
    .array(
      z.object({
        subject: z.string().describe('What the item explains, in a few words: "Bundibugyo virus", "Indonesia\'s 2015 fire season".'),
        kind: z.enum(['term', 'baseline', 'precedent']),
        sentences: z
          .array(
            z.object({
              text: z.string().describe('One plain sentence in American English.'),
              factIds: z.array(z.string()).describe('The ids of the facts in <FACTS> that state everything in the sentence, e.g. "S1F2".'),
            }),
          )
          .describe('1 or 2 sentences.'),
      }),
    )
    .describe('At most 3 items; none when the facts support none.'),
})
type ExplainerDraft = z.infer<typeof explainerSchema>

const EXPLAINER_RULES = `<ROLE>
You add short background to a researched news story for a news site's general readers.
</ROLE>

<GOAL>
Find at most three things the article in <ARTICLE> relies on but does not explain, which a smart 16-year-old would need to follow it, and explain each in one or two sentences from the facts in <FACTS> only. Each is one of:
- "term": what a named thing is (a disease, a treaty, an armed group, a technology, a legal or scientific concept), when the article names it without saying what it is.
- "baseline": how big or unusual the story's central figure or event is, against an earlier year, another place or a known average, when the article gives no comparison.
- "precedent": what happened before that the story builds on, or the stated reason behind a rule or decision it reports.
</GOAL>

<RULES>
- Use only what the facts state; add nothing from memory. Each sentence cites, by id, every fact it uses, and says nothing its cited facts do not state: each name, figure, date and place in it appears in one of them.
- Explain only what the article leaves unexplained. Never restate what the article already says, and never report the story's own news again.
- Leave out household names (the United Nations, the WHO, NATO as a name, the European Union) and everyday topics (a heatwave, a flood, inflation).
- When no fact explains a thing the article leaves open, leave it out. No items at all is a correct answer, and better than a weak one.
- No figures unless a fact gives them, with the scope and date it gives.
- Write in your own words: never restate a fact's SENTENCE or its statement, and carry no run of a source's words beyond names, titles and technical terms. No quotation marks.
- A check drops any sentence that renders a source sentence of two or more clauses clause by clause, in its order, with words swapped for synonyms. Build each sentence anew: open it with another element than the source does, join facts the sources keep apart, and never reuse a source's clause with synonyms swapped in. Names, figures, units and technical terms stay as they are.
- Plain words, no hype, American English. Each sentence is published as written under a "Background" heading, so it is about the subject itself, never about the facts, the sources or the article.
</RULES>`

const buildExplainerPrompt = (article: string, sources: PoolSourceBrief[]) => `${EXPLAINER_RULES}

<ARTICLE>
${escapeXml(article)}
</ARTICLE>

<FACTS>
${FACTS_INTRO}
${factsBlock(sources, [])}
</FACTS>`

// ---------- the strong judge
const READING = z.enum(['met', 'partial', 'unmet'])
const judgeSchema = z.object({
  needs: z.array(
    z.object({
      id: z.string(),
      mainPoint: z.string().describe('The one thing in ACCEPTS a reader most needs, which its other parts serve.'),
      article: READING,
      withBackground: READING,
      poolHasIt: z.enum(['yes', 'partly', 'no']).describe('Whether any fact in <FACTS> states the main point at all, whether or not anything used it.'),
      why: z.string(),
    }),
  ),
  sentences: z.array(z.object({ id: z.string(), verdict: z.enum(['supported', 'partly', 'unsupported']), why: z.string() })),
  items: z.array(
    z.object({
      id: z.string(),
      glossary: z.string().nullable().describe('The headword in <GLOSSARY> whose general entry already explains what this item explains, or null.'),
      addsToArticle: z.boolean().describe('Whether the item tells the reader something the article does not.'),
    }),
  ),
})
type Judged = z.infer<typeof judgeSchema>

const JUDGE_RULES = `<ROLE>
You judge background items added to a news story, for an evaluation.
</ROLE>

<TASKS>
1. For each need in <NEEDS>: name its main point (the one thing in ACCEPTS a reader most needs, which its other parts serve), then read it three ways, each "met" (the main point stated as ACCEPTS asks: the figure with its scope, or the fact, from a named source), "partial" (another part of what ACCEPTS asks for, or the main point without its scope or source) or "unmet" (nothing it asks for; the same topic alone is unmet):
   - "article": the article in <ARTICLE> alone.
   - "withBackground": the article together with the background items in <BACKGROUND>. Each item shows the outlets of the facts it cites, so an item names its sources.
   Then "poolHasIt": whether any fact in <FACTS> states the main point at all ("yes"), part of it ("partly") or none of it ("no").
2. For each sentence in <BACKGROUND>: "supported" when its cited facts state everything in it, "partly" when its core is stated but a detail is not, "unsupported" when they do not state it or contradict it. Judge only against the cited facts' text.
3. For each item in <BACKGROUND>: the headword in <GLOSSARY> whose general definition already explains what the item explains (null when none), and whether the item tells the reader something the article does not.
Answer for every need, sentence and item given.
</TASKS>`

interface KeptItem {
  id: string
  subject: string
  kind: string
  sentences: { id: string; text: string; factIds: string[] }[]
}

const buildJudgePrompt = (
  article: string,
  items: KeptItem[],
  facts: Map<string, { statement: string; outlet: string }>,
  needs: KeyNeed[],
  glossary: string[],
) => `${JUDGE_RULES}

<ARTICLE>
${escapeXml(article)}
</ARTICLE>

<BACKGROUND>
${
  items.length === 0
    ? 'No background items.'
    : items
        .map(
          i =>
            `<ITEM id="${i.id}" subject="${escapeXml(i.subject)}" kind="${i.kind}">\n${i.sentences
              .map(s => {
                const cited = s.factIds.map(id => facts.get(id)).filter(Boolean) as { statement: string; outlet: string }[]
                return `<SENTENCE id="${s.id}" sources="${escapeXml([...new Set(cited.map(c => c.outlet))].join(', '))}">${escapeXml(s.text)}\n${s.factIds
                  .map(id => `<CITED_FACT id="${id}">${escapeXml(facts.get(id)?.statement ?? '(missing)')}</CITED_FACT>`)
                  .join('\n')}</SENTENCE>`
              })
              .join('\n')}\n</ITEM>`,
        )
        .join('\n')
}
</BACKGROUND>

<FACTS>
${[...facts.entries()].map(([id, f]) => `<FACT id="${id}" outlet="${escapeXml(f.outlet)}">${escapeXml(f.statement)}</FACT>`).join('\n')}
</FACTS>

<NEEDS>
${needs.map(n => `<NEED id="${n.id}">\n<NEED_TEXT>${escapeXml(n.need)}</NEED_TEXT>\n<ACCEPTS>${escapeXml(n.accepts)}</ACCEPTS>\n</NEED>`).join('\n')}
</NEEDS>

<GLOSSARY>
${glossary.length === 0 ? 'None.' : glossary.map(g => `<HEADWORD>${escapeXml(g)}</HEADWORD>`).join('\n')}
</GLOSSARY>`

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

  const keys: Key[] = readdirSync(KEYS_DIR)
    .filter(f => f.endsWith('.json'))
    .map(f => JSON.parse(readFileSync(join(KEYS_DIR, f), 'utf8')) as Key)

  // The glossary a story would get: the headwords its named terms map to, of terms in at least 3 stories
  const glossaryOf = new Map<string, string[]>()
  if (GLOSSARY) {
    const perStory = JSON.parse(readFileSync(join(GLOSSARY, '1b-terms.json'), 'utf8')) as Record<string, string[]>
    const groups = JSON.parse(readFileSync(join(GLOSSARY, '1b-merge.json'), 'utf8')) as { headword: string; members: string[] }[]
    const headOf = new Map<string, string>()
    for (const g of groups) for (const m of g.members) headOf.set(norm(m.replace(/\s*\(\d+\)$/, '')), g.headword)
    const storiesOf = new Map<string, Set<string>>()
    for (const [id, terms] of Object.entries(perStory))
      for (const t of terms) {
        const h = headOf.get(norm(t)) ?? t
        const set = storiesOf.get(h) ?? new Set()
        set.add(id)
        storiesOf.set(h, set)
      }
    for (const [h, ids] of storiesOf) if (ids.size >= 3) for (const id of ids) glossaryOf.set(id, [...(glossaryOf.get(id) ?? []), h])
  }

  // ---------- inputs
  const db = await openReadOnlyDb()
  const inputs = await db.read(async d => {
    const out = []
    for (const k of keys) {
      const [row] = await d.$queryRaw<{ id: string; plain: string }[]>`
        SELECT id, concat_ws(E'\n\n', title, summary, relevance_reasons) AS plain FROM stories WHERE slug = ${k.slug} AND status = 'published'`
      if (!row) {
        out.push({ key: k, storyId: null, read: null, plain: '' })
        continue
      }
      out.push({ key: k, storyId: row.id, read: await readLegacyImport(d, row.id), plain: row.plain })
    }
    return out
  })
  await db.close()

  interface Prepared {
    key: Key
    storyId: string
    article: string
    briefs: PoolSourceBrief[]
    facts: Map<string, PoolFact>
    outlets: Map<string, string>
  }
  const prepared: Prepared[] = []
  const skipped: { slug: string; why: string }[] = []
  for (const { key, storyId, read, plain } of inputs) {
    if (!storyId || !read) {
      skipped.push({ slug: key.slug, why: 'not a published story in the copy' })
      continue
    }
    const research = read.version?.research
    // --fallback: only the stories research fell back on, beside their single-source text
    if (FALLBACK === !!research) {
      skipped.push({ slug: key.slug, why: research ? 'researched (not in this run)' : 'no researched text' })
      continue
    }
    const live = read.pool.facts.filter(f => f.drop === null)
    if (live.length === 0) {
      skipped.push({ slug: key.slug, why: 'no pool facts' })
      continue
    }
    const briefs: PoolSourceBrief[] = read.pool.sources
      .map(s => ({
        id: s.ref,
        outlet: s.outlet,
        kind: s.kind as PoolSourceBrief['kind'],
        country: s.country,
        date: s.date,
        relation: s.relation as PoolSourceBrief['relation'],
        facts: live
          .filter(f => f.sourceRef === s.ref)
          .map(f => ({ id: f.ref, statement: f.statement, supportingSentence: f.supportingSentence, measures: f.measures })),
        voices: [],
      }))
      .filter(b => b.facts.length > 0)
    const facts = new Map<string, PoolFact>(briefs.flatMap(b => b.facts.map(f => [f.id, f] as const)))
    const outlets = new Map(briefs.flatMap(b => b.facts.map(f => [f.id, b.outlet] as const)))
    const article = research
      ? [research.paragraphs.map(par => par.sentences.map(s => s.text).join(' ')).join('\n\n'), ...research.whyThisMatters.map(w => `- ${w.text}`)]
          .filter(Boolean)
          .join('\n\n')
      : plain
    prepared.push({ key, storyId, article, briefs, facts, outlets })
  }
  console.log(`stories: ${prepared.length} of ${keys.length}; skipped: ${JSON.stringify(skipped)}`)

  // ---------- 1 write
  const drafts = await cached('1-drafts', async () =>
    inPool(prepared, 6, async p => {
      const res = await call<ExplainerDraft>('large', explainerSchema, buildExplainerPrompt(p.article, p.briefs))
      return { slug: p.key.slug, outcome: res.outcome, costUsd: res.costUsd, model: res.model, draft: res.parsed }
    }),
  )
  mark('1 write')

  // ---------- 2 check
  const checks = await cached('2-checks', async () =>
    inPool(prepared, 6, async (p, i) => {
      const draft = drafts[i]!.draft
      if (!draft || draft.items.length === 0) return { slug: p.key.slug, sentences: [], costUsd: 0, outcome: 'none' }
      const flat = draft.items.flatMap((it, ii) => it.sentences.map((s, si) => ({ ii, si, label: `Item ${ii + 1} sentence ${si + 1}`, ...s })))
      const items: CheckedDraftItem[] = flat.map(s => {
        const evidence = evidenceFor(s.factIds, p.facts)
        return { item: { part: 'story', label: s.label, text: s.text, cited: true, factIds: s.factIds }, evidence, numberHints: numberHints(s.text, evidence) }
      })
      const wording: WordingSource[] = p.briefs.map(b => ({ id: b.id, title: '', facts: b.facts, voices: [] }))
      const lines = sourceLines(wording)
      const copying = checkCopying(
        items.map(x => x.item),
        wording,
        config.research.copiedRunWords,
      ).problems
      const res = await call<FactCheck>(
        'small',
        factCheckSchema,
        promptText(
          buildFactCheckPromptParts(
            items.map(x => ({ label: x.item.label, text: x.item.text, facts: x.evidence, numbersNotFound: x.numberHints })),
            lines,
            [...p.facts.values()],
          ),
        ),
      )
      const unjudged = res.parsed ? new Set(unjudgedLabels(res.parsed, items)) : new Set(flat.map(s => s.label))
      const judged = res.parsed ? judgedProblems(res.parsed, items, lines) : []
      return {
        slug: p.key.slug,
        outcome: res.outcome,
        costUsd: res.costUsd,
        sentences: flat.map(s => ({
          item: s.ii,
          index: s.si,
          text: s.text,
          factIds: s.factIds,
          problems: [
            ...(s.factIds.length === 0 ? ['cites no fact'] : []),
            ...s.factIds.filter(id => !p.facts.has(id)).map(id => `cites ${id}, which does not exist`),
            ...copying.filter(c => c.label === s.label).map(c => c.problem),
            ...judged.filter(c => c.label === s.label).map(c => c.problem),
            ...(unjudged.has(s.label) ? ['the fact check gave no verdict'] : []),
          ],
        })),
      }
    }),
  )
  mark('2 check')

  // ---------- 3 judge
  const kept: KeptItem[][] = prepared.map((p, i) => {
    const draft = drafts[i]!.draft
    const checked = checks[i]!.sentences
    return (draft?.items ?? [])
      .map((it, ii) => ({
        id: `B${ii + 1}`,
        subject: it.subject,
        kind: it.kind,
        sentences: checked
          .filter(s => s.item === ii && s.problems.length === 0)
          .map(s => ({ id: `B${ii + 1}.${s.index + 1}`, text: s.text, factIds: s.factIds })),
      }))
      .filter(it => it.sentences.length > 0)
  })
  const judged = await cached('3-judged', async () =>
    inPool(prepared, 4, async (p, i) => {
      const needs = p.key.needs.filter(n => BACKGROUND_SLOTS.has(n.slot) || n.kind === 'term')
      if (needs.length === 0 && kept[i]!.length === 0) return { slug: p.key.slug, answer: null, outcome: 'nothing to judge', costUsd: 0 }
      const facts = new Map([...p.facts.entries()].map(([id, f]) => [id, { statement: f.statement, outlet: p.outlets.get(id) ?? '' }]))
      const model = createChatModel({ name: 'gpt-6.1-sol', reasoningEffort: 'high' })
      try {
        const answer = (await model
          .withStructuredOutput(judgeSchema)
          .invoke([{ role: 'user', content: buildJudgePrompt(p.article, kept[i]!, facts, needs, glossaryOf.get(p.storyId) ?? []) }])) as Judged
        return { slug: p.key.slug, answer, outcome: 'ok', costUsd: 0 }
      } catch (err) {
        return { slug: p.key.slug, answer: null, outcome: `error: ${(err as Error).message}`, costUsd: 0 }
      }
    }),
  )
  mark('3 judge')

  // ---------- score
  const rows = prepared.flatMap((p, i) => {
    const answer = (judged[i] as { answer: Judged | null }).answer
    return p.key.needs
      .filter(n => BACKGROUND_SLOTS.has(n.slot) || n.kind === 'term')
      .map(n => {
        const a = answer?.needs.find(x => x.id === n.id)
        return {
          slug: p.key.slug,
          id: n.id,
          slot: n.slot,
          kind: n.kind,
          importance: n.importance,
          open: n.inStory === null,
          background: BACKGROUND_SLOTS.has(n.slot),
          term: n.kind === 'term',
          need: n.need,
          mainPoint: a?.mainPoint ?? null,
          article: a?.article ?? null,
          withBackground: a?.withBackground ?? null,
          poolHasIt: a?.poolHasIt ?? null,
          why: a?.why ?? null,
        }
      })
  })
  const tally = (set: typeof rows) => {
    const count = (f: (r: (typeof rows)[number]) => boolean) => set.filter(f).length
    return {
      n: set.length,
      judged: count(r => r.withBackground !== null),
      articleMet: count(r => r.article === 'met'),
      articlePartial: count(r => r.article === 'partial'),
      met: count(r => r.withBackground === 'met' || r.article === 'met'),
      partial: count(r => r.withBackground !== 'met' && r.article !== 'met' && (r.withBackground === 'partial' || r.article === 'partial')),
      poolYes: count(r => r.poolHasIt === 'yes'),
      poolPartly: count(r => r.poolHasIt === 'partly'),
      poolNo: count(r => r.poolHasIt === 'no'),
      metWherePoolYes: count(r => r.poolHasIt === 'yes' && (r.withBackground === 'met' || r.article === 'met')),
      newlyMet: count(r => r.withBackground === 'met' && r.article !== 'met'),
    }
  }
  const sets = {
    backgroundOpenMust: tally(rows.filter(r => r.background && r.open && r.importance === 'must')),
    termNeeds: tally(rows.filter(r => r.term)),
    allBackgroundAndTerm: tally(rows),
  }

  const allSentences = checks.flatMap(c => c.sentences)
  const judgedSentences = judged.flatMap(j => (j as { answer: Judged | null }).answer?.sentences ?? [])
  const judgedItems = judged.flatMap(j => (j as { answer: Judged | null }).answer?.items ?? [])
  const drafted = drafts.flatMap(d => d.draft?.items ?? [])
  const summary = {
    stories: prepared.length,
    skipped,
    storiesWithItems: kept.filter(k => k.length > 0).length,
    itemsDrafted: drafted.length,
    itemsKept: kept.flat().length,
    itemsByKind: Object.fromEntries(['term', 'baseline', 'precedent'].map(k => [k, kept.flat().filter(i => i.kind === k).length])),
    sentencesDrafted: allSentences.length,
    sentencesKept: allSentences.filter(s => s.problems.length === 0).length,
    dropReasons: Object.entries(
      allSentences
        .flatMap(s => s.problems.map(p => p.replace(/S\d+F\d+|E\d+F\d+|\d+/g, '#').slice(0, 60)))
        .reduce<Record<string, number>>((m, p) => ((m[p] = (m[p] ?? 0) + 1), m), {}),
    ).sort((a, b) => b[1] - a[1]),
    strongJudgeOnKept: {
      supported: judgedSentences.filter(s => s.verdict === 'supported').length,
      partly: judgedSentences.filter(s => s.verdict === 'partly').length,
      unsupported: judgedSentences.filter(s => s.verdict === 'unsupported').length,
    },
    items: {
      // The judge sometimes writes the null as text
      duplicateGlossary: judgedItems.filter(i => i.glossary !== null && !/^(null|none|)$/i.test(i.glossary.trim())).length,
      addsNothing: judgedItems.filter(i => !i.addsToArticle).length,
    },
    needs: sets,
    costs,
    perStory: {
      write: drafts.reduce((s, d) => s + d.costUsd, 0) / Math.max(1, prepared.length),
      check: checks.reduce((s, c) => s + c.costUsd, 0) / Math.max(1, prepared.length),
    },
  }
  writeFileSync(join(OUT, 'summary.json'), JSON.stringify(summary, null, 2))
  writeFileSync(
    join(OUT, 'items.json'),
    JSON.stringify(
      prepared.map((p, i) => ({
        slug: p.key.slug,
        kept: kept[i],
        dropped: checks[i]!.sentences.filter(s => s.problems.length > 0),
        judgedItems: (judged[i] as { answer: Judged | null }).answer?.items ?? [],
        judgedSentences: (judged[i] as { answer: Judged | null }).answer?.sentences ?? [],
      })),
      null,
      2,
    ),
  )
  writeFileSync(join(OUT, 'needs.json'), JSON.stringify(rows, null, 2))
  console.log(JSON.stringify(summary, null, 2))
  console.log(cap.line())
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
