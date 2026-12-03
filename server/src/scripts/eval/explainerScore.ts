/**
 * The background measurement's parts that read no files and the database not at all (`explainer.ts`):
 * a story's pool and article as a first pass reads them, the check (production's, with the call
 * injected), the glossary a story would get, the strong judge's prompt and answer, the items a check
 * keeps, the check-tier comparison, and the scoring of the gap keys' needs. Tested.
 */
import { z } from 'zod'
import type { Prompt } from '../../lib/promptCache.js'
import { escapeXml } from '../../lib/xml.js'
import type { PoolSourceBrief } from '../../prompts/research.js'
import type { BackgroundDraft } from '../../schemas/background.js'
import type { FactCheck } from '../../schemas/research.js'
import type { LegacyImport } from '../../services/legacyPool.js'
import type { PoolFact } from '../../services/researchChecks.js'
import { checkBackground } from '../../services/researchPassBackground.js'

/** The gap keys' slots a background item answers; a need of kind `term` counts too. */
export const BACKGROUND_SLOTS = new Set(['compared', 'key_term'])

export interface KeyNeed {
  id: string
  slot: string
  need: string
  kind: string
  importance: string
  inStory: string | null
  accepts: string
}
export interface Key {
  slug: string
  title: string
  needs: KeyNeed[]
}

/** The needs a background item could meet. */
export const backgroundNeeds = (key: Key): KeyNeed[] => key.needs.filter(n => BACKGROUND_SLOTS.has(n.slot) || n.kind === 'term')

export const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9.%' -]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/**
 * The glossary each story would get, from the glossary measurement's per-story terms and its merge:
 * the headwords its terms map to, of headwords named in at least 3 stories.
 */
export function glossaryHeadwords(perStory: Record<string, string[]>, groups: { headword: string; members: string[] }[]): Map<string, string[]> {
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
  const out = new Map<string, string[]>()
  for (const [h, ids] of storiesOf) if (ids.size >= 3) for (const id of ids) out.set(id, [...(out.get(id) ?? []), h])
  return out
}

