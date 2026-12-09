import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockPrisma = vi.hoisted(() => ({
  noticePushSetting: { findMany: vi.fn(), upsert: vi.fn() },
}))
vi.mock('../lib/prisma.js', () => ({ default: mockPrisma }))

const { listPushSettings, pushSettingFor, cachedPushSettingFor, updatePushSetting, _resetPushSettingsCache } = await import('./noticePushSettings.js')
const { MAX_PRIORITY, NOTICE_KIND_IDS, QUIET_PRIORITY, isPublicKind, kindDefault } = await import('../lib/noticeKinds.js')
const { BadRequestError, NotFoundError } = await import('../utils/errors.js')

const UPDATED_AT = new Date('2026-12-06T10:00:00Z')
const override = { kind: 'job_failed', enabled: false, priority: 2, delivery: null, updatedAt: UPDATED_AT, updatedBy: { name: 'Odin' } }
const crashOff = { kind: 'process_crash', enabled: false, priority: 3, delivery: null, updatedAt: UPDATED_AT, updatedBy: { name: 'Odin' } }
const row = (kind: string, priority: number, delivery: string | null) => ({ kind, enabled: true, priority, delivery, updatedAt: UPDATED_AT, updatedBy: null })

const PUBLIC_KIND = NOTICE_KIND_IDS.find(isPublicKind)!
const PRIVATE_KIND = 'job_failed'

