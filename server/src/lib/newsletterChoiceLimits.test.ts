import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { config } from '../config.js'
import { loadNewsletterChoiceLimits } from './newsletterChoiceLimits.js'

describe('loadNewsletterChoiceLimits', () => {
  let dir: string | undefined

  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
    dir = undefined
  })

  it('reads shared/newsletterChoiceLimits.json into config.newsletter.choice, the limits the admin forms read too', () => {
    expect(config.newsletter.choice).toEqual(loadNewsletterChoiceLimits())
  })

  it('refuses a file missing a limit or holding one not a positive whole number, so a bad file stops the server at boot', () => {
    dir = mkdtempSync(join(tmpdir(), 'newsletter-choice-limits-'))
    const file = join(dir, 'limits.json')
    writeFileSync(file, JSON.stringify({ maxLonglist: 200, maxPerTopic: 10, maxTotal: 50 }))
    expect(() => loadNewsletterChoiceLimits(file)).toThrow()
    writeFileSync(file, JSON.stringify({ maxLonglist: 0, maxPerTopic: 10, maxTotal: 50, maxBriefChars: 1000 }))
    expect(() => loadNewsletterChoiceLimits(file)).toThrow()
  })
})
