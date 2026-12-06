import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { beforeDeadline, DeadlineExceededError } from './deadline.js'

const never = () => new Promise<never>(() => {})

describe('beforeDeadline', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns the work itself without a deadline', () => {
    const work = Promise.resolve(1)
    expect(beforeDeadline(work, null)).toBe(work)
  })

  it("settles with the work's value or error when it finishes in time", async () => {
    await expect(beforeDeadline(Promise.resolve('done'), Date.now() + 500)).resolves.toBe('done')
    await expect(beforeDeadline(Promise.reject(new Error('db down')), Date.now() + 500)).rejects.toThrow('db down')
  })

  it('rejects with DeadlineExceededError once the deadline passes, not before', async () => {
    let settled: unknown = 'pending'
    const bounded = beforeDeadline(never(), Date.now() + 500).catch((err: unknown) => (settled = err))

    await vi.advanceTimersByTimeAsync(499)
    expect(settled).toBe('pending')
    await vi.advanceTimersByTimeAsync(1)
    await bounded
    expect(settled).toBeInstanceOf(DeadlineExceededError)
  })

  it('rejects at once for a deadline already passed', async () => {
    const rejected = expect(beforeDeadline(never(), Date.now() - 1)).rejects.toBeInstanceOf(DeadlineExceededError)
    await vi.advanceTimersByTimeAsync(0)
    await rejected
  })

  it('drops a late error of the work, so nothing goes unhandled', async () => {
    let fail: (err: Error) => void = () => {}
    const work = new Promise<never>((_, reject) => (fail = reject))
    const rejected = expect(beforeDeadline(work, Date.now() + 10)).rejects.toBeInstanceOf(DeadlineExceededError)
    await vi.advanceTimersByTimeAsync(10)
    await rejected
    fail(new Error('late'))
    await vi.advanceTimersByTimeAsync(0)
  })
})
