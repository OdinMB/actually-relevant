import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockPrisma = vi.hoisted(() => ({
  noticePushSetting: { findMany: vi.fn(), upsert: vi.fn() },
}))
vi.mock('../lib/prisma.js', () => ({ default: mockPrisma }))

const { listPushSettings, pushSettingFor, cachedPushSettingFor, updatePushSetting, _resetPushSettingsCache } = await import('./noticePushSettings.js')
const { NOTICE_KIND_IDS, kindDefault } = await import('../lib/noticeKinds.js')
const { NotFoundError } = await import('../utils/errors.js')

const UPDATED_AT = new Date('2026-12-06T10:00:00Z')
const override = { kind: 'job_failed', enabled: false, priority: 2, updatedAt: UPDATED_AT, updatedBy: { name: 'Odin' } }
const crashOff = { kind: 'process_crash', enabled: false, priority: 5, updatedAt: UPDATED_AT, updatedBy: { name: 'Odin' } }

describe('notice push settings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    _resetPushSettingsCache()
  })

  describe('pushSettingFor', () => {
    it("returns the kind's override when there is one", async () => {
      mockPrisma.noticePushSetting.findMany.mockResolvedValue([override])
      expect(await pushSettingFor('job_failed')).toEqual({ enabled: false, priority: 2 })
    })

    it("returns the kind's default without one", async () => {
      mockPrisma.noticePushSetting.findMany.mockResolvedValue([override])
      expect(await pushSettingFor('reader_feedback')).toEqual(kindDefault('reader_feedback'))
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
      expect(cachedPushSettingFor('process_crash')).toEqual({ enabled: false, priority: 5 })

      // A later read without the row puts the default back
      mockPrisma.noticePushSetting.findMany.mockResolvedValue([])
      await listPushSettings()
      expect(cachedPushSettingFor('process_crash')).toEqual(kindDefault('process_crash'))
    })

    it('keeps the last read when a read fails', async () => {
      mockPrisma.noticePushSetting.findMany.mockResolvedValueOnce([crashOff]).mockRejectedValueOnce(new Error('db down'))
      await pushSettingFor('job_failed')
      await expect(pushSettingFor('job_failed')).rejects.toThrow()
      expect(cachedPushSettingFor('process_crash').enabled).toBe(false)
    })

    it('takes an update made in this process, even before any read', async () => {
      mockPrisma.noticePushSetting.upsert.mockResolvedValue(crashOff)
      await updatePushSetting('process_crash', { enabled: false, priority: 5 }, 'user-1')
      expect(cachedPushSettingFor('process_crash')).toEqual({ enabled: false, priority: 5 })
    })
  })

  describe('listPushSettings', () => {
    it('lists every catalogued kind in catalog order, overrides merged over the defaults', async () => {
      mockPrisma.noticePushSetting.findMany.mockResolvedValue([override])
      const kinds = await listPushSettings()

      expect(kinds.map(k => k.kind)).toEqual(NOTICE_KIND_IDS)
      expect(kinds.find(k => k.kind === 'job_failed')).toMatchObject({
        group: 'jobs',
        severity: 'warning',
        enabled: false,
        priority: 2,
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
        updatedAt: UPDATED_AT,
        updatedBy: { name: 'Odin' },
      })

      const row = await updatePushSetting('podcast_ready', { enabled: true, priority: 2 }, 'user-1')

      const call = mockPrisma.noticePushSetting.upsert.mock.calls[0]![0]
      expect(call.where).toEqual({ kind: 'podcast_ready' })
      expect(call.create).toEqual({ kind: 'podcast_ready', enabled: true, priority: 2, updatedById: 'user-1' })
      expect(call.update).toEqual({ enabled: true, priority: 2, updatedById: 'user-1' })
      expect(row).toMatchObject({ kind: 'podcast_ready', group: 'podcast', enabled: true, priority: 2, isDefault: false, updatedBy: { name: 'Odin' } })
    })

    it('refuses a kind outside the catalog and stores nothing', async () => {
      await expect(updatePushSetting('retired_kind', { enabled: true, priority: 3 }, 'user-1')).rejects.toBeInstanceOf(NotFoundError)
      expect(mockPrisma.noticePushSetting.upsert).not.toHaveBeenCalled()
    })
  })
})