describe('notice push settings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    _resetPushSettingsCache()
  })

  describe('pushSettingFor', () => {
    it("returns the kind's override when there is one, its delivery the default's while unset", async () => {
      mockPrisma.noticePushSetting.findMany.mockResolvedValue([override])
      expect(await pushSettingFor('job_failed')).toEqual({ enabled: false, priority: 2, delivery: kindDefault('job_failed').delivery })
    })

    it("returns the kind's default without one", async () => {
      mockPrisma.noticePushSetting.findMany.mockResolvedValue([override])
      expect(await pushSettingFor('reader_feedback')).toEqual(kindDefault('reader_feedback'))
    })

    it('reads a stored delivery as it is at a silent priority, and as "now" above it', async () => {
      mockPrisma.noticePushSetting.findMany.mockResolvedValue([row('job_failed', 2, 'bundled'), row('podcast_ready', 3, 'bundled')])
      expect(await pushSettingFor('job_failed')).toMatchObject({ priority: 2, delivery: 'bundled' })
      expect(await pushSettingFor('podcast_ready')).toMatchObject({ priority: 3, delivery: 'now' })
    })

    it('reads a public kind stored above the silent priority clamped to it', async () => {
      mockPrisma.noticePushSetting.findMany.mockResolvedValue([row(PUBLIC_KIND, 3, 'now')])
      expect(await pushSettingFor(PUBLIC_KIND)).toMatchObject({ priority: QUIET_PRIORITY })
    })

    it('reads a priority stored at 5 as 4: nothing pushes at 5 on this side project', async () => {
      mockPrisma.noticePushSetting.findMany.mockResolvedValue([row('process_crash', 5, null)])
      expect(await pushSettingFor('process_crash')).toEqual({ enabled: true, priority: 4, delivery: 'now' })
    })

    it('lets a database error through, for the caller to fall back', async () => {
      mockPrisma.noticePushSetting.findMany.mockRejectedValue(new Error('db down'))
      await expect(pushSettingFor('job_failed')).rejects.toThrow('db down')
    })
  })

  describe('cachedPushSettingFor (when the database cannot answer in time)', () => {
    it("returns the kind's default before any read, without asking the database", () => {
      expect(cachedPushSettingFor('process_crash')).toEqual(kindDefault('process_crash'))
      expect(mockPrisma.noticePushSetting.findMany).not.toHaveBeenCalled()
    })

    it('follows the overrides of every kind as the last read found them', async () => {
      mockPrisma.noticePushSetting.findMany.mockResolvedValue([override, crashOff])
      await pushSettingFor('job_failed')
      expect(cachedPushSettingFor('process_crash')).toEqual({ enabled: false, priority: 3, delivery: 'now' })

      // A later read without the row puts the default back
      mockPrisma.noticePushSetting.findMany.mockResolvedValue([])
      await listPushSettings()
      expect(cachedPushSettingFor('process_crash')).toEqual(kindDefault('process_crash'))
    })

    it('keeps the last read when a read fails, its delivery included', async () => {
      mockPrisma.noticePushSetting.findMany.mockResolvedValueOnce([crashOff, row('job_failed', 1, 'bundled')]).mockRejectedValueOnce(new Error('db down'))
      await pushSettingFor('job_failed')
      await expect(pushSettingFor('job_failed')).rejects.toThrow()
      expect(cachedPushSettingFor('process_crash').enabled).toBe(false)
      expect(cachedPushSettingFor('job_failed').delivery).toBe('bundled')
    })

    it('takes an update made in this process, even before any read', async () => {
      mockPrisma.noticePushSetting.upsert.mockResolvedValue(crashOff)
      await updatePushSetting('process_crash', { enabled: false, priority: 3 }, 'user-1')
      expect(cachedPushSettingFor('process_crash')).toEqual({ enabled: false, priority: 3, delivery: 'now' })
    })
  })

  describe('listPushSettings', () => {
    it('lists every catalogued kind in catalog order, overrides merged over the defaults', async () => {
      mockPrisma.noticePushSetting.findMany.mockResolvedValue([override])
      const kinds = await listPushSettings()

      expect(kinds.map(k => k.kind)).toEqual(NOTICE_KIND_IDS)
      expect(kinds.find(k => k.kind === 'job_failed')).toMatchObject({
        group: 'jobs',
        enabled: false,
        priority: 2,
        delivery: 'now',
        maxPriority: MAX_PRIORITY,
        goodNews: false,
        isDefault: false,
        updatedBy: { name: 'Odin' },
        updatedAt: UPDATED_AT,
      })
      expect(kinds.find(k => k.kind === 'plunk_complaint')).toMatchObject({
        ...kindDefault('plunk_complaint'),
        isDefault: true,
        updatedBy: null,
        updatedAt: null,
      })
    })

    it('tells the page how loud each kind may push and which have good news', async () => {
      mockPrisma.noticePushSetting.findMany.mockResolvedValue([])
      const kinds = await listPushSettings()
      for (const kind of kinds) expect(kind.maxPriority, kind.kind).toBe(isPublicKind(kind.kind) ? QUIET_PRIORITY : MAX_PRIORITY)
      expect(kinds.find(k => k.kind === 'reader_feedback')?.goodNews).toBe(true)
    })

    it('ignores a stored row for a kind no longer in the catalog', async () => {
      mockPrisma.noticePushSetting.findMany.mockResolvedValue([{ ...override, kind: 'retired_kind' }])
      const kinds = await listPushSettings()
      expect(kinds.map(k => k.kind)).toEqual(NOTICE_KIND_IDS)
      expect(kinds.every(k => k.isDefault)).toBe(true)
    })
  })

  describe('updatePushSetting', () => {
    it('stores the override with who changed it and returns the merged row', async () => {
      mockPrisma.noticePushSetting.upsert.mockResolvedValue({
        kind: 'podcast_ready',
        enabled: true,
        priority: 2,
        delivery: 'bundled',
        updatedAt: UPDATED_AT,
        updatedBy: { name: 'Odin' },
      })

      const merged = await updatePushSetting('podcast_ready', { enabled: true, priority: 2, delivery: 'bundled' }, 'user-1')

      const call = mockPrisma.noticePushSetting.upsert.mock.calls[0]![0]
      expect(call.where).toEqual({ kind: 'podcast_ready' })
      expect(call.create).toEqual({ kind: 'podcast_ready', enabled: true, priority: 2, delivery: 'bundled', updatedById: 'user-1' })
      expect(call.update).toEqual({ enabled: true, priority: 2, delivery: 'bundled', updatedById: 'user-1' })
      expect(merged).toMatchObject({
        kind: 'podcast_ready',
        group: 'podcast',
        enabled: true,
        priority: 2,
        delivery: 'bundled',
        isDefault: false,
        updatedBy: { name: 'Odin' },
      })
    })

    it('without a delivery, keeps the stored one (the default on a new row)', async () => {
      mockPrisma.noticePushSetting.upsert.mockResolvedValue(row('podcast_ready', 4, null))
      await updatePushSetting('podcast_ready', { enabled: true, priority: 4 }, 'user-1')
      const call = mockPrisma.noticePushSetting.upsert.mock.calls[0]![0]
      expect(call.create.delivery).toBeNull()
      expect(call.update.delivery).toBeUndefined()
    })

    it('refuses a priority above the silent one for a kind the public can raise, and stores nothing', async () => {
      for (const priority of [3, 4, 5] as const) {
        await expect(updatePushSetting(PUBLIC_KIND, { enabled: true, priority }, 'user-1')).rejects.toBeInstanceOf(BadRequestError)
      }
      expect(mockPrisma.noticePushSetting.upsert).not.toHaveBeenCalled()

      mockPrisma.noticePushSetting.upsert.mockResolvedValue(row(PUBLIC_KIND, 2, 'now'))
      await expect(updatePushSetting(PUBLIC_KIND, { enabled: true, priority: 2, delivery: 'now' }, 'user-1')).resolves.toMatchObject({ priority: 2 })
    })

    it('refuses priority 5 for any kind, and stores nothing', async () => {
      await expect(updatePushSetting(PRIVATE_KIND, { enabled: true, priority: 5 }, 'user-1')).rejects.toThrow(/priority 4 at most/)
      expect(mockPrisma.noticePushSetting.upsert).not.toHaveBeenCalled()
    })

    it('refuses the weekly digest for a kind above the silent priority, and stores nothing', async () => {
      await expect(updatePushSetting(PRIVATE_KIND, { enabled: true, priority: 3, delivery: 'bundled' }, 'user-1')).rejects.toBeInstanceOf(BadRequestError)
      expect(mockPrisma.noticePushSetting.upsert).not.toHaveBeenCalled()
    })

    it('refuses a kind outside the catalog and stores nothing', async () => {
      await expect(updatePushSetting('retired_kind', { enabled: true, priority: 3 }, 'user-1')).rejects.toBeInstanceOf(NotFoundError)
      expect(mockPrisma.noticePushSetting.upsert).not.toHaveBeenCalled()
    })
  })
})
