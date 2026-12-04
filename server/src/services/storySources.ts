/**
 * A researched story's outside sources as listings show them (`.context/public-website.md`, "Sources
 * on story cards"), pure. When a researched version is written, `fencedWrite` stores a short summary
 * beside it (`stories.source_summary`, `sourceSummaryColumn`): how many outside outlets research cited
 * besides the one we found the story on, and every one of them with its address, in the version's
 * order (all of them since 2026-12-04, so cards can show an icon per outlet; the first three
 * before). Listings read
 * that column, never the whole version, so the homepage stays one cheap read.
 *
 * One rule everywhere (cards, newsletter, RSS, social posts): our own earlier stories never count;
 * an outlet counts once, however many of its articles are cited (by host without `www.`, else by
 * name); the original's outlet is never counted again among the others; and readers see the summary
 * only when at least `MIN_EXTRA_SOURCES` (2) outside outlets back the story besides the original
 * (`servedSources`), so "+1 source" never shows and a story whose research found nothing extra looks
 * like any other.
 */
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import type { ResearchedSource } from './researchedStory.js'

/** Readers see the summary only with at least this many outside outlets besides the original. */
export const MIN_EXTRA_SOURCES = 2
/** The outlets the newsletter's and the feed's lines name (the cards' icons: every stored outlet). */
export const NAMED_OUTLETS = 3

const outletSchema = z.object({ name: z.string(), host: z.string().nullable(), url: z.string().nullable() })

const storedSchema = z.object({ count: z.number().int().min(0), outlets: z.array(outletSchema) })

/** What `stories.source_summary` holds: the outside outlets besides the original, and each of them. */
export type StoredSourceSummary = z.infer<typeof storedSchema>

/** The public `sources` field of a listed story; null below the threshold. */
export type StorySources = StoredSourceSummary

const hostKey = (host: string) =>
  `host:${host
    .trim()
    .toLowerCase()
    .replace(/^www\./, '')}`
const nameKey = (name: string) => `name:${name.trim().toLowerCase()}`
const keysOf = (s: Pick<ResearchedSource, 'host' | 'outlet'>) => (s.host ? [hostKey(s.host), nameKey(s.outlet)] : [nameKey(s.outlet)])

/** The summary of a researched version's sources: outside outlets besides the original, in the version's order. */
export function sourceSummaryOf(research: { sources: readonly ResearchedSource[] }): StoredSourceSummary {
  const seen = new Set(research.sources.filter(s => s.origin === 'original').flatMap(keysOf))
  const others: ResearchedSource[] = []
  for (const s of research.sources) {
    if (s.origin !== 'source') continue
    const keys = keysOf(s)
    if (keys.some(k => seen.has(k))) continue
    keys.forEach(k => seen.add(k))
    others.push(s)
  }
  return { count: others.length, outlets: others.map(s => ({ name: s.outlet, host: s.host, url: s.url })) }
}

const storedSourcesSchema = z.object({
  sources: z.array(
    z.object({ origin: z.enum(['original', 'source', 'earlier']), outlet: z.string(), host: z.string().nullable(), url: z.string().nullable() }),
  ),
})

/**
 * The `source_summary` value to write beside a `research` value: its summary, or none when the
 * version is cleared (a revert, a re-assess) or holds no sources it can read.
 */
export function sourceSummaryColumn(research: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (research === null || research === undefined || research === Prisma.DbNull || research === Prisma.JsonNull) return Prisma.DbNull
  const parsed = storedSourcesSchema.safeParse(research)
  if (!parsed.success) return Prisma.DbNull
  return sourceSummaryOf({ sources: parsed.data.sources as ResearchedSource[] })
}

/** The summary readers get: the stored one when it holds at least `MIN_EXTRA_SOURCES`, else null. */
export function servedSources(stored: unknown): StorySources | null {
  const parsed = storedSchema.safeParse(stored)
  if (!parsed.success || parsed.data.count < MIN_EXTRA_SOURCES) return null
  return parsed.data
}

/** Listed stories with their `sources` field in place of the stored column. */
export function withSources<T extends { sourceSummary: Prisma.JsonValue }>(
  stories: readonly T[],
): (Omit<T, 'sourceSummary'> & { sources: StorySources | null })[] {
  return stories.map(({ sourceSummary, ...rest }) => ({ ...rest, sources: servedSources(sourceSummary) }))
}

/** The original first, then the named others; and how many outlets are left unnamed. */
function named(original: string, sources: StorySources): { names: string[]; more: number } {
  const names = [original, ...sources.outlets.map(o => o.name)].slice(0, NAMED_OUTLETS)
  return { names, more: sources.count + 1 - names.length }
}

/** The newsletter's story line: "Based on 5 sources: Daily Maverick, DW, BBC +2"; null without a served summary. */
export function basedOnLine(original: string, sources: StorySources | null): string | null {
  if (!sources) return null
  const { names, more } = named(original, sources)
  return `Based on ${sources.count + 1} sources: ${names.join(', ')}${more > 0 ? ` +${more}` : ''}`
}

/** The feed item's line after its summary: "Sources: Daily Maverick, DW, BBC and 2 more."; null without a served summary. */
export function rssSourcesLine(original: string, sources: StorySources | null): string | null {
  if (!sources) return null
  const { names, more } = named(original, sources)
  return `Sources: ${names.join(', ')}${more > 0 ? ` and ${more} more` : ''}.`
}

/** A social post's "found on" outlet: "CNA + 5 sources" with a served summary, else the outlet alone. */
export function foundOnWithSources(original: string, sources: StorySources | null): string {
  return sources ? `${original} + ${sources.count} sources` : original
}
