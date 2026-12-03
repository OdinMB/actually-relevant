/**
 * The glossary measurement (2026-12-02, owner-approved spend): how far a fully automatic glossary
 * gets, with no person reviewing entries. Not a product build; its own command, run once.
 *
 *   tsx src/scripts/eval/glossary.ts --cap <name> --out <folder>
 *
 * Steps, each cached in the out folder so a rerun pays only for what is missing:
 *   1. candidates: (a) recurring capitalized phrases (free) and (b) one small call per 12 stories
 *      naming the terms a general reader would need explained; synonyms merged by one call; top 50.
 *      A judge maps the gap keys' 34 key_term needs onto each list.
 *   2. entries: 25 terms drafted from one search each (definition apart from a dated line), each
 *      sentence judged against its cited sources plus the code number check.
 *   3. matching: alias lookup over every published story, one small call per matched story to
 *      confirm the sense and whether the entry helps there.
 *   4. re-judge: each key_term need against the entries matching attached to its story.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { createChatModel } from '../../services/llm.js'
import { searchTavily, type TavilyResult } from '../../lib/tavily.js'
import { findUnsupportedNumbers } from '../../lib/numbers.js'
import { config } from '../../config.js'
import { openReadOnlyDb } from './readOnlyDb.js'
import { installEvalCap } from './taskCap.js'

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}
const OUT = arg('out') ?? 'glossary-out'
mkdirSync(OUT, { recursive: true })
const KEYS_DIR = fileURLToPath(new URL('./overviews/gapKeys/', import.meta.url))

const cached = async <T>(name: string, make: () => Promise<T>): Promise<T> => {
  const file = join(OUT, `${name}.json`)
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as T
  const value = await make()
  writeFileSync(file, JSON.stringify(value, null, 2))
  return value
}

interface Story {
  id: string
  slug: string
  date: string
  text: string
}
interface TermNeed {
  slug: string
  need: string
  accepts: string
}

const small = () => createChatModel({ name: config.llm.models.small.name, reasoningEffort: 'low' })
const medium = () => createChatModel({ name: config.llm.models.medium.name, reasoningEffort: 'low' })
const large = () => createChatModel({ name: config.llm.models.large.name, reasoningEffort: 'medium' })

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9.%' -]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

async function pool<T, R>(items: T[], n: number, fn: (t: T, i: number) => Promise<R>): Promise<R[]> {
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

// ---------- step 1a: free recurrence of capitalized phrases
const STOP = new Set(
  'The A An In On At Of For And But Or To From By With As After Before Over Under Its It This That These Those New Why How What When Who Where Is Are Was Were Will Could Would Should May Might Can Says Say Said US U.S. UN EU'.split(
    ' ',
  ),
)
function capitalizedPhrases(text: string): Set<string> {
  const found = new Set<string>()
  for (const sentence of text.split(/(?<=[.!?:])\s+|\n+/)) {
    const words = sentence.split(/\s+/)
    let run: string[] = []
    const flush = () => {
      while (run.length && STOP.has(run[0]!)) run.shift()
      if (run.length)
        found.add(
          run
            .join(' ')
            .replace(/[,;:.()"“”]+$/g, '')
            .replace(/^[("“]+/, ''),
        )
      run = []
    }
    words.forEach((w, i) => {
      const clean = w.replace(/^[("“]+|[,;:.()"“”]+$/g, '')
      const cap = /^[A-Z][A-Za-z0-9’'-]*$/.test(clean) || /^[A-Z0-9]{2,}$/.test(clean)
      if (cap && !(i === 0 && STOP.has(clean))) run.push(clean)
      else flush()
    })
    flush()
  }
  return found
}

// ---------- prompts
const termsSchema = z.object({
  stories: z.array(z.object({ id: z.string(), terms: z.array(z.string()) })),
})
const TERMS_PROMPT = `You read short news-story texts and name, for each story, the terms a general reader might need explained to understand that story: named bodies, agreements, diseases, technologies, legal or scientific concepts, mechanisms, armed groups, places whose role is not obvious.
Rules:
- 0 to 4 terms per story; fewer is fine. Only terms the text itself uses (in any wording).
- Leave out everyday topics a reader knows (heatwave, flood, drought, war, sanctions, elections, inflation) and household names (United Nations, European Union, United States, China).
- Write each term in a canonical, reusable short form a glossary would use as its headword, the same way every time: "Bundibugyo virus", "NATO Article 5", "Strait of Hormuz", "antimicrobial resistance", "El Niño".
- Story-specific details (one law's clause, one company's deal) are not terms.
Answer with every story id given.`

const mergeSchema = z.object({ groups: z.array(z.object({ headword: z.string(), members: z.array(z.string()) })) })
const MERGE_PROMPT = `Below are candidate glossary headwords with how many stories named them. Group the ones that mean the same thing or that one glossary entry would cover (spelling variants, abbreviations, "X" and "X outbreak", "Article 5" and "NATO Article 5"). Do not group merely related things (HIV and PEPFAR are separate). Give each group the best headword. Every candidate must appear in exactly one group; singletons are groups of one.`

const mapSchema = z.object({ needs: z.array(z.object({ index: z.number(), term: z.string().nullable(), why: z.string() })) })
const MAP_PROMPT = `Each numbered need is something a reader of a particular news story needed explained. Below is a list of glossary headwords. For each need, name the one headword whose entry, written as a general definition, would meet the need (fully or mostly), or null when none would. A need about one story's specifics (a clause, one lawsuit's claims, one report's measure) is met only by a headword about exactly that. Answer for every index.`

const entrySchema = z.object({
  headword: z.string(),
  aliases: z
    .array(z.string())
    .describe(
      'Other ways news text names it, including abbreviations, exactly as they would appear in text. Leave out forms that commonly mean something else.',
    ),
  definition: z
    .array(z.object({ sentence: z.string(), sources: z.array(z.number()) }))
    .describe('2 to 4 plain sentences that stay true for years: what it is, how it works, why it matters. Each cites the numbered sources that state it.'),
  dated: z.boolean().describe('True when the term has a status that changes within months (an outbreak, a conflict, a negotiation).'),
  whereItStands: z
    .object({ sentence: z.string(), sources: z.array(z.number()), asOf: z.string() })
    .nullable()
    .describe('For a dated term: one sentence on its current status, with the date it holds for (YYYY-MM-DD). Null otherwise.'),
})
const ENTRY_PROMPT = `Write one glossary entry for a news site's general readers, from the numbered sources only. Use only what the sources state; do not add facts from memory. No figures unless a source gives them. American English, plain words, no hype. Keep the lasting definition apart from the current status.`

const checkSchema = z.object({ sentences: z.array(z.object({ index: z.number(), verdict: z.enum(['supported', 'partly', 'unsupported']), why: z.string() })) })
const CHECK_PROMPT = `Check each numbered sentence of a glossary entry against the sources it cites. "supported": the cited sources state everything in it. "partly": the core is stated but a detail is not. "unsupported": the sources do not state it, or contradict it. Judge only against the given sources text, not your own knowledge.`

const senseSchema = z.object({ terms: z.array(z.object({ headword: z.string(), verdict: z.enum(['helps', 'passing', 'wrong_sense']), why: z.string() })) })
const SENSE_PROMPT = `A news story's text is shown with glossary entries that may be attached beside it. Be strict: an entry earns its place beside a story only when it clearly helps this story's reader. For each, decide:
- "wrong_sense": the text uses the word for something other than what the entry defines (Amazon the company vs the rainforest; RSF the press-freedom group vs Sudan's Rapid Support Forces), or the story is not about it at all.
- "passing": the term is mentioned only in passing, is not needed to follow the story, or is a term nearly every adult reader already knows (artificial intelligence, the WHO, NATO as a name), so the entry would add little.
- "helps": the term is central to the story, and a reader who does not know it would miss or misread what the story says.`

const judgeSchema = z.object({ verdict: z.enum(['met', 'partly', 'not_met']), why: z.string() })
const JUDGE_PROMPT = `A reader of a news story needed something explained. Glossary entries are shown beside the story. Decide whether the entries meet the need: "met" when what they say meets the acceptance rule; "partly" when they cover a real part of it; "not_met" otherwise. Judge only by what the entries say.`

const withSchema = <S extends z.ZodTypeAny>(model: ReturnType<typeof small>, schema: S) =>
  model.withStructuredOutput(schema) as unknown as { invoke: (messages: { role: string; content: string }[]) => Promise<z.infer<S>> }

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

  const db = await openReadOnlyDb()
  const stories = await db.read(
    d => d.$queryRaw<Story[]>`
      SELECT id, slug, to_char(date_published, 'YYYY-MM-DD') AS date,
             concat_ws(E'\n', title, title_label, summary, relevance_summary) AS text
      FROM stories WHERE status = 'published' AND slug IS NOT NULL ORDER BY date_published`,
  )
  await db.close()
  console.log(`stories: ${stories.length}`)
  const bySlug = new Map(stories.map(s => [s.slug, s]))

  const needs: TermNeed[] = []
  for (const f of readdirSync(KEYS_DIR).filter(f => f.endsWith('.json'))) {
    const key = JSON.parse(readFileSync(join(KEYS_DIR, f), 'utf8')) as { slug: string; needs: { kind: string; need: string; accepts: string }[] }
    for (const n of key.needs.filter(n => n.kind === 'term')) needs.push({ slug: key.slug, need: n.need, accepts: n.accepts })
  }
  console.log(
    `term needs: ${needs.length}; key stories in the DB: ${new Set(needs.map(n => n.slug)).size} of which found ${[...new Set(needs.map(n => n.slug))].filter(s => bySlug.has(s)).length}`,
  )

  // 1a
  const capCounts = new Map<string, number>()
  for (const s of stories) for (const p of capitalizedPhrases(s.text)) capCounts.set(p, (capCounts.get(p) ?? 0) + 1)
  const capTop = [...capCounts.entries()]
    .filter(([p]) => p.length > 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 50)

  // 1b
  const batches: Story[][] = []
  for (let i = 0; i < stories.length; i += 12) batches.push(stories.slice(i, i + 12))
  const perStory = await cached('1b-terms', async () => {
    const m = withSchema(small(), termsSchema)
    const answers = await pool(batches, 6, async batch => {
      const text = batch.map(s => `<story id="${s.id}">\n${s.text}\n</story>`).join('\n')
      try {
        return (
          await m.invoke([
            { role: 'system', content: TERMS_PROMPT },
            { role: 'user', content: text },
          ])
        ).stories
      } catch (err) {
        console.log(`batch failed: ${(err as Error).message}`)
        return []
      }
    })
    return Object.fromEntries(answers.flat().map(a => [a.id, a.terms]))
  })
  mark('1b terms')
  const rawCounts = new Map<string, { label: string; ids: Set<string> }>()
  for (const [id, terms] of Object.entries(perStory as Record<string, string[]>))
    for (const t of terms) {
      const k = norm(t)
      const e = rawCounts.get(k) ?? { label: t, ids: new Set() }
      e.ids.add(id)
      rawCounts.set(k, e)
    }
  const candidates = [...rawCounts.values()].sort((a, b) => b.ids.size - a.ids.size).slice(0, 250)
  const groups = await cached('1b-merge', async () => {
    const list = candidates.map(c => `${c.label} (${c.ids.size})`).join('\n')
    return (
      await withSchema(medium(), mergeSchema).invoke([
        { role: 'system', content: MERGE_PROMPT },
        { role: 'user', content: list },
      ])
    ).groups
  })
  mark('1b merge')
  const labelToIds = new Map(candidates.map(c => [norm(c.label), c.ids]))
  const merged = groups
    .map(g => {
      const ids = new Set<string>()
      for (const m of g.members) for (const id of labelToIds.get(norm(m.replace(/\s*\(\d+\)$/, ''))) ?? []) ids.add(id)
      return { headword: g.headword, members: g.members, ids }
    })
    .filter(g => g.ids.size > 0)
    .sort((a, b) => b.ids.size - a.ids.size)
  const autoTop = merged.slice(0, 50)
  const reach = (sets: Set<string>[]) => new Set(sets.flatMap(s => [...s])).size

  const mapNeeds = async (name: string, terms: string[]) =>
    cached(name, async () => {
      const text = `Needs:\n${needs.map((n, i) => `${i}. ${n.need}`).join('\n')}\n\nHeadwords:\n${terms.join('\n')}`
      return (
        await withSchema(large(), mapSchema).invoke([
          { role: 'system', content: MAP_PROMPT },
          { role: 'user', content: text },
        ])
      ).needs
    })
  const mapAuto = await mapNeeds(
    '1-map-auto',
    autoTop.map(t => t.headword),
  )
  const mapCap = await mapNeeds(
    '1-map-capitalized',
    capTop.map(([p]) => p),
  )
  mark('1 map')

  // 2: 25 entries: the auto terms that meet a key need first, then by frequency
  const needed = new Set(mapAuto.filter(m => m.term).map(m => norm(m.term!)))
  const chosen = [...autoTop.filter(t => needed.has(norm(t.headword))), ...autoTop.filter(t => !needed.has(norm(t.headword)))].slice(0, 25)
  const today = new Date().toISOString().slice(0, 10)
  const entries = await cached('2-entries', async () =>
    pool(chosen, 4, async t => {
      let results: TavilyResult[]
      let credits: number
      try {
        const a = await searchTavily(
          { query: `what is ${t.headword}`, endDate: today, topic: 'general', depth: 'advanced', maxResults: 5 },
          config.research.tavilyApiKey,
        )
        results = a.results
        credits = a.credits
      } catch (err) {
        return { headword: t.headword, error: `search: ${(err as Error).message}` }
      }
      const sources = results.map((r, i) => `[${i + 1}] ${r.title} (${r.url}, ${r.publishedDate ?? 'no date'})\n${(r.rawContent ?? r.content).slice(0, 3000)}`)
      try {
        const entry = await withSchema(large(), entrySchema).invoke([
          { role: 'system', content: ENTRY_PROMPT },
          { role: 'user', content: `Headword: ${t.headword}\nToday: ${today}\n\n${sources.join('\n\n')}` },
        ])
        const lines = [
          ...entry.definition.map(d => ({ ...d, part: 'definition' })),
          ...(entry.whereItStands ? [{ ...entry.whereItStands, part: 'stands' }] : []),
        ]
        const checkText = lines.map((l, i) => `${i}. ${l.sentence}\n   cites: ${l.sources.join(', ')}`).join('\n')
        const check = await withSchema(medium(), checkSchema).invoke([
          { role: 'system', content: CHECK_PROMPT },
          { role: 'user', content: `Sentences:\n${checkText}\n\nSources:\n${sources.join('\n\n')}` },
        ])
        const numbers = lines.map(l => findUnsupportedNumbers(l.sentence, l.sources.map(n => sources[n - 1] ?? '').join('\n')).unsupported)
        return { headword: t.headword, stories: t.ids.size, credits, urls: results.map(r => r.url), entry, check: check.sentences, numbers }
      } catch (err) {
        return { headword: t.headword, error: `draft: ${(err as Error).message}` }
      }
    }),
  )
  mark('2 entries')

  // 3: matching
  type Entry = { headword: string; entry?: z.infer<typeof entrySchema> }
  const usable = (entries as Entry[]).filter(e => e.entry)
  const aliasRe = (a: string) => {
    const esc = a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const caseSensitive = /^[A-Z0-9-]{2,6}$/.test(a)
    return new RegExp(`(^|[^A-Za-z0-9])${esc}(?:s|es)?($|[^A-Za-z0-9])`, caseSensitive ? '' : 'i')
  }
  // A story's own named terms (step 1b) reach an entry through its merge group, though the text never spells the headword
  const groupOf = new Map<string, string>()
  for (const g of merged) for (const m of g.members) groupOf.set(norm(m.replace(/\s*\(\d+\)$/, '')), norm(g.headword))
  const namedBy = (id: string) => new Set(((perStory as Record<string, string[]>)[id] ?? []).map(t => groupOf.get(norm(t)) ?? norm(t)))
  const lookups = usable.map(e => ({
    headword: e.headword,
    res: [e.headword, ...e.entry!.aliases].filter(a => a.length > 1).map(aliasRe),
    first: e.entry!.definition[0]?.sentence ?? '',
  }))
  const seenHead = new Set<string>()
  const uniqueLookups = lookups.filter(l => !seenHead.has(norm(l.headword)) && seenHead.add(norm(l.headword)))
  let byText = 0
  let byNaming = 0
  const matches = stories
    .map(s => {
      const named = namedBy(s.id)
      const terms = uniqueLookups.filter(l => {
        const t = l.res.some(r => r.test(s.text))
        const n = named.has(norm(l.headword))
        if (t) byText++
        else if (n) byNaming++
        return t || n
      })
      return { story: s, terms }
    })
    .filter(m => m.terms.length)
  console.log(
    `lookup: ${matches.length} stories match at least one of ${uniqueLookups.length} entries (${byText} pairs by text, ${byNaming} more by the story's named terms)`,
  )
  const senses = await cached('3-senses', async () =>
    Object.fromEntries(
      await pool(matches, 8, async m => {
        const text = `Story:\n${m.story.text}\n\nEntries:\n${m.terms.map(t => `- ${t.headword}: ${t.first}`).join('\n')}`
        try {
          const a = await withSchema(createChatModel({ name: config.llm.models.small.name, reasoningEffort: 'medium' }), senseSchema).invoke([
            { role: 'system', content: SENSE_PROMPT },
            { role: 'user', content: text },
          ])
          return [m.story.id, a.terms] as const
        } catch {
          return [m.story.id, []] as const
        }
      }),
    ),
  )
  mark('3 senses')

  // 4: re-judge each need with the entries attached to its story
  const entryText = (h: string) => {
    const e = usable.find(u => u.headword === h)!.entry!
    return `${e.headword}: ${e.definition.map(d => d.sentence).join(' ')}${e.whereItStands ? ` Where it stands (${e.whereItStands.asOf}): ${e.whereItStands.sentence}` : ''}`
  }
  const judged = await cached('4-judged', async () =>
    pool(needs, 6, async n => {
      const s = bySlug.get(n.slug)
      const verdicts = s ? ((senses as Record<string, { headword: string; verdict: string }[]>)[s.id] ?? []) : []
      const attached = verdicts.filter(v => v.verdict === 'helps' && usable.some(u => u.headword === v.headword)).map(v => v.headword)
      const matched = s ? (matches.find(m => m.story.id === s.id)?.terms.map(t => t.headword) ?? []) : []
      if (!attached.length) return { ...n, attached, matched, verdict: 'not_met' as const, why: 'no entry attached' }
      const a = await withSchema(large(), judgeSchema).invoke([
        { role: 'system', content: JUDGE_PROMPT },
        { role: 'user', content: `Need: ${n.need}\nAcceptance rule: ${n.accepts}\n\nEntries:\n${attached.map(entryText).join('\n')}` },
      ])
      return { ...n, attached, matched, ...a }
    }),
  )
  mark('4 judge')

  // ---------- summary
  const storyIds = new Set(stories.map(s => s.id))
  const helpsBy = new Map<string, number>()
  let pairs = 0
  const verdictCounts: Record<string, number> = {}
  for (const [id, vs] of Object.entries(senses as Record<string, { headword: string; verdict: string }[]>)) {
    if (!storyIds.has(id)) continue
    for (const v of vs) {
      pairs++
      verdictCounts[v.verdict] = (verdictCounts[v.verdict] ?? 0) + 1
      if (v.verdict === 'helps') helpsBy.set(id, (helpsBy.get(id) ?? 0) + 1)
    }
  }
  const entryRows = entries as {
    headword: string
    error?: string
    entry?: z.infer<typeof entrySchema>
    check?: { verdict: string }[]
    numbers?: string[][]
    credits?: number
  }[]
  const summary = {
    stories: stories.length,
    needs: needs.length,
    capTop: capTop.map(([p, n]) => ({ p, n })),
    capReach50: reach(capTop.map(([p]) => new Set(stories.filter(s => s.text.includes(p)).map(s => s.id)))),
    autoTop: autoTop.map(t => ({ headword: t.headword, stories: t.ids.size, members: t.members })),
    autoReach: {
      top10: reach(autoTop.slice(0, 10).map(t => t.ids)),
      top25: reach(autoTop.slice(0, 25).map(t => t.ids)),
      top50: reach(autoTop.map(t => t.ids)),
    },
    mapAuto: mapAuto.map(m => ({ need: needs[m.index]?.need, term: m.term })),
    mapCap: mapCap.map(m => ({ need: needs[m.index]?.need, term: m.term })),
    entries: entryRows.map(e => ({
      headword: e.headword,
      error: e.error ?? null,
      verdicts: e.check?.map(c => c.verdict) ?? [],
      numbers: e.numbers?.flat() ?? [],
      dated: e.entry?.dated ?? null,
      aliases: e.entry?.aliases ?? [],
    })),
    lookupStories: matches.length,
    pairs,
    verdictCounts,
    storiesHelped: helpsBy.size,
    judged: (judged as { need: string; verdict: string; attached: string[]; matched: string[] }[]).map(j => ({
      need: j.need,
      verdict: j.verdict,
      attached: j.attached,
      matched: j.matched,
    })),
    costs,
    total: spent(),
  }
  writeFileSync(join(OUT, 'summary.json'), JSON.stringify(summary, null, 2))
  console.log(
    JSON.stringify(
      {
        autoReach: summary.autoReach,
        capReach50: summary.capReach50,
        lookupStories: matches.length,
        pairs,
        verdictCounts,
        storiesHelped: helpsBy.size,
        costs,
        total: summary.total,
      },
      null,
      2,
    ),
  )
  cap.close()
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
