import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { SRC, sourceFiles } from '../test/writeFence.js'
import { siteProfile } from './siteProfile.js'
import {
  NOTICE_KINDS,
  NOTICE_KIND_IDS,
  QUIET_PRIORITY,
  goodNewsText,
  isGoodNewsKind,
  isNoticeKind,
  isPublicKind,
  kindDefault,
  maxPriorityOf,
  pushNameLabel,
  type NoticeKind,
} from './noticeKinds.js'

const KINDS = NOTICE_KIND_IDS.map(kind => [kind] as [NoticeKind])

describe('push defaults', () => {
  it.each(KINDS)('%s is on by default', kind => {
    expect(kindDefault(kind).enabled).toBe(true)
  })

  it.each(KINDS)('%s is bundled by default only at a silent priority', kind => {
    const { priority, delivery } = kindDefault(kind)
    if (delivery === 'bundled') expect(priority).toBeLessThanOrEqual(QUIET_PRIORITY)
  })

  it.each(KINDS)('%s, if the public can raise it, stays silent by default and at most', kind => {
    if (!isPublicKind(kind)) return
    expect(kindDefault(kind).priority).toBeLessThanOrEqual(QUIET_PRIORITY)
    expect(maxPriorityOf(kind)).toBe(QUIET_PRIORITY)
  })

  it('has public kinds and bundled kinds to hold the rules to, and no default above 3 on this side project', () => {
    expect(NOTICE_KIND_IDS.some(isPublicKind)).toBe(true)
    expect(NOTICE_KIND_IDS.some(kind => kindDefault(kind).delivery === 'bundled')).toBe(true)
    for (const kind of NOTICE_KIND_IDS) expect(kindDefault(kind).priority, kind).toBeLessThanOrEqual(3)
  })

  it('gives every good-news kind its pings: "#n" up to its early pings, a milestone above them', () => {
    const goodNews = NOTICE_KIND_IDS.filter(isGoodNewsKind)
    expect(goodNews.length).toBeGreaterThan(0)
    for (const kind of goodNews) {
      const { earlyPings } = NOTICE_KINDS[kind].goodNews
      expect(goodNewsText(kind, earlyPings).title).toMatch(new RegExp(`#${earlyPings}$`))
      expect(goodNewsText(kind, 100).title).toMatch(/^100 /)
    }
  })

  it('labels only code-defined names', () => {
    expect(pushNameLabel('crawl_feeds')).toBe('Crawl Feeds')
    expect(pushNameLabel('uplifting')).toBe(siteProfile.upliftingEditionName)
    expect(pushNameLabel('correction')).toBe('Report an error')
    expect(pushNameLabel('all')).toBe('Spending')
    expect(pushNameLabel('someone@example.com')).toBeNull()
  })

  it('recognizes only catalogued kinds', () => {
    expect(isNoticeKind(NOTICE_KIND_IDS[0])).toBe(true)
    expect(isNoticeKind('not_a_kind')).toBe(false)
    expect(isNoticeKind(42)).toBe(false)
  })
})

/**
 * The other direction of the type check (a caller without a catalogued kind fails typecheck): every
 * catalogued kind is raised somewhere, so a removed caller leaves no dead row on the push settings page.
 */
describe('every catalogued kind has a caller', () => {
  const sources = sourceFiles(SRC, new Set([join('lib', 'noticeKinds.ts')]), new Set([join('test')])).map(path => readFileSync(path, 'utf8'))
  const raised = (kind: string) => sources.some(src => src.includes(`'${kind}'`))

  it('scans the source: finds a known caller, not the catalog itself, and not a made-up kind', () => {
    expect(sources.length).toBeGreaterThan(50)
    expect(readFileSync(join(SRC, 'lib/notify.ts'), 'utf8')).toContain("'job_failed'")
    expect(sources).not.toContain(readFileSync(join(SRC, 'lib/noticeKinds.ts'), 'utf8'))
    expect(raised('no_such_notice_kind')).toBe(false)
  })

  it.each(NOTICE_KIND_IDS.map(kind => [kind] as [NoticeKind]))('%s appears as a literal outside the catalog', kind => {
    expect(raised(kind)).toBe(true)
  })
})
