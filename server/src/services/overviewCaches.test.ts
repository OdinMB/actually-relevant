import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { SRC, sourceFiles } from '../test/writeFence.js'
import { OVERVIEW_LINK_CACHES } from './overviewCaches.js'

/**
 * The public caches that hold no overview link, each with what it holds instead. Every other public
 * cache must be among `OVERVIEW_LINK_CACHES`, so a new cache is sorted here or there before it lands:
 * a cache left out of both would keep serving a link to an `/ongoing/<slug>` page that a write took
 * away (`.context/overviews.md`, "Caches").
 */
const WITHOUT_OVERVIEW_LINKS: Record<string, string> = {
  issues: 'the issue list',
  sources: 'the feeds by region and issue',
  'podcast-feed': 'the podcast episodes',
  'related-stories': 'story ids only: the overview field is read fresh',
  'glossary-list': 'headwords and story counts',
  'client-shell': "the client's HTML shell",
  'feed-favicons': 'images',
  'source-favicons': 'images',
  'section-preview-images': 'images',
  'story-preview-images': 'images',
}

/** The names every non-test source file registers its public caches under. */
function registeredCaches(): string[] {
  return sourceFiles(SRC, new Set(), new Set()).flatMap(path => [...readFileSync(path, 'utf8').matchAll(/registerPublicCache\(\s*'([^']+)'/g)].map(m => m[1]!))
}

describe('OVERVIEW_LINK_CACHES', () => {
  it('sorts every public cache into holding an overview link or not', () => {
    const links: readonly string[] = OVERVIEW_LINK_CACHES
    const unsorted = registeredCaches().filter(name => !links.includes(name) && !(name in WITHOUT_OVERVIEW_LINKS))
    expect(unsorted).toEqual([])
  })

  it('names only caches that are registered, each once', () => {
    const registered = registeredCaches()
    const named = [...OVERVIEW_LINK_CACHES, ...Object.keys(WITHOUT_OVERVIEW_LINKS)]
    expect(named.filter(name => !registered.includes(name))).toEqual([])
    expect(new Set(named).size).toBe(named.length)
  })
})
