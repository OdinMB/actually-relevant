/**
 * Writing one glossary entry (`.context/glossary.md`, "Entries"): one web search for the term, research's
 * extraction on each source read (at most `sourcesPerEntry`), the entry written from those facts alone
 * (`buildEntryPrompt`), then each sentence checked as research checks a cited paragraph: code drops a
 * sentence citing nothing or a fact that does not exist and one that repeats a source's words
 * (`checkCopying`), and research's fact check, with its copying rules, judges the rest; a sentence with
 * any problem, or none judged, is dropped. The entry is `active` with at least `minSentences` left,
 * else `too_few` (stored, never shown, never written again). A call that gave nothing, or a search
 * that threw, is `failed`: nothing is stored and the term is tried again at the next run. Pure over
 * the injected calls.
 */
import { config } from '../config.js'
import type { Prompt } from '../lib/promptCache.js'
import { buildEntryPrompt } from '../prompts/glossary.js'
import { buildExtractionPromptParts, buildFactCheckPromptParts, type PoolSourceBrief } from '../prompts/research.js'
import type { EntryDraft } from '../schemas/glossary.js'
import type { Extraction, FactCheck } from '../schemas/research.js'
import { evidenceFor, judgedProblems, numberHints, unjudgedLabels, type CheckedDraftItem, type PoolFact } from './researchChecks.js'
import { checkCopying, sourceLines, type WordingSource } from './researchCopying.js'
import { BLOCKED_DOMAINS, SOCIAL_DOMAINS, domainOf } from './researchFilter.js'
import type { StructuredCallResult } from './structuredCall.js'
import { keptSentences } from './glossaryKeys.js'

export interface EntrySource {
  url: string
  title: string
  date: string | null
  text: string
}

export interface EntryDeps {
  search: (query: string) => Promise<{ results: EntrySource[] }>
  extract: (headword: string, source: EntrySource & { outlet: string }, prompt: Prompt) => Promise<StructuredCallResult<Extraction>>
  write: (prompt: string) => Promise<StructuredCallResult<EntryDraft>>
  check: (prompt: Prompt) => Promise<StructuredCallResult<FactCheck>>
}

/** A source a kept sentence cites, as readers see it. */
export interface StoredSource {
  id: string
  url: string
  title: string
  outlet: string
  date: string | null
}

/** What the writing did, for the admin: the query, each source read and why one went unused, each drafted sentence and its problems. */
export interface EntryRecord {
  query: string
  sources: { url: string; used: boolean; why: string | null }[]
  sentences: { text: string; factIds: string[]; kept: boolean; problems: string[] }[]
  why: string | null
}

export type EntryOutcome =
  | {
      kind: 'written'
      status: 'active' | 'too_few'
      headword: string
      aliases: string[]
      sentences: { text: string; sourceIds: string[] }[]
      sources: StoredSource[]
      record: EntryRecord
      costUsd: number
      writerModel: string
      checkModel: string
    }
  | { kind: 'failed'; reason: string; costUsd: number }

export const searchQueryOf = (headword: string) => `what is ${headword}`

const blocked = (url: string) => {
  const domain = domainOf(url)
  return [...BLOCKED_DOMAINS, ...SOCIAL_DOMAINS].some(b => domain === b || domain.endsWith(`.${b}`))
}

const sourceOf = (factId: string) => factId.replace(/F\d+$/, '')

/** What the extraction is asked to read the source for: the term, as a glossary would define it. */
const briefOf = (headword: string) => ({
  title: headword,
  summary: `A glossary entry for general readers on ${headword}: what it is, how it works and why it matters.`,
})

