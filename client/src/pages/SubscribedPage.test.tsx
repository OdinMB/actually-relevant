import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import SubscribedPage from './SubscribedPage'
import { inPrerenderer } from '../test/prerenderer'
import { SITE_NAME, SITE_URL } from '../config'

const mockConfirm = vi.fn()

vi.mock('../lib/api', () => ({
  publicApi: {
    confirmSubscription: (...args: unknown[]) => mockConfirm(...args),
  },
}))

const openSubscribe = vi.hoisted(() => vi.fn())
vi.mock('../components/SubscribeProvider', () => ({
  useSubscribe: () => ({ openSubscribe }),
}))

const CONFIRM_LINK = '/subscribed?token=abc&email=u%40example.com'

function renderAt(path: string) {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[path]}>
        <SubscribedPage />
      </MemoryRouter>
    </HelmetProvider>,
  )
}

/**
 * Waits until Helmet has written this state's head (its title), then returns the robots tag's content.
 * Helmet writes the title and the meta tags in one deferred update and leaves a title behind on
 * unmount, so the head is cleared before each test (beforeEach) and the title marks the update.
 */
async function robotsOnceHeadIs(title: string) {
  await waitFor(() => expect(document.title).toBe(title))
  return document.head.querySelector('meta[name="robots"]')?.getAttribute('content')
}

