import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockPrisma = vi.hoisted(() => ({ $transaction: vi.fn(), $queryRaw: vi.fn(), $executeRaw: vi.fn() }))
vi.mock('../lib/prisma.js', () => ({ default: mockPrisma }))

const mockLog = vi.hoisted(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }))
vi.mock('../lib/logger.js', () => ({ createLogger: () => mockLog }))

const { weekOf, addToDigest, releaseDigest } = await import('./noticePushWeeks.js')

beforeEach(() => {
  vi.clearAllMocks()
})

describe('weekOf', () => {
  it.each([
    ['2026-11-30T00:00:00.000Z', '2026-11-30'],
    ['2026-12-02T12:00:00.000Z', '2026-11-30'],
    ['2026-12-06T23:59:59.999Z', '2026-11-30'],
    ['2026-12-07T00:00:00.000Z', '2026-12-07'],
    // Across a year: the ISO week of Thursday 2027-01-01 starts on Monday 2026-12-28
    ['2027-01-01T09:00:00.000Z', '2026-12-28'],
    ['2027-01-03T23:00:00.000Z', '2026-12-28'],
  ])('puts %s in the UTC week starting %s (Monday to Sunday)', (at, monday) => {
    expect(weekOf(new Date(at))).toBe(monday)
  })

  it('reads the UTC clock, not Berlin: Sunday 23:30 UTC is still the old week, though Monday in Berlin', () => {
    expect(weekOf(new Date('2026-12-06T23:30:00Z'))).toBe('2026-11-30')
  })
})

describe('addToDigest', () => {
  it('resolves, with a warning, when the database cannot answer: the notice is lost', async () => {
    mockPrisma.$transaction.mockRejectedValue(new Error('db down'))
    await expect(addToDigest(new Date('2026-12-06T10:00:00Z'), 'plunk_bounce', '', 2)).resolves.toBeUndefined()
    expect(mockLog.warn).toHaveBeenCalledWith(expect.objectContaining({ kind: 'plunk_bounce' }), expect.stringMatching(/digest/))
  })
})

describe('releaseDigest', () => {
  it('resolves, with a warning, when the claim cannot be given back', async () => {
    mockPrisma.$executeRaw.mockRejectedValue(new Error('db down'))
    await expect(releaseDigest({ week: '2026-11-30', bundle: {}, priority: 1, claimed: '2026-12-07 07:00:00.123456' })).resolves.toBeUndefined()
    expect(mockLog.warn).toHaveBeenCalledWith(expect.anything(), expect.stringMatching(/release/))
  })
})
