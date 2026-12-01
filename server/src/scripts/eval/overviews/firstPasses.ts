/**
 * The `pass-pool` step's first passes, saved as the `update` step reads them (`.context/model-eval.md`,
 * "`update`", "Replaying saved first passes"): every run of pass-pool writes each researched story's
 * version 1 and pool to `<out>/.cache/first-passes.json`, and `--first-passes <folder>` has `update`
 * read them from there instead of researching again. So a change to the later pass is measured on the
 * same first passes as the measurement before it, paying only for the later pass and the note judge,
 * even after a change to research's own steps has made the first passes' cached answers unreachable
 * (their prompts changed). The file is read, never written, by the run that replays it.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { OverviewHalf, PoolStoryScope } from '../options.js'
import type { UpdateStory } from './updateFixtures.js'

export const FIRST_PASSES_NAME = 'first-passes.json'
export const FIRST_PASSES_VERSION = 1

export interface SavedFirstPasses {
  version: number
  savedAt: string
  half: OverviewHalf
  /** Which stories pass-pool researched (`--pool-stories`). */
  scope: PoolStoryScope
  /** The `--limit` pass-pool ran with, absent for none. */
  limit?: number
  /** The stories pass-pool researched, in its order. */
  slugs: string[]
  /** Each researched story as `update` reads it; null where its pass kept no draft, had no input or did not run. */
  stories: Record<string, UpdateStory | null>
}

/** The file of a folder's saved first passes. */
export const firstPassesFile = (folder: string) => join(resolve(folder), '.cache', FIRST_PASSES_NAME)

/** What a pass-pool run saves. Pure. */
export function savedFirstPasses(o: {
  half: OverviewHalf
  scope: PoolStoryScope
  limit?: number
  slugs: readonly string[]
  updates: ReadonlyMap<string, UpdateStory | null>
  savedAt: string
}): SavedFirstPasses {
  return {
    version: FIRST_PASSES_VERSION,
    savedAt: o.savedAt,
    half: o.half,
    scope: o.scope,
    ...(o.limit !== undefined ? { limit: o.limit } : {}),
    slugs: [...o.slugs],
    stories: Object.fromEntries(o.slugs.map(s => [s, o.updates.get(s) ?? null])),
  }
}

export interface ReplayedFirstPasses {
  slugs: string[]
  stories: Map<string, UpdateStory | null>
  scope: PoolStoryScope
  limit?: number
}

/** A saved file read back, refused when it is of another version or half. Pure. */
export function parseFirstPasses(data: unknown, half: OverviewHalf, file: string): ReplayedFirstPasses {
  const d = data as Partial<SavedFirstPasses> | null
  if (!d || d.version !== FIRST_PASSES_VERSION || !Array.isArray(d.slugs) || !d.stories || !d.scope) {
    throw new Error(`${file}: not saved first passes of version ${FIRST_PASSES_VERSION}: run pass-pool again to save them`)
  }
  if (d.half !== half) throw new Error(`${file} holds the ${String(d.half)} half's first passes, not ${half}'s: pass --half ${String(d.half)}`)
  const stories = d.stories
  return {
    slugs: d.slugs,
    stories: new Map(d.slugs.map(s => [s, stories[s] ?? null])),
    scope: d.scope,
    ...(d.limit !== undefined ? { limit: d.limit } : {}),
  }
}

export function writeFirstPasses(cacheDir: string, saved: SavedFirstPasses): string {
  mkdirSync(cacheDir, { recursive: true })
  const file = join(cacheDir, FIRST_PASSES_NAME)
  writeFileSync(file, JSON.stringify(saved))
  return file
}

export function readFirstPasses(folder: string, half: OverviewHalf): ReplayedFirstPasses {
  const file = firstPassesFile(folder)
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    throw new Error(`no saved first passes in ${file}: run pass-pool in that folder first (each run saves them)`)
  }
  return parseFirstPasses(JSON.parse(text), half, file)
}
