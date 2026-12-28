import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { KITS_DIR, kitDir, listKitNames, loadKit } from './kit.js'
import { seedIssues } from '../../../prisma/seedDatabase.js'

// Every kit in the repository's kits/ folder, so a broken kit fails CI rather than an adopter's seed
describe.each(listKitNames())('the %s kit', name => {
  it('passes the schema and its cross-checks', () => {
    expect(() => loadKit(kitDir(name))).not.toThrow()
  })

  it('has a README for adopters', () => {
    expect(existsSync(path.join(KITS_DIR, name, 'README.md'))).toBe(true)
  })
})

describe('the development seed', () => {
  it('finds the kits folder with this site’s kit in it', () => {
    expect(listKitNames()).toContain('actually-relevant')
  })

  // The issues `db:seed` wrote before they moved into kits/actually-relevant/kit.json, as the sha256 of
  // their JSON: the move changed no row. A deliberate edit of that kit's issues changes it; update the
  // digest in the same commit.
  it('writes the same issue rows as before the move into the actually-relevant kit', () => {
    const digest = createHash('sha256').update(JSON.stringify(seedIssues)).digest('hex')
    expect(digest).toBe('d5603dcbfcc2caba054af7cbda3d6d27bd65deb1192158efc7ac1b8d0e71741c')
  })
})
