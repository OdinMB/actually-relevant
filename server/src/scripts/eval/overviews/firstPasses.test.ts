import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { FIRST_PASSES_VERSION, firstPassesFile, parseFirstPasses, readFirstPasses, savedFirstPasses, writeFirstPasses } from './firstPasses.js'
import type { UpdateStory } from './updateFixtures.js'

const story = (slug: string): UpdateStory =>
  ({ slug, storyDay: '2026-07-01', version: { number: 1 }, pool: { sources: [], facts: [] } }) as unknown as UpdateStory

describe('savedFirstPasses', () => {
  it('keeps every researched slug, null for a story whose pass kept no draft or never ran', () => {
    const saved = savedFirstPasses({
      half: 'judge',
      scope: 'update',
      limit: 3,
      slugs: ['a', 'b', 'c'],
      updates: new Map([
        ['a', story('a')],
        ['b', null],
      ]),
      savedAt: '2026-12-01T00:00:00.000Z',
    })
    expect(saved).toEqual({
      version: FIRST_PASSES_VERSION,
      savedAt: '2026-12-01T00:00:00.000Z',
      half: 'judge',
      scope: 'update',
      limit: 3,
      slugs: ['a', 'b', 'c'],
      stories: { a: story('a'), b: null, c: null },
    })
  })
})

describe('parseFirstPasses', () => {
  const saved = savedFirstPasses({ half: 'tune', scope: 'checkpoints', slugs: ['a'], updates: new Map([['a', story('a')]]), savedAt: 'x' })

  it('gives the slugs, each story by slug and the scope and limit they were researched under', () => {
    const r = parseFirstPasses(JSON.parse(JSON.stringify(saved)), 'tune', 'f.json')
    expect(r.slugs).toEqual(['a'])
    expect(r.stories.get('a')).toEqual(story('a'))
    expect(r.scope).toBe('checkpoints')
    expect(r.limit).toBeUndefined()
  })

  it('refuses another half, another version or a file of another shape', () => {
    expect(() => parseFirstPasses(saved, 'judge', 'f.json')).toThrow(/f\.json holds the tune half's first passes, not judge's/)
    expect(() => parseFirstPasses({ ...saved, version: 0 }, 'tune', 'f.json')).toThrow(/version/)
    expect(() => parseFirstPasses({ nope: true }, 'tune', 'f.json')).toThrow(/version/)
  })
})

describe('writeFirstPasses and readFirstPasses', () => {
  let dir = ''
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
  })

  it("write into a folder's cache and read back from the folder", () => {
    dir = mkdtempSync(join(tmpdir(), 'first-passes-'))
    const saved = savedFirstPasses({ half: 'judge', scope: 'update', limit: 100, slugs: ['a'], updates: new Map([['a', story('a')]]), savedAt: 'x' })
    writeFirstPasses(join(dir, '.cache'), saved)
    expect(JSON.parse(readFileSync(firstPassesFile(dir), 'utf8'))).toEqual(saved)
    expect(readFirstPasses(dir, 'judge').limit).toBe(100)
  })

  it('says how to make the file when the folder has none', () => {
    dir = mkdtempSync(join(tmpdir(), 'first-passes-'))
    expect(() => readFirstPasses(dir, 'judge')).toThrow(/no saved first passes .*run pass-pool/)
  })
})
