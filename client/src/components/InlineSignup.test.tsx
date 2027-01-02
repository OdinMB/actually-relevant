import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import InlineSignup from './InlineSignup'
import { siteStats } from '../lib/analytics'
import { ApiError } from '../lib/api'
import { stubIntersectionObserver } from '../test/intersectionObserver'

const mockApi = vi.hoisted(() => ({ getSubscribeToken: vi.fn(), subscribe: vi.fn() }))
vi.mock('../lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  publicApi: mockApi,
}))

function renderBlock() {
  return render(
    <MemoryRouter>
      <InlineSignup heading="One email a week" idPrefix="story-signup" source="story_inline" />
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

  it('leaves itself out while signups are paused', async () => {
    mockApi.getSubscribeToken.mockRejectedValue(new ApiError(503, 'Newsletter signups are paused.', 'SIGNUPS_PAUSED'))
    const { container } = renderBlock()
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })

  it("keeps the form's height whatever the token answers, the edition choice's place kept when it isn't offered", async () => {
    mockApi.getSubscribeToken.mockResolvedValue({ token: 'form-token' })
    const { container } = renderBlock()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Subscribe' })).toBeEnabled())
    expect(container.querySelector('[data-edition-placeholder]')).not.toBeNull()
  })

  it('announces "Check your email" as a heading under its own', async () => {
    mockApi.subscribe.mockResolvedValue({ success: true, message: 'ok' })
    const user = userEvent.setup()
    renderBlock()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Subscribe' })).toBeEnabled())
    await user.type(screen.getByRole('textbox', { name: 'Email address' }), 'hello@example.com')
    await user.click(screen.getByRole('button', { name: 'Subscribe' }))
    const region = screen.getByRole('region', { name: 'One email a week' })
    expect(await within(region).findByRole('heading', { level: 3, name: 'Check your email' })).toBeInTheDocument()
  })

  it('counts an accepted signup under the surface it is given', async () => {
    const countEvent = vi.spyOn(siteStats, 'event')
    mockApi.subscribe.mockResolvedValue({ success: true, message: 'ok' })
    const user = userEvent.setup()
    renderBlock()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Subscribe' })).toBeEnabled())
    await user.type(screen.getByRole('textbox', { name: 'Email address' }), 'hello@example.com')
    await user.click(screen.getByRole('button', { name: 'Subscribe' }))
    await waitFor(() => expect(countEvent).toHaveBeenCalledWith('Newsletter sign-up', { place: 'story_inline' }))
  })

  it('mounts the form at once where the browser has no IntersectionObserver', async () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    renderBlock()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Subscribe' })).toBeEnabled())
    expect(mockApi.getSubscribeToken).toHaveBeenCalledTimes(1)
  })
})
