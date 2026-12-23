import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { REANNOUNCE_DELAY_MS, useCopyWithStatus } from './useCopyWithStatus'

const OPTIONS = { copied: 'Copied', failed: 'Could not copy. Please copy the address from your browser.', copiedVisibleMs: 2000 }

function withClipboard(writeText: (text: string) => Promise<void>) {
  const fn = vi.fn(writeText)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: fn }, configurable: true })
  return fn
}

describe('useCopyWithStatus', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    Reflect.deleteProperty(navigator, 'clipboard')
  })

  it("copies the text, says the caller's words a moment later, and empties the region after the time it is given", async () => {
    const writeText = withClipboard(() => Promise.resolve())
    const { result } = renderHook(() => useCopyWithStatus(OPTIONS))
    expect(result.current.message).toBe('')

    await act(() => result.current.copy('https://example.org/a'))
    expect(writeText).toHaveBeenCalledWith('https://example.org/a')
    expect(result.current.message).toBe('')

    act(() => vi.advanceTimersByTime(REANNOUNCE_DELAY_MS))
    expect([result.current.status, result.current.message]).toEqual(['copied', 'Copied'])

    act(() => vi.advanceTimersByTime(OPTIONS.copiedVisibleMs - 1))
    expect(result.current.message).toBe('Copied')
    act(() => vi.advanceTimersByTime(1))
    expect([result.current.status, result.current.message]).toEqual(['idle', ''])
  })

  // A screen reader announces the status only when its text changes, so a repeat must change it too
  it('empties the region before showing the same result again', async () => {
    withClipboard(() => Promise.resolve())
    const { result } = renderHook(() => useCopyWithStatus(OPTIONS))
    await act(() => result.current.copy('x'))
    act(() => vi.advanceTimersByTime(REANNOUNCE_DELAY_MS))
    expect(result.current.message).toBe('Copied')

    await act(() => result.current.copy('x'))
    expect(result.current.message).toBe('')
    act(() => vi.advanceTimersByTime(REANNOUNCE_DELAY_MS))
    expect(result.current.message).toBe('Copied')
  })

  it.each([
    ['refuses to copy', () => withClipboard(() => Promise.reject(new Error('NotAllowedError')))],
    ['has no clipboard', () => Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })],
  ])('keeps the failure words when the browser %s', async (_case, setUp) => {
    setUp()
    const { result } = renderHook(() => useCopyWithStatus(OPTIONS))
    await act(() => result.current.copy('x'))
    act(() => vi.advanceTimersByTime(REANNOUNCE_DELAY_MS))
    expect([result.current.status, result.current.message]).toEqual(['failed', OPTIONS.failed])

    act(() => vi.advanceTimersByTime(60_000))
    expect(result.current.message).toBe(OPTIONS.failed)
  })

  it('leaves no timer running after unmount', async () => {
    withClipboard(() => Promise.resolve())
    const { result, unmount } = renderHook(() => useCopyWithStatus(OPTIONS))
    await act(() => result.current.copy('x'))

    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
