/**
 * The glossary's rules that need no model and no database (`.context/glossary.md`): a term's key,
 * the text lookup of an entry's names, the threshold an entry waits for, how the merge call's
 * answer groups keys, which sentences of a checked entry stay, when an entry retires, which
 * ongoing story's timeline an entry links, and its slug. Pure.
 */
import { slugify } from '../utils/slugify.js'

const DAY_MS = 86_400_000

const withoutMarks = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '')

/** One plural last word to its singular: 5 letters or more, ending in -s but not -ss, -us or -is. */
const singular = (word: string) => (word.length >= 5 && /s$/.test(word) && !/(ss|us|is)$/.test(word) ? word.slice(0, -1) : word)

/**
 * A term as the glossary counts and finds it: lower case, no diacritics, straight apostrophes,
 * letters, digits, `.`, `%`, `'` and `-` only, single spaces, no leading "the", the last word singular.
 * "El Niño" and "el nino" are one key, as are "autonomous weapons" and "Autonomous weapon".
 */
export function termKey(term: string): string {
  const words = withoutMarks(term)
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9.%' -]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^the /, '')
    .split(' ')
  const last = words.pop() ?? ''
  return [...words, singular(last)].join(' ').trim()
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * One matcher per name of more than one letter: the name as a whole word with an optional plural
 * ending, diacritics ignored on both sides; a short all-caps abbreviation (2 to 6 letters or digits:
 * AMR, RSF, COP31) case-sensitively, every other name in any case. The measured lookup's rule.
 */
export function aliasMatchers(names: readonly string[]): RegExp[] {
  return names
    .map(n => withoutMarks(n.trim()).replace(/[’‘]/g, "'"))
    .filter(n => n.length > 1)
    .map(n => new RegExp(`(^|[^A-Za-z0-9])${escapeRegExp(n)}(?:s|es)?($|[^A-Za-z0-9])`, /^[A-Z0-9-]{2,6}$/.test(n) ? '' : 'i'))
}

/** Whether any of the matchers finds its name in the text. */
export function matchesText(matchers: readonly RegExp[], text: string): boolean {
  const plain = withoutMarks(text).replace(/[’‘]/g, "'")
  return matchers.some(m => m.test(plain))
}

/**
 * Whether a research pass's Background item about `subject` explains what the entry with these
 * names (its headword and aliases) explains: the same key, or one of its names in the subject, as
 * the lookup finds it. Such an item is not served beside the entry (`.context/research-passes.md`, "Background").
 */
export function coveredByEntry(subject: string, names: readonly string[]): boolean {
  const key = termKey(subject)
  return names.some(n => termKey(n) === key) || matchesText(aliasMatchers(names), subject)
}

/** Whether `min` of the dates fall within `windowDays` of each other. */
export function reachesThreshold(dates: readonly Date[], min: number, windowDays: number): boolean {
  const sorted = dates.map(d => d.getTime()).sort((a, b) => a - b)
  for (let i = 0; i + min - 1 < sorted.length; i++) if (sorted[i + min - 1]! - sorted[i]! <= windowDays * DAY_MS) return true
  return false
}

export interface MergeAssignment {
  /** A term as given to the call. */
  term: string
  /** An existing headword when one entry would cover it, else the headword of its new group. */
  headword: string
  household: boolean
}

export interface MergePlan {
  /** Keys that join an existing term. */
  attach: { key: string; termId: string }[]
  /** New terms, each with its keys (the headword's own key among them). */
  create: { headword: string; household: boolean; keys: string[] }[]
}

/**
 * The merge call's answer as row changes: each new key joins the existing term whose headword the
 * call named (compared by key), or the new term of its headword, created once for every key that
 * shares it (household when most of its keys were called household). A key the call left out is a
 * term of its own; an answer for a term that was not given is ignored.
 */
export function planMerge(newKeys: readonly string[], answer: readonly MergeAssignment[], existing: readonly { id: string; headword: string }[]): MergePlan {
  const existingByKey = new Map(existing.map(t => [termKey(t.headword), t.id]))
  const wanted = new Set(newKeys)
  const byKey = new Map<string, MergeAssignment>()
  for (const a of answer) {
    const key = termKey(a.term)
    if (wanted.has(key) && !byKey.has(key)) byKey.set(key, a)
  }
  const attach: MergePlan['attach'] = []
  const groups = new Map<string, { headword: string; votes: boolean[]; keys: string[] }>()
  for (const key of newKeys) {
    const a = byKey.get(key) ?? { term: key, headword: key, household: false }
    const headKey = termKey(a.headword)
    const termId = existingByKey.get(headKey)
    if (termId) {
      attach.push({ key, termId })
      continue
    }
    const group = groups.get(headKey) ?? { headword: a.headword.trim(), votes: [], keys: [] }
    group.votes.push(a.household)
    group.keys.push(key)
    groups.set(headKey, group)
  }
  const create = [...groups.entries()].map(([headKey, g]) => ({
    headword: g.headword,
    household: g.votes.filter(Boolean).length * 2 > g.votes.length,
    keys: g.keys.includes(headKey) ? g.keys : [...g.keys, headKey],
  }))
  return { attach, create }
}

export interface TermCount {
  id: string
  household: boolean
  hasEntry: boolean
  /** The publication dates of the stories that named any of its keys. */
  dates: Date[]
}

/** The terms an entry is written for: not household, no entry yet, past the threshold; most stories first. */
export function dueTerms<T extends TermCount>(terms: readonly T[], rule: { min: number; windowDays: number }): T[] {
  return terms.filter(t => !t.household && !t.hasEntry && reachesThreshold(t.dates, rule.min, rule.windowDays)).sort((a, b) => b.dates.length - a.dates.length)
}

export interface DraftSentence {
  text: string
  factIds: string[]
}

/**
 * The sentences that stay: none the checks found a problem in (by index), none that cites nothing,
 * and, given the facts that exist, none that cites one that does not.
 */
export function keptSentences<S extends DraftSentence>(sentences: readonly S[], problems: readonly { index: number }[], known?: ReadonlySet<string>): S[] {
  const failed = new Set(problems.map(p => p.index))
  return sentences.filter((s, i) => !failed.has(i) && s.factIds.length > 0 && (!known || s.factIds.every(id => known.has(id))))
}

/** An entry retires once judged in at least `minJudged` stories with "helps" in under `helpsShare` of them. */
export function retires(counts: { helps: number; judged: number }, rule: { minJudged: number; helpsShare: number }): boolean {
  return counts.judged >= rule.minJudged && counts.helps / counts.judged < rule.helpsShare
}

/**
 * The ongoing story whose timeline an entry links: the public one holding the most of the stories
 * the entry helps, at least `min`; the most recently active on a tie. Null when none holds enough.
 */
export function timelineFor(
  rows: readonly { slug: string; title: string; stories: number; lastEntryAt: Date | null }[],
  min: number,
): { slug: string; title: string } | null {
  const best = [...rows]
    .filter(r => r.stories >= min)
    .sort((a, b) => b.stories - a.stories || (b.lastEntryAt?.getTime() ?? 0) - (a.lastEntryAt?.getTime() ?? 0))[0]
  return best ? { slug: best.slug, title: best.title } : null
}

export interface LookupEntry {
  id: string
  termId: string
  createdAt: Date
  matchers: RegExp[]
}

/**
 * The entries one story is judged for: each written since the story was last looked at (any, if
 * never) and not judged for it yet, that the text lookup finds in it (`text`) or whose term holds one
 * of the story's named keys (`named`; the measured case of a story saying "the UN climate summit in
 * Antalya" and never "COP31").
 */
export function placementCandidates(
  story: { text: string; keys: readonly string[]; placedAt: Date | null; judged: ReadonlySet<string> },
  entries: readonly LookupEntry[],
  termOfKey: ReadonlyMap<string, string>,
): { entryId: string; via: 'text' | 'named' }[] {
  const namedTerms = new Set(story.keys.flatMap(k => termOfKey.get(k) ?? []))
  return entries.flatMap((e): { entryId: string; via: 'text' | 'named' }[] => {
    if (story.judged.has(e.id) || (story.placedAt !== null && e.createdAt <= story.placedAt)) return []
    if (matchesText(e.matchers, story.text)) return [{ entryId: e.id, via: 'text' }]
    return namedTerms.has(e.termId) ? [{ entryId: e.id, via: 'named' }] : []
  })
}

/** The headword's slug, numbered (`-2`, `-3`, …) when taken. */
export function uniqueSlug(headword: string, taken: ReadonlySet<string>): string {
  const base = slugify(headword)
  if (!taken.has(base)) return base
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`
}
