/**
 * The glossary's tables (`.context/glossary.md`, "Records"): every read the job makes and every write
 * of the job and of an editor. The job's rules are `glossaryKeys.ts` and `glossaryEntry.ts`; the
 * public reads are `glossaryPublic.ts`.
 */
import type { Prisma } from '@prisma/client'
import prisma from '../lib/prisma.js'
import type { EntryOutcome } from './glossaryEntry.js'
import { termKey, uniqueSlug, type MergePlan } from './glossaryKeys.js'
import { slugify } from '../utils/slugify.js'

/** A story's text as the naming and "helps" calls read it: title, label, summary and relevance summary. */
export const storyText = (s: { title: string | null; titleLabel: string | null; summary: string | null; relevanceSummary: string | null }) =>
  [s.title, s.titleLabel, s.summary, s.relevanceSummary].filter((part): part is string => !!part && part.trim() !== '').join('\n')

const TEXT_FIELDS = { title: true, titleLabel: true, summary: true, relevanceSummary: true } as const

/** Published stories never named, oldest first. */
export async function storiesToName(limit: number): Promise<{ id: string; text: string }[]> {
  const rows = await prisma.story.findMany({
    where: { status: 'published', glossaryTerms: null },
    orderBy: [{ datePublished: 'asc' }, { id: 'asc' }],
    take: limit,
    select: { id: true, ...TEXT_FIELDS },
  })
  return rows.map(r => ({ id: r.id, text: storyText(r) }))
}

/** The named terms of a batch of stories; a story named before (a rerun) is left as it was. */
export async function saveNamings(rows: { storyId: string; terms: string[] }[], model: string, at: Date): Promise<void> {
  await prisma.glossaryStoryTerms.createMany({
    data: rows.map(r => ({ storyId: r.storyId, terms: r.terms, keys: r.terms.map(termKey), model, namedAt: at })),
    skipDuplicates: true,
  })
}

const stringArray = (value: Prisma.JsonValue): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [])

export interface NamedKey {
  /** The term as first named. */
  label: string
  /** Published stories that named it, with their publication dates. */
  stories: Map<string, Date>
}

/** Every key the published stories named, with those stories. */
export async function namedKeys(): Promise<Map<string, NamedKey>> {
  const rows = await prisma.glossaryStoryTerms.findMany({
    where: { story: { status: 'published', datePublished: { not: null } } },
    select: { storyId: true, terms: true, keys: true, story: { select: { datePublished: true } } },
  })
  const keys = new Map<string, NamedKey>()
  for (const r of rows) {
    const terms = stringArray(r.terms)
    stringArray(r.keys).forEach((key, i) => {
      if (key === '') return
      const named = keys.get(key) ?? { label: terms[i] ?? key, stories: new Map() }
      named.stories.set(r.storyId, r.story.datePublished!)
      keys.set(key, named)
    })
  }
  return keys
}

export interface TermRow {
  id: string
  headword: string
  household: boolean
  keys: string[]
  hasEntry: boolean
}

export async function termRows(): Promise<TermRow[]> {
  const rows = await prisma.glossaryTerm.findMany({
    select: { id: true, headword: true, household: true, keys: { select: { key: true } }, entry: { select: { id: true } } },
  })
  return rows.map(r => ({ id: r.id, headword: r.headword, household: r.household, keys: r.keys.map(k => k.key), hasEntry: r.entry !== null }))
}

/** The merge call's answer, written: new terms with their keys, keys attached to existing terms; a key some term already holds stays where it is. */
export async function applyMergePlan(plan: MergePlan): Promise<void> {
  await prisma.$transaction(async tx => {
    for (const t of plan.create) {
      const term = await tx.glossaryTerm.create({ data: { headword: t.headword, household: t.household } })
      const headKey = termKey(t.headword)
      await tx.glossaryKey.createMany({
        data: t.keys.map(key => ({ key, termId: term.id, source: key === headKey ? 'headword' : 'merge' })),
        skipDuplicates: true,
      })
    }
    if (plan.attach.length > 0)
      await tx.glossaryKey.createMany({ data: plan.attach.map(a => ({ key: a.key, termId: a.termId, source: 'merge' })), skipDuplicates: true })
  })
}

/**
 * A written entry: `active` with its slug (its headword's, numbered when taken), or `too_few`; its
 * headword and aliases become keys of its term where no other term holds them.
 */
export async function saveEntry(termId: string, out: Extract<EntryOutcome, { kind: 'written' }>, promptVersion: string, at: Date): Promise<string> {
  return prisma.$transaction(async tx => {
    let slug: string | null = null
    if (out.status === 'active') {
      const base = slugify(out.headword)
      const taken = await tx.glossaryEntry.findMany({ where: { slug: { startsWith: base } }, select: { slug: true } })
      slug = uniqueSlug(out.headword, new Set(taken.flatMap(t => (t.slug ? [t.slug] : []))))
    }
    const entry = await tx.glossaryEntry.create({
      data: {
        termId,
        slug,
        headword: out.headword,
        aliases: out.aliases,
        sentences: out.sentences,
        sources: out.sources as unknown as Prisma.InputJsonArray,
        record: out.record as unknown as Prisma.InputJsonObject,
        status: out.status,
        writerModel: out.writerModel,
        checkModel: out.checkModel,
        promptVersion,
        costUsd: out.costUsd,
        checkedAt: at,
      },
      select: { id: true },
    })
    const names = [out.headword, ...out.aliases].map(termKey).filter(k => k !== '')
    await tx.glossaryKey.createMany({ data: [...new Set(names)].map(key => ({ key, termId, source: 'alias' })), skipDuplicates: true })
    return entry.id
  })
}

