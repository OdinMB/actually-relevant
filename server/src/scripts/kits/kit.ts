/**
 * Reads a starter kit (`kits/README.md`): the folder's `kit.json` and optional `feeds.json`, checked
 * against `schemas/kit.ts` and against each other, as the rows the seed writes. Every problem is
 * collected and thrown at once in a `KitError`, so a kit author fixes a file in one pass.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import type { ZodError } from 'zod'
import type { NewFeed } from '../../services/feed.js'
import { kitFeedsSchema, kitManifestSchema, type KitManifest } from '../../schemas/kit.js'

/** The repository's `kits/` folder: four levels up from this file, in `src/` and in `dist/` alike. */
export const KITS_DIR = fileURLToPath(new URL('../../../../kits/', import.meta.url))

export const kitDir = (name: string): string => path.join(KITS_DIR, name)

/** The kits shipped in the repository: every folder of `kits/` holding a `kit.json`. */
export function listKitNames(): string[] {
  return readdirSync(KITS_DIR, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && existsSync(path.join(KITS_DIR, entry.name, 'kit.json')))
    .map(entry => entry.name)
    .sort()
}

/** An issue as the seed writes it: prose joined into strings, the page lists as JSON text. */
export interface KitIssue {
  id?: string
  slug: string
  name: string
  description: string
  promptFactors: string
  promptAntifactors: string
  promptRatings: string
  minPreRating?: number
  intro: string
  evaluationIntro: string
  evaluationCriteria: string
  makeADifference: string
  /** The parent's slug; null for a top-level issue. */
  parentSlug: string | null
}

/** A feed as `POST /api/admin/feeds` takes it, with its issue's slug for the id, and why it is in the kit. */
export type KitFeed = Omit<NewFeed, 'issueId'> & { issue: string; reason: string }

export interface Kit {
  name: string
  description: string
  /** Top-level issues first, then each parent's children, in file order: parents exist before children. */
  issues: KitIssue[]
  feeds: KitFeed[]
}

export class KitError extends Error {
  constructor(
    readonly problems: string[],
    where = 'the kit',
  ) {
    super(`${where} has ${problems.length} problem${problems.length === 1 ? '' : 's'}:\n${problems.map(p => `  - ${p}`).join('\n')}`)
  }
}

const zodProblems = (file: string, error: ZodError): string[] => error.issues.map(issue => `${file} ${issue.path.join('.')}: ${issue.message}`)

type ManifestIssue = KitManifest['issues'][number]

function toKitIssue(issue: Omit<ManifestIssue, 'children'>, parentSlug: string | null): KitIssue {
  return {
    ...(issue.id !== undefined ? { id: issue.id } : {}),
    slug: issue.slug,
    name: issue.name,
    description: issue.description,
    promptFactors: issue.promptFactors,
    promptAntifactors: issue.promptAntifactors ?? '',
    promptRatings: issue.promptRatings,
    ...(issue.minPreRating !== undefined ? { minPreRating: issue.minPreRating } : {}),
    intro: issue.intro ?? '',
    evaluationIntro: issue.evaluationIntro ?? '',
    evaluationCriteria: JSON.stringify(issue.evaluationCriteria ?? []),
    makeADifference: JSON.stringify(issue.makeADifference ?? []),
    parentSlug,
  }
}

/** Each value that occurs more than once, once, in order of its second occurrence. */
function repeated(values: string[]): string[] {
  const seen = new Set<string>()
  const repeats = new Set<string>()
  for (const value of values) (seen.has(value) ? repeats : seen).add(value)
  return [...repeats]
}

/** The kit in `kit.json`'s and `feeds.json`'s parsed contents (`feeds` null when the kit has no feeds file). */
export function parseKit(manifestJson: unknown, feedsJson: unknown | null): Kit {
  const manifest = kitManifestSchema.safeParse(manifestJson)
  const feedsFile = feedsJson === null ? null : kitFeedsSchema.safeParse(feedsJson)
  const problems = [
    ...(manifest.success ? [] : zodProblems('kit.json', manifest.error)),
    ...(feedsFile && !feedsFile.success ? zodProblems('feeds.json', feedsFile.error) : []),
  ]
  if (!manifest.success || (feedsFile && !feedsFile.success)) throw new KitError(problems)

  const parents = manifest.data.issues.map(({ children: _c, ...parent }) => toKitIssue(parent, null))
  const children = manifest.data.issues.flatMap(parent => (parent.children ?? []).map(child => toKitIssue(child, parent.slug)))
  const issues = [...parents, ...children]
  const feeds: KitFeed[] = (feedsFile?.data.changes ?? []).map(change => ({ ...change.feed, reason: change.reason }))

  for (const slug of repeated(issues.map(i => i.slug))) problems.push(`issue slug "${slug}" is used more than once`)
  for (const id of repeated(issues.flatMap(i => (i.id ? [i.id] : [])))) problems.push(`issue id "${id}" is used more than once`)
  const slugs = new Set(issues.map(i => i.slug))
  const urls = new Set<string>()
  for (const feed of feeds) {
    if (!slugs.has(feed.issue)) problems.push(`feed "${feed.title}" names issue "${feed.issue}", which the kit does not define`)
    if (urls.has(feed.rssUrl)) problems.push(`feed "${feed.title}": RSS URL ${feed.rssUrl} is already used by another feed of the kit`)
    urls.add(feed.rssUrl)
  }
  if (problems.length > 0) throw new KitError(problems)

  return { name: manifest.data.name, description: manifest.data.description, issues, feeds }
}

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as unknown
  } catch (err) {
    throw new KitError([`${path.basename(file)}: ${err instanceof Error ? err.message : String(err)}`])
  }
}

/** The kit in a folder: its `kit.json`, and its `feeds.json` when there is one. */
export function loadKit(dir: string): Kit {
  const manifestFile = path.join(dir, 'kit.json')
  if (!existsSync(manifestFile)) throw new KitError([`no kit.json in ${dir}`])
  const feedsFile = path.join(dir, 'feeds.json')
  try {
    return parseKit(readJson(manifestFile), existsSync(feedsFile) ? readJson(feedsFile) : null)
  } catch (err) {
    if (err instanceof KitError) throw new KitError(err.problems, `kit ${dir}`)
    throw err
  }
}