export async function writeEntry(headword: string, deps: EntryDeps): Promise<EntryOutcome> {
  const query = searchQueryOf(headword)
  let costUsd = 0
  const record: EntryRecord = { query, sources: [], sentences: [], why: null }
  const fail = (reason: string): EntryOutcome => ({ kind: 'failed', reason, costUsd })

  let found: EntrySource[]
  try {
    found = (await deps.search(query)).results
  } catch (err) {
    return fail(`search: ${err instanceof Error ? err.message : String(err)}`)
  }
  const read = found.filter(r => !blocked(r.url) && r.text.trim() !== '').slice(0, config.glossary.sourcesPerEntry)

  // Research's extraction on each source, the term as its "story"
  const extracted = await Promise.all(
    read.map(async s => {
      const withOutlet = { ...s, outlet: domainOf(s.url) }
      const prompt = buildExtractionPromptParts({ story: briefOf(headword), source: withOutlet, maxFacts: config.glossary.factsPerSource })
      return { source: s, res: await deps.extract(headword, withOutlet, prompt) }
    }),
  )
  costUsd += extracted.reduce((sum, e) => sum + e.res.costUsd, 0)
  if (extracted.some(e => e.res.parsed === null && e.res.outcome === 'error')) return fail('extraction: a call gave nothing')

  const briefs: PoolSourceBrief[] = []
  const stored = new Map<string, StoredSource>()
  for (const { source, res } of extracted) {
    const x = res.parsed
    const why = !x ? `extraction: ${res.outcome}` : !x.usable ? 'unusable' : x.relation === 'off-topic' ? 'off-topic' : x.facts.length === 0 ? 'no facts' : null
    record.sources.push({ url: source.url, used: why === null, why })
    if (why !== null || !x) continue
    const id = `S${briefs.length + 1}`
    briefs.push({
      id,
      outlet: x.outlet || domainOf(source.url),
      kind: x.kind,
      country: x.country,
      date: source.date,
      relation: x.relation,
      facts: x.facts.map((f, i) => ({ id: `${id}F${i + 1}`, ...f })),
      voices: [],
    })
    stored.set(id, { id, url: source.url, title: source.title, outlet: x.outlet || domainOf(source.url), date: source.date })
  }
  const done = (status: 'too_few', why: string): EntryOutcome => ({
    kind: 'written',
    status,
    headword,
    aliases: [],
    sentences: [],
    sources: [],
    record: { ...record, why },
    costUsd,
    writerModel: '',
    checkModel: '',
  })
  if (briefs.length === 0) return done('too_few', read.length === 0 ? 'the search found no source to read' : 'no source gave a usable fact')

  const written = await deps.write(buildEntryPrompt({ headword, sources: briefs }))
  costUsd += written.costUsd
  if (!written.parsed) return fail(`entry: ${written.outcome}`)
  const draft = written.parsed

  const facts = new Map<string, PoolFact>(briefs.flatMap(b => b.facts.map(f => [f.id, f] as const)))
  const items: CheckedDraftItem[] = draft.sentences.map((s, i) => {
    const evidence = evidenceFor(s.factIds, facts)
    return {
      item: { part: 'story', label: `Sentence ${i + 1}`, text: s.text, cited: true, factIds: s.factIds },
      evidence,
      numberHints: numberHints(s.text, evidence),
    }
  })
  const wording: WordingSource[] = briefs.map(b => ({ id: b.id, title: stored.get(b.id)!.title, facts: b.facts, voices: [] }))
  const lines = sourceLines(wording)
  const copying = checkCopying(
    items.map(i => i.item),
    wording,
    config.research.copiedRunWords,
  ).problems
  const checked = await deps.check(
    buildFactCheckPromptParts(
      items.map(i => ({ label: i.item.label, text: i.item.text, facts: i.evidence, numbersNotFound: i.numberHints })),
      lines,
      [...facts.values()],
    ),
  )
  costUsd += checked.costUsd
  if (!checked.parsed) return fail(`fact check: ${checked.outcome}`)
  const unjudged = new Set(unjudgedLabels(checked.parsed, items))
  const problemsOf = (label: string, factIds: string[]) => [
    ...(factIds.length === 0 ? ['cites no fact'] : []),
    ...factIds.filter(id => !facts.has(id)).map(id => `cites ${id}, which does not exist`),
    ...copying.filter(p => p.label === label).map(p => p.problem),
    ...judgedProblems(checked.parsed!, items, lines)
      .filter(p => p.label === label)
      .map(p => p.problem),
    ...(unjudged.has(label) ? ['the fact check gave no verdict'] : []),
  ]
  const problems = draft.sentences.flatMap((s, index) => problemsOf(`Sentence ${index + 1}`, s.factIds).map(problem => ({ index, problem })))
  const kept = keptSentences(draft.sentences, problems, new Set(facts.keys()))
  record.sentences = draft.sentences.map((s, i) => ({
    text: s.text,
    factIds: s.factIds,
    kept: kept.includes(s),
    problems: problems.filter(p => p.index === i).map(p => p.problem),
  }))
  const sentences = kept.map(s => ({ text: s.text, sourceIds: [...new Set(s.factIds.map(sourceOf))] }))
  const cited = new Set(sentences.flatMap(s => s.sourceIds))
  const active = sentences.length >= config.glossary.minSentences
  return {
    kind: 'written',
    status: active ? 'active' : 'too_few',
    headword: draft.headword.trim() || headword,
    aliases: [...new Set(draft.aliases.map(a => a.trim()).filter(a => a !== '' && a !== draft.headword.trim()))],
    sentences: active ? sentences : [],
    sources: active ? [...stored.values()].filter(s => cited.has(s.id)) : [],
    record: { ...record, why: active ? null : `${sentences.length} of ${draft.sentences.length} sentences passed the checks` },
    costUsd,
    writerModel: written.model,
    checkModel: checked.model,
  }
}