export interface PlacedEntry {
  id: string
  termId: string
  headword: string
  aliases: string[]
  first: string
  createdAt: Date
}

/** The entries shown, which placement looks for in stories. */
export async function activeEntries(): Promise<PlacedEntry[]> {
  const rows = await prisma.glossaryEntry.findMany({
    where: { status: 'active' },
    select: { id: true, termId: true, headword: true, aliases: true, sentences: true, createdAt: true },
  })
  return rows.map(r => {
    const sentences = Array.isArray(r.sentences) ? (r.sentences as { text?: unknown }[]) : []
    return {
      id: r.id,
      termId: r.termId,
      headword: r.headword,
      aliases: stringArray(r.aliases),
      first: typeof sentences[0]?.text === 'string' ? sentences[0].text : '',
      createdAt: r.createdAt,
    }
  })
}

export interface StoryToPlace {
  id: string
  datePublished: Date
  text: string
  keys: string[]
  placedAt: Date | null
  /** Entries already judged for it. */
  judged: Set<string>
}

/** Named published stories not looked at since the newest active entry was written. */
export async function storiesToPlace(newestEntry: Date): Promise<StoryToPlace[]> {
  const rows = await prisma.glossaryStoryTerms.findMany({
    where: {
      OR: [{ placedAt: null }, { placedAt: { lt: newestEntry } }],
      story: { status: 'published', datePublished: { not: null } },
    },
    select: {
      storyId: true,
      keys: true,
      placedAt: true,
      story: { select: { datePublished: true, ...TEXT_FIELDS, glossaryMatches: { select: { entryId: true } } } },
    },
  })
  return rows.map(r => ({
    id: r.storyId,
    datePublished: r.story.datePublished!,
    text: storyText(r.story),
    keys: stringArray(r.keys),
    placedAt: r.placedAt,
    judged: new Set(r.story.glossaryMatches.map(m => m.entryId)),
  }))
}

/** Stories looked at with nothing new to judge. */
export async function markPlaced(storyIds: string[], at: Date): Promise<void> {
  if (storyIds.length > 0) await prisma.glossaryStoryTerms.updateMany({ where: { storyId: { in: storyIds } }, data: { placedAt: at } })
}

/** One story's judged pairs, and the story marked looked at; a pair judged before stays as it was. */
export async function saveMatches(
  storyId: string,
  matches: { entryId: string; verdict: 'helps' | 'passing' | 'wrong_sense'; via: 'text' | 'named' }[],
  model: string,
  at: Date,
): Promise<void> {
  await prisma.$transaction([
    prisma.glossaryMatch.createMany({ data: matches.map(m => ({ ...m, storyId, model, judgedAt: at })), skipDuplicates: true }),
    prisma.glossaryStoryTerms.update({ where: { storyId }, data: { placedAt: at } }),
  ])
}

/** Each active entry's judged pairs of published stories no editor removed, and how many say "helps". */
export async function matchCounts(): Promise<Map<string, { helps: number; judged: number }>> {
  const groups = await prisma.glossaryMatch.groupBy({
    by: ['entryId', 'verdict'],
    where: { removedAt: null, story: { status: 'published' }, entry: { status: 'active' } },
    _count: { _all: true },
  })
  const counts = new Map<string, { helps: number; judged: number }>()
  for (const g of groups) {
    const c = counts.get(g.entryId) ?? { helps: 0, judged: 0 }
    c.judged += g._count._all
    if (g.verdict === 'helps') c.helps += g._count._all
    counts.set(g.entryId, c)
  }
  return counts
}

/** Entries that rarely help, no longer shown. */
export async function retireEntries(ids: string[], at: Date): Promise<number> {
  if (ids.length === 0) return 0
  const { count } = await prisma.glossaryEntry.updateMany({ where: { id: { in: ids }, status: 'active' }, data: { status: 'retired', retiredAt: at } })
  return count
}

// ---------------------------------------------------------------------------
// An editor's removals: final for the automation
// ---------------------------------------------------------------------------

/** Removes an entry: never shown, never written again (its term keeps it). False when there is none to remove. */
export async function removeEntry(id: string, by: string, at: Date = new Date()): Promise<boolean> {
  const { count } = await prisma.glossaryEntry.updateMany({
    where: { id, status: { not: 'removed' } },
    data: { status: 'removed', removedAt: at, removedBy: by },
  })
  return count > 0
}

/** Removes one match: never shown beside that story, never judged again. False when there is none to remove. */
export async function removeMatch(id: string, by: string, at: Date = new Date()): Promise<boolean> {
  const { count } = await prisma.glossaryMatch.updateMany({ where: { id, removedAt: null }, data: { removedAt: at, removedBy: by } })
  return count > 0
}
