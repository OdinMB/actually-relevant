import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockPrisma = vi.hoisted(() => ({
  $transaction: vi.fn(),
  $queryRaw: vi.fn(),
  $executeRaw: vi.fn(),
  noticePushDay: { upsert: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn() },
}))
vi.mock('../lib/prisma.js', () => ({ default: mockPrisma }))

const mockLog = vi.hoisted(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }))
vi.mock('../lib/logger.js', () => ({ createLogger: () => mockLog }))

const { takePushSlot, claimPushPause, recordPushFailure, readPushDay, addToBundle, _resetPushMemory } = await import('./noticePushDays.js')
const { config } = await import('../config.js')

const CAP = config.notices.push.dailyCap
const KIND_CAPS: [string, number][] = Object.entries(config.notices.push.kindDailyCaps)
const NOW = new Date('2026-12-06T10:00:00Z')
const TOMORROW = new Date('2026-12-07T00:30:00Z')

const OTHER = { exempt: false, kind: 'job_failed' }
// A push at priority 3 or above
const EXEMPT = { exempt: true, kind: 'process_crash' }
const capped = (kind: string) => ({ exempt: false, kind })

/** Take `n` slots and return how many were granted. */
async function take(n: number, request: { exempt: boolean; kind: string }, now = NOW): Promise<number> {
  let granted = 0
  for (let i = 0; i < n; i++) if (await takePushSlot(now, request)) granted += 1
  return granted
}

beforeEach(() => {
  vi.clearAllMocks()
  _resetPushMemory()
})

describe('takePushSlot', () => {
  it('grants the slot when the conditional update returns a row, and refuses when it returns none', async () => {
    mockPrisma.$transaction.mockResolvedValueOnce([0, [{ sent: 7 }], 0])
    expect(await takePushSlot(NOW, OTHER)).toBe(true)
    mockPrisma.$transaction.mockResolvedValueOnce([0, [], 0])
    expect(await takePushSlot(NOW, OTHER)).toBe(false)
  })

  describe('while the database cannot count (in memory, the same rules)', () => {
    beforeEach(() => {
      mockPrisma.$transaction.mockRejectedValue(new Error('db down'))
      mockPrisma.$queryRaw.mockRejectedValue(new Error('db down'))
    })

    it('grants the cap, then refuses, with a warning', async () => {
      expect(await take(CAP + 5, OTHER)).toBe(CAP)
      expect(mockLog.warn).toHaveBeenCalledWith(expect.anything(), expect.stringMatching(/counting in memory/))
    })

    it('grants an exempt push at slot 60 and beyond, and counts it', async () => {
      expect(await take(CAP, OTHER)).toBe(CAP)
      expect(await take(10, EXEMPT)).toBe(10)
      // Exempt pushes count toward the day: the cap is still full for the rest
      expect(await takePushSlot(NOW, OTHER)).toBe(false)
    })

    it('has kinds with their own cap, each under the shared one', () => {
      expect(KIND_CAPS.length).toBeGreaterThan(0)
      for (const [, cap] of KIND_CAPS) expect(cap).toBeLessThan(CAP)
    })

    it.each(KIND_CAPS)('stops %s at its own cap of %i without taking a shared slot', async (kind, cap) => {
      expect(await take(cap + 1, capped(kind))).toBe(cap)
      // The push past its cap took nothing: the rest of the cap is still there for other kinds
      expect(await take(CAP, OTHER)).toBe(CAP - cap)
    })

    it.each(KIND_CAPS)('refuses %s once the shared cap is full, even under its own', async kind => {
      expect(await take(CAP, OTHER)).toBe(CAP)
      expect(await takePushSlot(NOW, capped(kind))).toBe(false)
    })

    it('counts each capped kind on its own: one at its cap leaves the others theirs', async () => {
      const [[first, firstCap], ...rest] = KIND_CAPS as [[string, number], ...[string, number][]]
      expect(await take(firstCap, capped(first))).toBe(firstCap)
      for (const [kind, cap] of rest) expect(await take(cap + 1, capped(kind))).toBe(cap)
    })

    it('starts again each UTC day', async () => {
      await take(CAP, OTHER)
      expect(await takePushSlot(TOMORROW, OTHER)).toBe(true)
    })

    it('sends the pause once, and only once the cap is full', async () => {
      await take(CAP - 1, OTHER)
      expect(await claimPushPause(NOW)).toBe(false)
      await take(1, OTHER)
      expect(await claimPushPause(NOW)).toBe(true)
      expect(await claimPushPause(NOW)).toBe(false)
      // A new day may pause again
      await take(CAP, OTHER, TOMORROW)
      expect(await claimPushPause(TOMORROW)).toBe(true)
    })
  })
})

