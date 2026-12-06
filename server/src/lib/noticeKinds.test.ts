import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { SRC, sourceFiles } from '../test/writeFence.js'
import { NOTICE_KINDS, NOTICE_KIND_IDS, isNoticeKind, kindDefault, severityDefault, type NoticeKind } from './noticeKinds.js'

describe('push defaults', () => {
  it('follow the severity: critical on at 5, warning on at 4, info off at 3', () => {
    expect(severityDefault('critical')).toEqual({ enabled: true, priority: 5 })
    expect(severityDefault('warning')).toEqual({ enabled: true, priority: 4 })
    expect(severityDefault('info')).toEqual({ enabled: false, priority: 3 })
  })

  it("take a kind's severity unless its entry overrides one", () => {
    const plain = NOTICE_KIND_IDS.find(k => {
      const entry: { defaultEnabled?: boolean; defaultPriority?: number } = NOTICE_KINDS[k]
      return entry.defaultEnabled === undefined && entry.defaultPriority === undefined
    })!
    expect(kindDefault(plain)).toEqual(severityDefault(NOTICE_KINDS[plain].severity))

    for (const kind of NOTICE_KIND_IDS) {
      const entry: { severity: 'critical' | 'warning' | 'info'; defaultEnabled?: boolean; defaultPriority?: number } = NOTICE_KINDS[kind]
      const base = severityDefault(entry.severity)
      expect(kindDefault(kind)).toEqual({ enabled: entry.defaultEnabled ?? base.enabled, priority: entry.defaultPriority ?? base.priority })
    }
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