// ---------- the strong judge
const READING = z.enum(['met', 'partial', 'unmet'])
export const judgeSchema = z.object({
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
export type Judged = z.infer<typeof judgeSchema>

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

export interface KeptItem {
  id: string
  subject: string
  kind: string
  sentences: { id: string; text: string; factIds: string[] }[]
}

export interface JudgeFact {
  statement: string
  outlet: string
}

const itemXml = (i: KeptItem, facts: Map<string, JudgeFact>) =>
  `<ITEM id="${i.id}" subject="${escapeXml(i.subject)}" kind="${i.kind}">\n${i.sentences
    .map(s => {
      const outlets = [...new Set(s.factIds.flatMap(id => facts.get(id)?.outlet ?? []))].join(', ')
      return `<SENTENCE id="${s.id}" sources="${escapeXml(outlets)}">${escapeXml(s.text)}\n${s.factIds
        .map(id => `<CITED_FACT id="${id}">${escapeXml(facts.get(id)?.statement ?? '(missing)')}</CITED_FACT>`)
        .join('\n')}</SENTENCE>`
    })
    .join('\n')}\n</ITEM>`

export const buildJudgePrompt = (article: string, items: KeptItem[], facts: Map<string, JudgeFact>, needs: KeyNeed[], glossary: string[]) => `${JUDGE_RULES}

<ARTICLE>
${escapeXml(article)}
</ARTICLE>

<BACKGROUND>
${items.length === 0 ? 'No background items.' : items.map(i => itemXml(i, facts)).join('\n')}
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

// ---------- drafts, checks and what they keep
export interface Drafted {
  slug: string
  outcome: string
  costUsd: number
  model: string
  draft: BackgroundDraft | null
}
export interface CheckedSentence {
  item: number
  index: number
  text: string
  factIds: string[]
  problems: string[]
}
export interface Checked {
  slug: string
  sentences: CheckedSentence[]
  costUsd: number
  outcome: string
}

export interface Prepared {
  key: Key
  storyId: string
  article: string
  briefs: PoolSourceBrief[]
  facts: Map<string, PoolFact>
  outlets: Map<string, string>
}

/**
 * A story as a first pass would read it (`readLegacyImport`): the pool's live facts by page, and the
 * researched text (its paragraphs, then its "Why This Matters" bullets), or with `fallback` the
 * single-source text of a story research fell back on. A reason when the story is not in this run.
 */
export function prepareStory(key: Key, storyId: string, read: LegacyImport, plain: string, fallback: boolean): Prepared | { why: string } {
  const research = read.version?.research
  if (fallback === !!research) return { why: research ? 'researched (not in this run)' : 'no researched text' }
  const live = read.pool.facts.filter(f => f.drop === null)
  if (live.length === 0) return { why: 'no pool facts' }
  const briefs: PoolSourceBrief[] = read.pool.sources
    .map(s => ({
      id: s.ref,
      outlet: s.outlet,
      kind: s.kind,
      country: s.country,
      date: s.date,
      relation: s.relation,
      facts: live
        .filter(f => f.sourceRef === s.ref)
        .map(f => ({ id: f.ref, statement: f.statement, supportingSentence: f.supportingSentence, measures: f.measures })),
      voices: [],
    }))
    .filter(b => b.facts.length > 0)
  const article = research
    ? [research.paragraphs.map(par => par.sentences.map(s => s.text).join(' ')).join('\n\n'), ...research.whyThisMatters.map(w => `- ${w.text}`)]
        .filter(Boolean)
        .join('\n\n')
    : plain
  return {
    key,
    storyId,
    article,
    briefs,
    facts: new Map<string, PoolFact>(briefs.flatMap(b => b.facts.map(f => [f.id, f] as const))),
    outlets: new Map(briefs.flatMap(b => b.facts.map(f => [f.id, b.outlet] as const))),
  }
}

/**
 * Production's check (`checkBackground`) on one story's draft, with the fact check's call on the
 * tier measured. A check that gave nothing drops every sentence.
 */
export async function checkStory<R extends { parsed: FactCheck | null; outcome: string; costUsd: number }>(
  p: Pick<Prepared, 'key' | 'briefs' | 'facts'>,
  draft: BackgroundDraft | null,
  check: (prompt: Prompt) => Promise<R>,
): Promise<Checked> {
  const slug = p.key.slug
  if (!draft || draft.items.length === 0) return { slug, sentences: [], costUsd: 0, outcome: 'none' }
  let res: R | null = null
  const out = await checkBackground(
    draft.items,
    p.facts,
    p.briefs.map(b => ({ id: b.id, title: '', facts: b.facts, voices: [] })),
    async prompt => (res = await check(prompt)),
  )
  const ran = res as R | null
  const drafted =
    'drafted' in out ? out.drafted : draft.items.flatMap((it, item) => it.sentences.map(s => ({ item, ...s, problems: ['the fact check failed'] })))
  const seen = new Map<number, number>()
  return {
    slug,
    outcome: ran?.outcome ?? 'none',
    costUsd: ran?.costUsd ?? 0,
    sentences: drafted.map(s => {
      const index = seen.get(s.item) ?? 0
      seen.set(s.item, index + 1)
      return { item: s.item, index, text: s.text, factIds: s.factIds, problems: s.problems }
    }),
  }
}

/** The items a story keeps after its check: each item with the sentences that passed, ids `B1`, `B1.2`. */
export function keptItems(draft: BackgroundDraft | null | undefined, checked: CheckedSentence[]): KeptItem[] {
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
}

/** Each story's kept items, in the order of `slugs`. */
export const keptOf = (slugs: string[], drafts: Drafted[], checks: Checked[]): KeptItem[][] =>
  slugs.map(slug => keptItems(drafts.find(d => d.slug === slug)?.draft, checks.find(c => c.slug === slug)?.sentences ?? []))

/**
 * Another tier's check against the small tier's on the same drafts, with the strong judge's verdict
 * on each sentence the small tier kept (the judge saw only those).
 */
export function compareTiers(
  tier: string,
  slugs: string[],
  drafts: Drafted[],
  small: Checked[],
  other: Checked[],
  verdicts: { slug: string; answer: Judged | null }[],
  checkCostUsd: number,
) {
  const smallKept = keptOf(slugs, drafts, small)
  const rows = slugs.flatMap((slug, i) =>
    (other.find(c => c.slug === slug)?.sentences ?? []).map(s => {
      const before = small.find(c => c.slug === slug)?.sentences.find(x => x.item === s.item && x.index === s.index)
      const id = `B${s.item + 1}.${s.index + 1}`
      const judgedHere = smallKept[i]!.some(it => it.sentences.some(x => x.id === id))
      return {
        slug,
        id,
        text: s.text,
        small: before && before.problems.length === 0 ? 'kept' : 'dropped',
        tier: s.problems.length === 0 ? 'kept' : 'dropped',
        problems: s.problems,
        judge: judgedHere ? (verdicts.find(v => v.slug === slug)?.answer?.sentences.find(x => x.id === id)?.verdict ?? null) : null,
      }
    }),
  )
  const count = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).length
  const dropped = (r: (typeof rows)[number]) => r.tier === 'dropped'
  return {
    tier,
    sentences: rows.length,
    keptSmall: count(r => r.small === 'kept'),
    keptTier: count(r => !dropped(r)),
    judgedUnsupportedDropped: count(r => r.judge === 'unsupported' && dropped(r)),
    judgedUnsupported: count(r => r.judge === 'unsupported'),
    judgedPartlyDropped: count(r => r.judge === 'partly' && dropped(r)),
    judgedPartly: count(r => r.judge === 'partly'),
    judgedSupportedDropped: count(r => r.judge === 'supported' && dropped(r)),
    judgedSupported: count(r => r.judge === 'supported'),
    smallDroppedTierKept: count(r => r.small === 'dropped' && !dropped(r)),
    checkCostUsd,
    changed: rows.filter(r => r.small !== r.tier),
  }
}

// ---------- scoring
export interface NeedRow {
  slug: string
  id: string
  slot: string
  kind: string
  importance: string
  open: boolean
  background: boolean
  term: boolean
  need: string
  mainPoint: string | null
  article: string | null
  withBackground: string | null
  poolHasIt: string | null
  why: string | null
}

/** One row per background or term need of a story, with the judge's readings (null when it gave none). */
export const needRows = (key: Key, answer: Judged | null): NeedRow[] =>
  backgroundNeeds(key).map(n => {
    const a = answer?.needs.find(x => x.id === n.id)
    return {
      slug: key.slug,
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

/** A need is met when the article or the article with the background meets it; partial when neither meets it and one partly does. */
export function tally(set: NeedRow[]) {
  const count = (f: (r: NeedRow) => boolean) => set.filter(f).length
  const met = (r: NeedRow) => r.withBackground === 'met' || r.article === 'met'
  return {
    n: set.length,
    judged: count(r => r.withBackground !== null),
    articleMet: count(r => r.article === 'met'),
    articlePartial: count(r => r.article === 'partial'),
    met: count(met),
    partial: count(r => !met(r) && (r.withBackground === 'partial' || r.article === 'partial')),
    poolYes: count(r => r.poolHasIt === 'yes'),
    poolPartly: count(r => r.poolHasIt === 'partly'),
    poolNo: count(r => r.poolHasIt === 'no'),
    metWherePoolYes: count(r => r.poolHasIt === 'yes' && met(r)),
    newlyMet: count(r => r.withBackground === 'met' && r.article !== 'met'),
  }
}

export const needSets = (rows: NeedRow[]) => ({
  backgroundOpenMust: tally(rows.filter(r => r.background && r.open && r.importance === 'must')),
  termNeeds: tally(rows.filter(r => r.term)),
  allBackgroundAndTerm: tally(rows),
})

/** The run's summary: what was drafted, kept and dropped (and why), the judge's verdicts, the needs met, and the costs. */
export function summarize(input: {
  stories: number
  skipped: { slug: string; why: string }[]
  drafts: Drafted[]
  checks: Checked[]
  kept: KeptItem[][]
  answers: (Judged | null)[]
  rows: NeedRow[]
  costs: Record<string, number>
}) {
  const { drafts, checks, kept, answers } = input
  const allSentences = checks.flatMap(c => c.sentences)
  const judgedSentences = answers.flatMap(a => a?.sentences ?? [])
  const judgedItems = answers.flatMap(a => a?.items ?? [])
  const keptFlat = kept.flat()
  const perStory = (n: number) => n / Math.max(1, input.stories)
  return {
    stories: input.stories,
    skipped: input.skipped,
    storiesWithItems: kept.filter(k => k.length > 0).length,
    itemsDrafted: drafts.flatMap(d => d.draft?.items ?? []).length,
    itemsKept: keptFlat.length,
    itemsByKind: Object.fromEntries(['term', 'baseline', 'precedent'].map(k => [k, keptFlat.filter(i => i.kind === k).length])),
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
    needs: needSets(input.rows),
    costs: input.costs,
    perStory: {
      write: perStory(drafts.reduce((s, d) => s + d.costUsd, 0)),
      check: perStory(checks.reduce((s, c) => s + c.costUsd, 0)),
    },
  }
}