describe('claimPushPause', () => {
  it("is true only when the update on today's row returns it", async () => {
    mockPrisma.$queryRaw.mockResolvedValueOnce([{ day: NOW }])
    expect(await claimPushPause(NOW)).toBe(true)
    mockPrisma.$queryRaw.mockResolvedValueOnce([])
    expect(await claimPushPause(NOW)).toBe(false)
  })
})

describe('addToBundle', () => {
  it('resolves, with a warning, when the database cannot answer: the notice is lost', async () => {
    mockPrisma.$transaction.mockRejectedValue(new Error('db down'))
    await expect(addToBundle(NOW, 'plunk_bounce', '', 2)).resolves.toBeUndefined()
    expect(mockLog.warn).toHaveBeenCalledWith(expect.objectContaining({ kind: 'plunk_bounce' }), expect.stringMatching(/bundle/))
  })
})

describe('recordPushFailure', () => {
  it("keeps the reason on today's row", async () => {
    mockPrisma.noticePushDay.upsert.mockResolvedValue({})
    await recordPushFailure('HTTP 401', NOW)
    const call = mockPrisma.noticePushDay.upsert.mock.calls[0]![0]
    expect(call.where.day.toISOString()).toBe('2026-12-06T00:00:00.000Z')
    expect(call.update).toEqual({ lastFailureAt: NOW, lastFailure: 'HTTP 401' })
    expect(call.create).toMatchObject({ lastFailureAt: NOW, lastFailure: 'HTTP 401' })
  })

  it('resolves, with a warning, when the row cannot be written', async () => {
    mockPrisma.noticePushDay.upsert.mockRejectedValue(new Error('db down'))
    await expect(recordPushFailure('timed out', NOW)).resolves.toBeUndefined()
    expect(mockLog.warn).toHaveBeenCalledWith(expect.anything(), 'could not record the failed push')
  })
})

describe('readPushDay', () => {
  it("reads today's count unclamped and the newest failure within 7 days", async () => {
    mockPrisma.noticePushDay.findUnique.mockResolvedValue({ sent: CAP + 3 })
    mockPrisma.noticePushDay.findFirst.mockResolvedValue({ lastFailureAt: NOW, lastFailure: 'HTTP 401' })

    expect(await readPushDay(NOW)).toEqual({ sent: CAP + 3, lastFailure: { at: NOW, reason: 'HTTP 401' } })
    expect(mockPrisma.noticePushDay.findUnique.mock.calls[0]![0].where.day.toISOString()).toBe('2026-12-06T00:00:00.000Z')
    const since = mockPrisma.noticePushDay.findFirst.mock.calls[0]![0].where.lastFailureAt.gte as Date
    expect(NOW.getTime() - since.getTime()).toBe(7 * 24 * 60 * 60 * 1000)
  })

  it('reads zero and no failure on a quiet day', async () => {
    mockPrisma.noticePushDay.findUnique.mockResolvedValue(null)
    mockPrisma.noticePushDay.findFirst.mockResolvedValue(null)
    expect(await readPushDay(NOW)).toEqual({ sent: 0, lastFailure: null })
  })
})
