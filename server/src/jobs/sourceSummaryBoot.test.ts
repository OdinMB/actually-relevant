import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockBackfill = vi.hoisted(() => vi.fn())
const mockLog = vi.hoisted(() => ({ info: vi.fn(), debug: vi.fn(), error: vi.fn(), warn: vi.fn() }))
vi.mock('../scripts/migrations/sourceSummaryBackfill.js', () => ({ backfillSourceSummaries: mockBackfill }))
vi.mock('../lib/prisma.js', () => ({ default: { tag: 'prisma' } }))
vi.mock('../lib/logger.js', () => ({ createLogger: () => mockLog }))

const { backfillSourceSummariesAtBoot, BATCH_SIZE } = await import('./sourceSummaryBoot.js')

describe('backfillSourceSummariesAtBoot', () => {
  beforeEach(() => vi.clearAllMocks())

  it('fills the summaries owed in small batches and logs what it did', async () => {
    mockBackfill.mockResolvedValue({ found: 12, written: 11, unreadable: 1 })
    await backfillSourceSummariesAtBoot()
    expect(mockBackfill).toHaveBeenCalledWith({ tag: 'prisma' }, { batchSize: BATCH_SIZE })
    expect(BATCH_SIZE).toBeLessThanOrEqual(200)
    expect(mockLog.info).toHaveBeenCalledWith({ found: 12, written: 11, unreadable: 1 }, 'source summaries backfilled')
  })

  it('logs nothing at info when none is owed, as on every start after the first', async () => {
    mockBackfill.mockResolvedValue({ found: 0, written: 0, unreadable: 0 })
    await backfillSourceSummariesAtBoot()
    expect(mockLog.info).not.toHaveBeenCalled()
  })

  it('never throws: a failure is logged for the next start to retry', async () => {
    mockBackfill.mockRejectedValue(new Error('database unavailable'))
    await expect(backfillSourceSummariesAtBoot()).resolves.toBeUndefined()
    expect(mockLog.error).toHaveBeenCalledTimes(1)
  })
})