describe('SubscribedPage', () => {
  beforeEach(() => {
    mockConfirm.mockReset()
    openSubscribe.mockReset()
    document.title = ''
    document.head.querySelectorAll('meta[name="robots"]').forEach(tag => tag.remove())
  })

  it('shows a confirm button and confirms on click', async () => {
    mockConfirm.mockResolvedValue({ success: true })
    const user = userEvent.setup()

    renderAt('/subscribed?token=abc&email=u%40example.com')

    const button = screen.getByRole('button', { name: /confirm my subscription/i })
    await user.click(button)

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /welcome to the newsletter/i })).toBeInTheDocument()
    })
    expect(mockConfirm).toHaveBeenCalledWith({ token: 'abc', email: 'u@example.com' })
  })

  // The pressed confirm button goes with the confirmation step, so focus would otherwise drop to the page unannounced.
  it('moves focus to the welcome heading once the subscription is confirmed, so a screen reader announces it', async () => {
    mockConfirm.mockResolvedValue({ success: true })
    const user = userEvent.setup()

    renderAt('/subscribed?token=abc&email=u%40example.com')
    await user.click(screen.getByRole('button', { name: /confirm my subscription/i }))

    expect(await screen.findByRole('heading', { name: /welcome to the newsletter/i })).toHaveFocus()
  })

  it("tells a new subscriber where a friend can sign up: /newsletter, never this page's own address", async () => {
    mockConfirm.mockResolvedValue({ success: true })
    const user = userEvent.setup()

    renderAt(CONFIRM_LINK)
    expect(screen.queryByText(/know someone/i)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /confirm my subscription/i }))

    const address = `${SITE_URL.replace(/^https:\/\//, '')}/newsletter`
    const link = await screen.findByRole('link', { name: address })
    expect(link).toHaveAttribute('href', '/newsletter')
    const escaped = address.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
    expect(link.closest('p')).toHaveTextContent(new RegExp(`^Know someone who'd like it too\\? They can sign up at ${escaped}\\.$`))
    // The address bar still holds the token and the address: nothing on the page carries or copies them
    for (const each of screen.getAllByRole('link')) expect(each.getAttribute('href')).not.toMatch(/subscribed|token|email|abc|%40|@/)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('moves no focus when the page loads', () => {
    renderAt('/subscribed')

    expect(document.body).toHaveFocus()
  })

  it('shows the expired state when confirmation reports expired', async () => {
    mockConfirm.mockResolvedValue({ success: false, reason: 'expired' })
    const user = userEvent.setup()

    renderAt('/subscribed?token=abc&email=u%40example.com')
    await user.click(screen.getByRole('button', { name: /confirm my subscription/i }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /link expired/i })).toBeInTheDocument()
    })
  })

  it('shows the invalid state when confirmation reports invalid', async () => {
    mockConfirm.mockResolvedValue({ success: false, reason: 'invalid' })
    const user = userEvent.setup()

    renderAt('/subscribed?token=abc&email=u%40example.com')
    await user.click(screen.getByRole('button', { name: /confirm my subscription/i }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /invalid link/i })).toBeInTheDocument()
    })
  })

  it('stays retriable (not "Invalid Link") on a network error', async () => {
    mockConfirm.mockRejectedValue(new Error('network error'))
    const user = userEvent.setup()

    renderAt('/subscribed?token=abc&email=u%40example.com')
    await user.click(screen.getByRole('button', { name: /confirm my subscription/i }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/something went wrong/i)
    })
    // The confirm button remains so the user can retry; no misleading error page.
    expect(screen.getByRole('button', { name: /confirm my subscription/i })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /invalid link/i })).not.toBeInTheDocument()
  })

  it('renders the expired state from ?error=expired without confirming', () => {
    renderAt('/subscribed?error=expired')

    expect(screen.getByRole('heading', { name: /link expired/i })).toBeInTheDocument()
    expect(mockConfirm).not.toHaveBeenCalled()
  })

  it('renders the invalid state from ?error=invalid without confirming', () => {
    renderAt('/subscribed?error=invalid')

    expect(screen.getByRole('heading', { name: /invalid link/i })).toBeInTheDocument()
    expect(mockConfirm).not.toHaveBeenCalled()
  })

  it.each([
    ['an expired link, from the redirect', '/subscribed?error=expired', null, /link expired/i],
    ['an invalid link, from the redirect', '/subscribed?error=invalid', null, /invalid link/i],
    ['an expired link, from the confirm request', CONFIRM_LINK, 'expired', /link expired/i],
    ['an invalid link, from the confirm request', CONFIRM_LINK, 'invalid', /invalid link/i],
  ])('offers to subscribe again in the signup dialog, and the way home: %s', async (_case, path, reason, heading) => {
    const user = userEvent.setup()
    renderAt(path)
    if (reason) {
      mockConfirm.mockResolvedValue({ success: false, reason })
      await user.click(screen.getByRole('button', { name: /confirm my subscription/i }))
    }
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Subscribe again' }))

    expect(openSubscribe).toHaveBeenCalledTimes(1)
    expect(openSubscribe).toHaveBeenCalledWith({ source: 'subscribed_page' })
    expect(screen.getByRole('link', { name: /back to home/i })).toHaveAttribute('href', '/')
  })

  it('tells a reader on an invalid link that they are subscribed if they already confirmed, and points the others to their newest email first', () => {
    renderAt('/subscribed?error=invalid')

    const message = screen.getByText(/if you already confirmed your subscription, you're subscribed/i)
    expect(message).toHaveTextContent(/if not, use the link in your most recent confirmation email, or subscribe again to get a new one\./i)
    expect(message).not.toHaveTextContent(/already been used/i)
  })

  it.each([
    ['the plain page, as prerendered and on a direct visit', '/subscribed'],
    ['a link with a token but no address', '/subscribed?token=abc'],
    ['a link with an address but no token', '/subscribed?email=u%40example.com'],
  ])('claims nothing is confirmed without a token and an address: %s', (_case, path) => {
    renderAt(path)

    expect(screen.getByRole('heading', { level: 1, name: /confirm your subscription/i })).toBeInTheDocument()
    expect(screen.getByText('To finish subscribing to the weekly newsletter, open the link in your confirmation email.')).toBeInTheDocument()
    expect(screen.queryByText(/while this page loads/i)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /back to home/i })).toHaveAttribute('href', '/')
    expect(screen.queryByText(/confirmed/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /welcome to the newsletter/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /confirm my subscription/i })).not.toBeInTheDocument()
    expect(mockConfirm).not.toHaveBeenCalled()
  })

  it('prerenders a loading view with noindex: the HTML the confirmation link shows until the script runs', async () => {
    await inPrerenderer(async () => {
      renderAt('/subscribed')

      expect(screen.getByRole('heading', { level: 1, name: /confirm your subscription/i })).toBeInTheDocument()
      expect(screen.getByText("One moment while this page loads. If it doesn't change, open the link in your confirmation email again.")).toBeInTheDocument()
      expect(screen.queryByText(/confirmed/i)).not.toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: /welcome to the newsletter/i })).not.toBeInTheDocument()
      expect(await robotsOnceHeadIs(`Confirm Your Subscription - ${SITE_NAME}`)).toBe('noindex')
    })
  })

  it('shows the confirm button for a link with a token and an address whatever the prerender flag says', async () => {
    await inPrerenderer(async () => {
      renderAt('/subscribed?token=abc&email=u%40example.com')

      expect(screen.getByRole('button', { name: /confirm my subscription/i })).toBeInTheDocument()
      expect(screen.queryByText(/while this page loads/i)).not.toBeInTheDocument()
    })
  })

  it.each([
    ['the confirm step', '/subscribed?token=abc&email=u%40example.com', `Confirm Your Subscription - ${SITE_NAME}`],
    ['an expired link', '/subscribed?error=expired', `Link Expired - ${SITE_NAME}`],
    ['an invalid link', '/subscribed?error=invalid', `Invalid Link - ${SITE_NAME}`],
  ])('is noindex on %s', async (_case, path, title) => {
    renderAt(path)

    expect(await robotsOnceHeadIs(title)).toBe('noindex')
  })

  it('is noindex once confirmed', async () => {
    mockConfirm.mockResolvedValue({ success: true })
    const user = userEvent.setup()

    renderAt('/subscribed?token=abc&email=u%40example.com')
    await user.click(screen.getByRole('button', { name: /confirm my subscription/i }))

    expect(await robotsOnceHeadIs(`Welcome to the Newsletter - ${SITE_NAME}`)).toBe('noindex')
  })
})
