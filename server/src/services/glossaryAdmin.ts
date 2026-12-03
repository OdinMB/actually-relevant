/**
 * What editors get of the glossary (`.context/glossary.md`, "Admin"): every written entry with what its
 * checks found and how often it helps where it matches, one entry's judged stories, and the two
 * removals. Nothing here waits on an editor: the job shows and retires entries by itself, and a
 * removal is after the fact. A removal empties the public caches that may hold the entry.
 */
import prisma from '../lib/prisma.js'
import { NotFoundError } from '../utils/errors.js'
import type { EntryRecord, StoredSource } from './glossaryEntry.js'
import { matchCounts, removeEntry, removeMatch } from './glossaryRecords.js'
import { forgetGlossaryEntries, glossaryOn } from './glossarySwitch.js'

export interface AdminGlossaryEntryView {
  id: string
  slug: string | null
  headword: string
  aliases: string[]
  status: 'active' | 'too_few' | 'retired' | 'removed'
  sentences: { text: string; sourceIds: string[] }[]
  sources: StoredSource[]
  drafted: { text: string; kept: boolean; problems: string[] }[]
  why: string | null
  checkedAt: Date
  costUsd: number
  writerModel: string
  helps: number
  judged: number
  removedAt: Date | null
}

const arrayOf = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : [])

function recordOf(value: unknown): Pick<EntryRecord, 'sentences' | 'why'> {
  const r = (value ?? {}) as Partial<EntryRecord>
  return { sentences: arrayOf(r.sentences), why: typeof r.why === 'string' ? r.why : null }
}

/** Every written entry, newest first, with the counts of the stories it was judged beside. */
export async function adminGlossary(): Promise<{ on: boolean; entries: AdminGlossaryEntryView[]; terms: number; storiesNamed: number }> {
  const [on, rows, counts, terms, storiesNamed] = await Promise.all([
    glossaryOn(),
    prisma.glossaryEntry.findMany({ orderBy: { checkedAt: 'desc' } }),
    matchCounts(),
    prisma.glossaryTerm.count({ where: { household: false, entry: null } }),
    prisma.glossaryStoryTerms.count(),
  ])
  return {
    on,
    terms,
    storiesNamed,
    entries: rows.map(r => {
      const record = recordOf(r.record)
      const c = counts.get(r.id) ?? { helps: 0, judged: 0 }
      return {
        id: r.id,
        slug: r.slug,
        headword: r.headword,
        aliases: arrayOf<string>(r.aliases),
        status: r.status,
        sentences: arrayOf(r.sentences),
        sources: arrayOf(r.sources),
        drafted: record.sentences.map(s => ({ text: s.text, kept: s.kept, problems: s.problems })),
        why: record.why,
        checkedAt: r.checkedAt,
        costUsd: r.costUsd,
        writerModel: r.writerModel,
        helps: c.helps,
        judged: c.judged,
        removedAt: r.removedAt,
      }
    }),
  }
}

/** One entry's judged stories, newest judgment first. */
export async function adminGlossaryMatches(entryId: string) {
  const entry = await prisma.glossaryEntry.findUnique({ where: { id: entryId }, select: { id: true } })
  if (!entry) throw new NotFoundError('Glossary entry not found')
  const rows = await prisma.glossaryMatch.findMany({
    where: { entryId },
    orderBy: { judgedAt: 'desc' },
    select: {
      id: true,
      storyId: true,
      verdict: true,
      via: true,
      judgedAt: true,
      removedAt: true,
      story: { select: { slug: true, title: true, sourceTitle: true } },
    },
  })
  return rows.map(m => ({
    id: m.id,
    storyId: m.storyId,
    storySlug: m.story.slug,
    storyTitle: m.story.title ?? m.story.sourceTitle,
    verdict: m.verdict,
    via: m.via,
    judgedAt: m.judgedAt,
    removedAt: m.removedAt,
  }))
}

/** An editor removes an entry: never shown or written again. */
export async function removeGlossaryEntry(id: string, by: string): Promise<void> {
  if (!(await removeEntry(id, by))) throw new NotFoundError('Glossary entry not found')
  forgetGlossaryEntries()
}

/** An editor removes one match: the entry is never shown beside that story again. */
export async function removeGlossaryMatch(id: string, by: string): Promise<void> {
  if (!(await removeMatch(id, by))) throw new NotFoundError('Glossary match not found')
  forgetGlossaryEntries()
}
