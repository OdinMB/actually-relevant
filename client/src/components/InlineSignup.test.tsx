import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import InlineSignup from './InlineSignup'

const mockApi = vi.hoisted(() => ({ getSubscribeToken: vi.fn(), subscribe: vi.fn() }))
vi.mock('../lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  publicApi: mockApi,
}))

/** A stand-in IntersectionObserver whose callback the test calls, as the browser would on scrolling. */
function stubIntersectionObserver() {
  const observers: { callback: IntersectionObserverCallback; options?: IntersectionObserverInit; disconnected: boolean }[] = []
  class FakeObserver {
    private entry: (typeof observers)[number]
    constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      this.entry = { callback, options, disconnected: false }
      observers.push(this.entry)
    }
    observe() {}
    unobserve() {}
    disconnect() {
      this.entry.disconnected = true
    }
    takeRecords() {
      return []
    }
  }
  vi.stubGlobal('IntersectionObserver', FakeObserver)
  const scrollNear = (isIntersecting: boolean) =>
    act(() => {
      for (const observer of observers) {
        observer.callback([{ isIntersecting } as IntersectionObserverEntry], observer as unknown as IntersectionObserver)
      }
    })
  return { observers, scrollNear }
}

function renderBlock() {
  return render(
    <MemoryRouter>
      <InlineSignup heading="One email a week" idPrefix="story-signup" />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mockApi.getSubscribeToken.mockResolvedValue({ token: 'form-token', editionChoice: true })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('InlineSignup', () => {
  it('is a region named by its heading, holding the signup form with the edition choice', async () => {
    renderBlock()
    const region = screen.getByRole('region', { name: 'One email a week' })
    expect(within(region).getByRole('textbox', { name: 'Email address' })).toBeInTheDocument()
    await waitFor(() => expect(within(region).getByRole('group', { name: 'Which edition?' })).toBeInTheDocument())
    expect(region.closest('[data-ai-generated]')).toBeNull()
  })

  it('requests no form token until the block comes near the screen, then mounts the form once', async () => {
    const { observers, scrollNear } = stubIntersectionObserver()
    renderBlock()
    await act(async () => {})

    expect(mockApi.getSubscribeToken).not.toHaveBeenCalled()
    expect(screen.queryByRole('textbox', { name: 'Email address' })).toBeNull()
    // It starts loading well before the reader reaches it
    expect(observers[0]?.options?.rootMargin).toMatch(/^\d+px/)

    scrollNear(false)
    await act(async () => {})
    expect(mockApi.getSubscribeToken).not.toHaveBeenCalled()

    scrollNear(true)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Subscribe' })).toBeEnabled())
    expect(mockApi.getSubscribeToken).toHaveBeenCalledTimes(1)
    expect(observers[0]?.disconnected).toBe(true)
  })

  it('mounts the form at once where the browser has no IntersectionObserver', async () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    renderBlock()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Subscribe' })).toBeEnabled())
    expect(mockApi.getSubscribeToken).toHaveBeenCalledTimes(1)
  })
})
