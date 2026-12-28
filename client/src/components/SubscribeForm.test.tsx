import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import SubscribeForm from './SubscribeForm'
import { ApiError } from '../lib/api'
import { NEWSLETTER_PROMISE, SITE_NAME } from '../config'
import type { TurnstileRenderOptions } from '../lib/turnstile'
import { fieldBorderProblems, fieldFocusProblems } from '../test/classes'
import { setPrerendering } from '../test/prerenderer'
import { PositivityProvider } from '../contexts/PositivityContext'

const mockSubscribe = vi.fn()
const mockGetToken = vi.fn()

vi.mock('../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../lib/api')>('../lib/api')
  return {
    ApiError: actual.ApiError,
    publicApi: {
      subscribe: (...args: unknown[]) => mockSubscribe(...args),
      getSubscribeToken: (...args: unknown[]) => mockGetToken(...args),
    },
  }
})

vi.mock('../config', async importOriginal => ({
  ...(await importOriginal<typeof import('../config')>()),
  BRAND: { claim: 'News that matters to humanity.', claimSupport: 'Curated with care by AI.', upliftingEdition: 'Actually Uplifting' },
}))

// Cloudflare's script is never fetched in tests: a stand-in API is installed when the
// injected <script> tag is made to fire `load`.
function stubTurnstile() {
  const rendered: TurnstileRenderOptions[] = []
  const api = {
    render: vi.fn((_el: HTMLElement, options: TurnstileRenderOptions) => {
      rendered.push(options)
      return `widget-${rendered.length}`
    }),
    execute: vi.fn(),
    remove: vi.fn(),
  }
  return { api, rendered }
}
const scriptTags = () => document.head.querySelectorAll('script[src*="challenges.cloudflare.com/turnstile"]')
function finishScriptLoad(api: ReturnType<typeof stubTurnstile>['api']) {
  window.turnstile = api
  scriptTags()[0]!.dispatchEvent(new Event('load'))
}

const pausedError = () => new ApiError(503, 'Newsletter signups are paused.', 'SIGNUPS_PAUSED')
// The bodies the server's rate limiters answer with (server/src/routes/public/subscribe.ts, middleware/rateLimit.ts).
const signupLimitError = () => new ApiError(429, 'Too many subscription attempts. Please try again later.')
const requestLimitError = () => new ApiError(429, 'Too many requests. Please try again later.')

const UNREACHABLE_NOTE = "The signup form can't load right now. Please reload the page or try again later."
const REQUEST_LIMIT_NOTE = "Too many requests from this network right now, so the signup form can't load. Please try again in a few minutes."
const RATE_LIMIT_ERROR = 'Too many requests from this network right now. Please try again in a few minutes, or tomorrow if this keeps happening.'

/** Render and wait until the form token has loaded (submit is disabled until then). */
async function renderReady() {
  render(<SubscribeForm idPrefix="test" />)
  await waitFor(() => expect(screen.getByRole('button', { name: /subscribe/i })).toBeEnabled())
}

describe('SubscribeForm', () => {
  beforeEach(() => {
    mockSubscribe.mockReset()
    mockGetToken.mockReset()
    mockGetToken.mockResolvedValue({ token: 'test-token' })
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '')
    delete window.turnstile
    scriptTags().forEach(s => s.remove())
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    delete window.turnstile
  })

  it('has an email field and no first-name field', async () => {
    render(<SubscribeForm idPrefix="test" />)

    expect(screen.getByPlaceholderText('you@example.com')).toBeInTheDocument()
    expect(screen.getAllByRole('textbox')).toHaveLength(1) // the honeypot is aria-hidden
    await waitFor(() => expect(screen.getByRole('button', { name: /subscribe/i })).toBeEnabled())
  })

  it('rings the email field on focus in a brand shade that reaches 3:1 against white', async () => {
    await renderReady()
    expect(fieldFocusProblems(screen.getByRole('textbox', { name: 'Email address' }))).toEqual([])
  })

  it('outlines the email field at rest in a grey that reaches 3:1 against the page and its fill', async () => {
    await renderReady()
    expect(fieldBorderProblems(screen.getByRole('textbox', { name: 'Email address' }))).toEqual([])
  })

  it('reads "Loading..." on the disabled button until the form token has loaded, without a message meanwhile', async () => {
    let deliver!: (value: { token: string }) => void
    mockGetToken.mockReturnValue(new Promise(resolve => (deliver = resolve)))
    render(<SubscribeForm idPrefix="test" />)

    expect(screen.getByRole('button', { name: 'Loading...' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: /subscribe/i })).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()

    await act(async () => deliver({ token: 'test-token' }))
    expect(screen.getByRole('button', { name: /^subscribe$/i })).toBeEnabled()
  })

  it('retries the token fetch once and submits the retried token', async () => {
    mockGetToken.mockReset()
    mockGetToken.mockRejectedValueOnce(new Error('network blip')).mockResolvedValueOnce({ token: 'retry-token' })
    mockSubscribe.mockResolvedValue({ success: true, message: 'ok' })
    const user = userEvent.setup()

    await renderReady()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    await user.type(screen.getByPlaceholderText('you@example.com'), 'test@example.com')
    await user.click(screen.getByRole('button', { name: /subscribe/i }))

    await waitFor(() => {
      expect(mockSubscribe).toHaveBeenCalledWith(expect.objectContaining({ formToken: 'retry-token' }))
    })
  })

  describe('when both token attempts fail', () => {
    /** Render with an API that refuses every token request, and wait until both attempts have settled. */
    async function renderUnreachable(error: () => unknown = () => new Error('API down')) {
      mockGetToken.mockReset()
      mockGetToken.mockImplementation(() => Promise.reject(error()))
      render(<SubscribeForm idPrefix="test" />)
      await waitFor(() => expect(mockGetToken).toHaveBeenCalledTimes(2))
      await act(() => new Promise(resolve => setTimeout(resolve, 0)))
    }

    afterEach(() => {
      setPrerendering(false)
    })

    it('says calmly that the form cannot load, announced and describing the email field', async () => {
      await renderUnreachable()

      const status = screen.getByRole('status')
      expect(status).toHaveTextContent(UNREACHABLE_NOTE)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: /subscribe/i })).toBeDisabled()
      const email = screen.getByRole('textbox', { name: /email/i })
      expect(email.getAttribute('aria-describedby')?.split(' ')[0]).toBe('test-unavailable')
      expect(email).toHaveAccessibleDescription(/^The signup form can.t load right now/)
    })

    it('says the network has sent too many requests when the token request is rate-limited', async () => {
      await renderUnreachable(requestLimitError)

      expect(screen.getByRole('status')).toHaveTextContent(REQUEST_LIMIT_NOTE)
      expect(screen.getByRole('textbox', { name: /email/i })).toHaveAccessibleDescription(new RegExp(`^${REQUEST_LIMIT_NOTE}`))
      expect(screen.getByRole('button', { name: /subscribe/i })).toBeDisabled()
    })

    it('says nothing while prerendering, so the static HTML never carries the message', async () => {
      setPrerendering(true)
      await renderUnreachable()

      expect(screen.getByRole('status')).toBeEmptyDOMElement()
      expect(screen.getByRole('textbox', { name: /email/i }).getAttribute('aria-describedby') ?? '').not.toContain('test-unavailable')
    })
  })

  describe('when the API says signups are paused', () => {
    it('shows the paused notice instead of the form, asking only once', async () => {
      mockGetToken.mockRejectedValue(pausedError())
      render(<SubscribeForm idPrefix="test" />)

      await waitFor(() => expect(screen.getByText(/signups are paused/i)).toBeInTheDocument())
      expect(screen.queryByPlaceholderText('you@example.com')).not.toBeInTheDocument()
      expect(mockGetToken).toHaveBeenCalledTimes(1)
    })

    it('renders the close action when onSuccess is provided', async () => {
      mockGetToken.mockRejectedValue(pausedError())
      render(<SubscribeForm idPrefix="test" onSuccess={vi.fn()} />)

      await waitFor(() => expect(screen.getByRole('button', { name: /got it/i })).toBeInTheDocument())
    })

    it('switches to the paused notice when the signup itself is refused as paused', async () => {
      mockSubscribe.mockRejectedValue(pausedError())
      const user = userEvent.setup()

      await renderReady()
      await user.type(screen.getByPlaceholderText('you@example.com'), 'test@example.com')
      await user.click(screen.getByRole('button', { name: /subscribe/i }))

      await waitFor(() => expect(screen.getByText(/signups are paused/i)).toBeInTheDocument())
    })
  })

  it('submits the email and form token, never a first name, and shows success', async () => {
    mockSubscribe.mockResolvedValue({ success: true, message: 'ok' })
    const user = userEvent.setup()

    await renderReady()
    await user.type(screen.getByPlaceholderText('you@example.com'), 'hello@example.com')
    await user.click(screen.getByRole('button', { name: /subscribe/i }))

    await waitFor(() => {
      expect(screen.getByText(/check your email/i)).toBeInTheDocument()
    })
    expect(mockSubscribe).toHaveBeenCalledWith({ email: 'hello@example.com', formToken: 'test-token' })
  })

  // The server answers alike when it sends nothing (already subscribed, a link sent recently), so the words must hold then too.
  it('says on success that no email comes to a subscribed address or soon after a recent signup, that it can take hours, and to check spam', async () => {
    mockSubscribe.mockResolvedValue({ success: true, message: 'Check your email to confirm your subscription.' })
    const user = userEvent.setup()

    await renderReady()
    await user.type(screen.getByPlaceholderText('you@example.com'), 'hello@example.com')
    await user.click(screen.getByRole('button', { name: /subscribe/i }))

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Check your email' })).toBeInTheDocument())
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent(
      "A confirmation link is on its way to hello@example.com, unless you're already subscribed. Click the link to start receiving our weekly newsletter.",
    )
    expect(status).toHaveTextContent(
      "It usually arrives within minutes, but at busy times it can take a few hours. If you can't find it, please check your spam folder. Signed up recently? We don't send a second link that soon, so use the earlier one.",
    )
  })

  // The pressed Subscribe button goes with the form, so focus would otherwise drop to the page unannounced.
  it('moves focus to the "Check your email" heading on success, as on /newsletter, so a screen reader announces it', async () => {
    mockSubscribe.mockResolvedValue({ success: true, message: 'ok' })
    const user = userEvent.setup()
    render(<SubscribeForm idPrefix="test" hideHeading />)
    await waitFor(() => expect(screen.getByRole('button', { name: /subscribe/i })).toBeEnabled())

    await user.type(screen.getByPlaceholderText('you@example.com'), 'hello@example.com')
    await user.click(screen.getByRole('button', { name: /subscribe/i }))

    expect(await screen.findByRole('heading', { name: 'Check your email' })).toHaveFocus()
  })

  // The signup POST sits behind the public API's request limit as well as its own per-minute and daily limits.
  it.each([
    ['a signup limit', signupLimitError],
    ['the public request limit', requestLimitError],
  ])('says the network has sent too many requests, naming no limit, when the signup is refused by %s', async (_limit, error) => {
    mockSubscribe.mockRejectedValue(error())
    const user = userEvent.setup()

    await renderReady()
    await user.type(screen.getByPlaceholderText('you@example.com'), 'test@example.com')
    await user.click(screen.getByRole('button', { name: /subscribe/i }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(RATE_LIMIT_ERROR))
    expect(screen.getByRole('alert')).not.toHaveTextContent('Something went wrong')
    expect(screen.getByRole('textbox', { name: /email/i })).toHaveAccessibleDescription(new RegExp(`^${RATE_LIMIT_ERROR}`))
    expect(screen.getByRole('button', { name: /^subscribe$/i })).toBeEnabled()
  })

  describe('with Turnstile configured', () => {
    beforeEach(() => {
      vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'site-key')
    })

    it('requests nothing from Cloudflare on render, focus or typing', async () => {
      const user = userEvent.setup()
      await renderReady()

      await user.click(screen.getByPlaceholderText('you@example.com'))
      await user.type(screen.getByPlaceholderText('you@example.com'), 'hello@example.com')

      expect(scriptTags()).toHaveLength(0)
    })

    it('loads Turnstile on submit, runs the challenge and posts its token', async () => {
      mockSubscribe.mockResolvedValue({ success: true, message: 'ok' })
      const { api, rendered } = stubTurnstile()
      const user = userEvent.setup()
      await renderReady()

      await user.type(screen.getByPlaceholderText('you@example.com'), 'hello@example.com')
      await user.click(screen.getByRole('button', { name: /^subscribe$/i }))

      expect(scriptTags()).toHaveLength(1)
      expect(screen.getByRole('button', { name: /verifying/i })).toBeDisabled()
      expect(mockSubscribe).not.toHaveBeenCalled()

      finishScriptLoad(api)
      await waitFor(() => expect(api.execute).toHaveBeenCalled())
      rendered[0]!.callback('ts-token')

      await waitFor(() => {
        expect(mockSubscribe).toHaveBeenCalledWith({
          email: 'hello@example.com',
          formToken: 'test-token',
          turnstileToken: 'ts-token',
        })
      })
    })

    it('loads nothing and posts nothing when the address is malformed', async () => {
      const user = userEvent.setup()
      await renderReady()

      // Passes the browser's type="email" check, but has no domain suffix.
      await user.type(screen.getByPlaceholderText('you@example.com'), 'hello@example')
      await user.click(screen.getByRole('button', { name: /^subscribe$/i }))

      expect(screen.getByRole('alert')).toBeInTheDocument()
      expect(scriptTags()).toHaveLength(0)
      expect(mockSubscribe).not.toHaveBeenCalled()
    })

    it('shows the human-check error when the script fails to load, and lets the visitor retry', async () => {
      const user = userEvent.setup()
      await renderReady()

      await user.type(screen.getByPlaceholderText('you@example.com'), 'hello@example.com')
      await user.click(screen.getByRole('button', { name: /^subscribe$/i }))
      scriptTags()[0]!.dispatchEvent(new Event('error'))

      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/human check/i))
      expect(mockSubscribe).not.toHaveBeenCalled()

      const button = screen.getByRole('button', { name: /^subscribe$/i })
      expect(button).toBeEnabled()
      await user.click(button)
      expect(scriptTags()).toHaveLength(1)
      // Settle the second load so it does not leak into the next test.
      scriptTags()[0]!.dispatchEvent(new Event('error'))
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/human check/i))
    })

    it('shows the human-check error when the challenge fails', async () => {
      const { api, rendered } = stubTurnstile()
      window.turnstile = api
      const user = userEvent.setup()
      await renderReady()

      await user.type(screen.getByPlaceholderText('you@example.com'), 'hello@example.com')
      await user.click(screen.getByRole('button', { name: /^subscribe$/i }))
      await waitFor(() => expect(rendered).toHaveLength(1))
      rendered[0]!['error-callback']()

      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/human check/i))
      expect(mockSubscribe).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: /^subscribe$/i })).toBeEnabled()
    })

    it('removes a pending widget on unmount', async () => {
      const { api, rendered } = stubTurnstile()
      window.turnstile = api
      const user = userEvent.setup()
      const { unmount } = render(<SubscribeForm idPrefix="test" />)
      await waitFor(() => expect(screen.getByRole('button', { name: /subscribe/i })).toBeEnabled())

      await user.type(screen.getByPlaceholderText('you@example.com'), 'hello@example.com')
      await user.click(screen.getByRole('button', { name: /^subscribe$/i }))
      await waitFor(() => expect(rendered).toHaveLength(1))

      unmount()
      expect(api.remove).toHaveBeenCalledWith('widget-1')
    })
  })

  describe('signup source', () => {
    afterEach(() => {
      delete (window as Window & { sa_event?: unknown }).sa_event
    })

    async function submitWith(result: { success: boolean; message: string }, source?: 'story_end') {
      const saEvent = vi.fn()
      ;(window as Window & { sa_event?: unknown }).sa_event = saEvent
      mockSubscribe.mockResolvedValue(result)
      const user = userEvent.setup()
      render(<SubscribeForm idPrefix="test" {...(source ? { source } : {})} />)
      await waitFor(() => expect(screen.getByRole('button', { name: /subscribe/i })).toBeEnabled())
      await user.type(screen.getByPlaceholderText('you@example.com'), 'hello@example.com')
      await user.click(screen.getByRole('button', { name: /subscribe/i }))
      return saEvent
    }

    it('counts an accepted signup as an event naming only its surface, nothing of the address', async () => {
      const saEvent = await submitWith({ success: true, message: 'ok' }, 'story_end')

      await screen.findByRole('heading', { name: 'Check your email' })
      expect(saEvent).toHaveBeenCalledTimes(1)
      expect(saEvent).toHaveBeenCalledWith('newsletter_signup_story_end')
    })

    it('counts a form with no surface named as "other"', async () => {
      const saEvent = await submitWith({ success: true, message: 'ok' })

      await screen.findByRole('heading', { name: 'Check your email' })
      expect(saEvent).toHaveBeenCalledWith('newsletter_signup_other')
    })

    it('counts nothing when the signup is refused', async () => {
      const saEvent = await submitWith({ success: false, message: 'Invalid email address' }, 'story_end')

      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Invalid email address'))
      expect(saEvent).not.toHaveBeenCalled()
    })
  })

  it('shows error message on failure', async () => {
    mockSubscribe.mockResolvedValue({ success: false, message: 'Invalid email address' })
    const user = userEvent.setup()

    await renderReady()
    await user.type(screen.getByPlaceholderText('you@example.com'), 'bad@example.com')
    await user.click(screen.getByRole('button', { name: /subscribe/i }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid email address')
    })
  })

  it('shows generic error on network failure', async () => {
    mockSubscribe.mockRejectedValue(new Error('Network error'))
    const user = userEvent.setup()

    await renderReady()
    await user.type(screen.getByPlaceholderText('you@example.com'), 'test@example.com')
    await user.click(screen.getByRole('button', { name: /subscribe/i }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong')
    })
  })

  it('renders Done button when onSuccess is provided', async () => {
    mockSubscribe.mockResolvedValue({ success: true, message: 'ok' })
    const onSuccess = vi.fn()
    const user = userEvent.setup()

    render(<SubscribeForm idPrefix="test" onSuccess={onSuccess} />)
    await waitFor(() => expect(screen.getByRole('button', { name: /subscribe/i })).toBeEnabled())

    await user.type(screen.getByPlaceholderText('you@example.com'), 'test@example.com')
    await user.click(screen.getByRole('button', { name: /subscribe/i }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /done/i })).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: /done/i }))
    expect(onSuccess).toHaveBeenCalled()
  })

  it('hides heading when hideHeading is true', async () => {
    render(<SubscribeForm idPrefix="test" hideHeading />)
    await waitFor(() => expect(screen.getByRole('button', { name: /subscribe/i })).toBeEnabled())

    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
  })

  it('shows heading by default', async () => {
    render(<SubscribeForm idPrefix="test" />)
    await waitFor(() => expect(screen.getByRole('button', { name: /subscribe/i })).toBeEnabled())

    expect(screen.getByRole('heading')).toBeInTheDocument()
  })

  it('disables submit button while loading', async () => {
    mockSubscribe.mockReturnValue(new Promise(() => {})) // never resolves
    const user = userEvent.setup()

    await renderReady()
    await user.type(screen.getByPlaceholderText('you@example.com'), 'test@example.com')
    await user.click(screen.getByRole('button', { name: /subscribe/i }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /subscribing/i })).toBeDisabled()
    })
  })

  describe('the edition choice', () => {
    // By label text: jsdom puts a space before the colon in the accessible name, which browsers don't
    const fullOption = () => screen.getByLabelText(`${SITE_NAME}: the full picture`)
    const upliftingOption = () => screen.getByLabelText('Actually Uplifting: only uplifting news')

    async function renderAt(path: string) {
      render(
        <MemoryRouter initialEntries={[path]}>
          <PositivityProvider>
            <SubscribeForm idPrefix="test" />
          </PositivityProvider>
        </MemoryRouter>,
      )
      await waitFor(() => expect(screen.getByRole('button', { name: /subscribe/i })).toBeEnabled())
    }

    afterEach(() => localStorage.clear())

    it('is not offered, and no edition is posted, while the server keeps the editions closed', async () => {
      mockSubscribe.mockResolvedValue({ success: true, message: 'ok' })
      const user = userEvent.setup()
      await renderAt('/?mix=uplifting')

      expect(screen.queryByRole('group', { name: 'Which edition?' })).not.toBeInTheDocument()
      await user.type(screen.getByPlaceholderText('you@example.com'), 'hello@example.com')
      await user.click(screen.getByRole('button', { name: /subscribe/i }))
      await waitFor(() => expect(mockSubscribe).toHaveBeenCalledWith({ email: 'hello@example.com', formToken: 'test-token' }))
    })

    it('preselects the full edition on the main site, and posts the one the reader picks', async () => {
      mockGetToken.mockResolvedValue({ token: 'test-token', editionChoice: true })
      mockSubscribe.mockResolvedValue({ success: true, message: 'ok' })
      const user = userEvent.setup()
      await renderAt('/')

      expect(screen.getByRole('group', { name: 'Which edition?' })).toBeInTheDocument()
      expect(fullOption()).toBeChecked()
      await user.click(upliftingOption())
      await user.type(screen.getByPlaceholderText('you@example.com'), 'hello@example.com')
      await user.click(screen.getByRole('button', { name: /subscribe/i }))
      await waitFor(() => expect(mockSubscribe).toHaveBeenCalledWith({ email: 'hello@example.com', formToken: 'test-token', edition: 'uplifting' }))
    })

    it('preselects Actually Uplifting inside that edition, under the email field and above the promise line', async () => {
      mockGetToken.mockResolvedValue({ token: 'test-token', editionChoice: true })
      mockSubscribe.mockResolvedValue({ success: true, message: 'ok' })
      const user = userEvent.setup()
      await renderAt('/uplifting')

      expect(upliftingOption()).toBeChecked()
      const email = screen.getByPlaceholderText('you@example.com')
      const group = screen.getByRole('group', { name: 'Which edition?' })
      expect(email.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(group.compareDocumentPosition(screen.getByText(NEWSLETTER_PROMISE)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      await user.type(email, 'hello@example.com')
      await user.click(screen.getByRole('button', { name: /subscribe/i }))
      await waitFor(() => expect(mockSubscribe).toHaveBeenCalledWith(expect.objectContaining({ edition: 'uplifting' })))
    })

    it.each([
      ['Actually Uplifting on the main site', '/', 'uplifting' as const],
      ['the full edition inside Actually Uplifting', '/uplifting', 'full' as const],
    ])('preselects the edition the page names over where the dial is: %s', async (_, path, edition) => {
      mockGetToken.mockResolvedValue({ token: 'test-token', editionChoice: true })
      mockSubscribe.mockResolvedValue({ success: true, message: 'ok' })
      const user = userEvent.setup()
      render(
        <MemoryRouter initialEntries={[path]}>
          <PositivityProvider>
            <SubscribeForm idPrefix="test" edition={edition} />
          </PositivityProvider>
        </MemoryRouter>,
      )
      await waitFor(() => expect(screen.getByRole('button', { name: /subscribe/i })).toBeEnabled())

      expect((edition === 'uplifting' ? upliftingOption : fullOption)()).toBeChecked()
      await user.type(screen.getByPlaceholderText('you@example.com'), 'hello@example.com')
      await user.click(screen.getByRole('button', { name: /subscribe/i }))
      await waitFor(() => expect(mockSubscribe).toHaveBeenCalledWith(expect.objectContaining({ edition })))
    })
  })

  describe("inside a page's content", () => {
    const reserved = (container: HTMLElement) => container.querySelector('[data-edition-placeholder]')

    it.each([
      ['the full form asked to', { reserveEditionRow: true }],
      ['the compact form', { compact: true }],
    ])("keeps the edition choice's place whenever it isn't offered: %s", async (_, props) => {
      let deliver!: (value: { token: string; editionChoice?: boolean }) => void
      mockGetToken.mockReturnValue(new Promise(resolve => (deliver = resolve)))
      const { container, unmount } = render(<SubscribeForm idPrefix="test" {...props} />)
      expect(reserved(container)).not.toBeNull()

      await act(async () => deliver({ token: 'test-token' }))
      expect(screen.getByRole('button', { name: /^subscribe$/i })).toBeEnabled()
      expect(reserved(container)).not.toBeNull()
      unmount()

      mockGetToken.mockResolvedValue({ token: 'test-token', editionChoice: true })
      const offered = render(<SubscribeForm idPrefix="test" {...props} />)
      expect(await screen.findByRole('group', { name: 'Which edition?' })).toBeInTheDocument()
      expect(reserved(offered.container)).toBeNull()
    })

    it("keeps no place in the dialog's and /newsletter's form", async () => {
      const { container } = render(<SubscribeForm idPrefix="test" />)
      expect(reserved(container)).toBeNull()
      await waitFor(() => expect(screen.getByRole('button', { name: /subscribe/i })).toBeEnabled())
      expect(reserved(container)).toBeNull()
    })

    it.each([
      ['one edition', { token: 'test-token' }, 'one-edition'],
      ['the editions', { token: 'test-token', editionChoice: true }, 'editions'],
    ] as const)('reports what the token offers: %s', async (_, answer, offer) => {
      mockGetToken.mockResolvedValue(answer)
      const onOffer = vi.fn()
      render(<SubscribeForm idPrefix="test" onOffer={onOffer} />)
      expect(onOffer).toHaveBeenLastCalledWith('checking')
      await waitFor(() => expect(onOffer).toHaveBeenLastCalledWith(offer))
    })

    it('reports paused when the token is refused as paused, but not when only the signup is', async () => {
      mockGetToken.mockRejectedValue(pausedError())
      const onOffer = vi.fn()
      const { unmount } = render(<SubscribeForm idPrefix="test" onOffer={onOffer} />)
      await waitFor(() => expect(onOffer).toHaveBeenLastCalledWith('paused'))
      unmount()

      mockGetToken.mockResolvedValue({ token: 'test-token' })
      mockSubscribe.mockRejectedValue(pausedError())
      const user = userEvent.setup()
      const atSubmit = vi.fn()
      render(<SubscribeForm idPrefix="test" onOffer={atSubmit} />)
      await waitFor(() => expect(screen.getByRole('button', { name: /subscribe/i })).toBeEnabled())
      await user.type(screen.getByPlaceholderText('you@example.com'), 'hello@example.com')
      await user.click(screen.getByRole('button', { name: /subscribe/i }))
      await waitFor(() => expect(screen.getByText(/signups are paused/i)).toBeInTheDocument())
      expect(atSubmit).not.toHaveBeenCalledWith('paused')
    })

    it('words its notices as level-3 headings under the box’s own heading when asked', async () => {
      mockGetToken.mockRejectedValue(pausedError())
      const { unmount } = render(<SubscribeForm idPrefix="test" hideHeading statusHeadingLevel="h3" />)
      expect(await screen.findByRole('heading', { level: 3, name: /signups are paused/i })).toBeInTheDocument()
      unmount()

      mockGetToken.mockResolvedValue({ token: 'test-token' })
      mockSubscribe.mockResolvedValue({ success: true, message: 'ok' })
      const user = userEvent.setup()
      render(<SubscribeForm idPrefix="test" hideHeading statusHeadingLevel="h3" />)
      await waitFor(() => expect(screen.getByRole('button', { name: /subscribe/i })).toBeEnabled())
      await user.type(screen.getByPlaceholderText('you@example.com'), 'hello@example.com')
      await user.click(screen.getByRole('button', { name: /subscribe/i }))
      expect(await screen.findByRole('heading', { level: 3, name: 'Check your email' })).toHaveFocus()
    })
  })

  describe('when the form stays open a long time', () => {
    // The server drops a token older than 30 minutes or younger than 1.5 s and still answers
    // success, so no email would come (config.subscribe.formTokenMaxAgeMs, minFormFillMs).
    const MINUTE = 60 * 1000
    const SERVER_MIN_AGE_MS = 1500

    let visibility: DocumentVisibilityState

    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      visibility = 'visible'
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
    })

    afterEach(() => {
      vi.useRealTimers()
      Reflect.deleteProperty(document, 'visibilityState')
    })

    /** Answers the token requests in turn, noting the (fake) time each token was issued. */
    function issueTokens(...tokens: string[]) {
      const issuedAt: Record<string, number> = {}
      mockGetToken.mockReset()
      for (const token of tokens) {
        mockGetToken.mockImplementationOnce(async () => {
          issuedAt[token] = Date.now()
          return { token }
        })
      }
      return issuedAt
    }

    /** Accepts every signup, noting the (fake) time each was posted. */
    function recordPosts() {
      const postedAt: number[] = []
      mockSubscribe.mockImplementation(async () => {
        postedAt.push(Date.now())
        return { success: true, message: 'ok' }
      })
      return postedAt
    }

    async function wait(ms: number) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms)
      })
    }

    /** Hides the tab for `awayMs`, then shows it again. */
    async function leaveAndReturn(awayMs: number) {
      visibility = 'hidden'
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
      await wait(awayMs)
      visibility = 'visible'
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
    }

    async function submit(user: ReturnType<typeof userEvent.setup>) {
      await user.type(screen.getByPlaceholderText('you@example.com'), 'hello@example.com')
      await user.click(screen.getByRole('button', { name: /subscribe/i }))
    }

    it('posts a fresh token, old enough for the server, when the one it holds is 31 minutes old', async () => {
      const issuedAt = issueTokens('first-token', 'fresh-token')
      const postedAt = recordPosts()
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      await renderReady()

      await wait(31 * MINUTE)
      await submit(user)

      await waitFor(() => expect(mockGetToken).toHaveBeenCalledTimes(2))
      expect(screen.getByRole('button', { name: /subscribing/i })).toBeDisabled()
      expect(mockSubscribe).not.toHaveBeenCalled()

      await wait(SERVER_MIN_AGE_MS)
      await waitFor(() => expect(screen.getByText(/check your email/i)).toBeInTheDocument())
      expect(mockSubscribe).toHaveBeenCalledWith({ email: 'hello@example.com', formToken: 'fresh-token' })
      expect(postedAt[0]! - issuedAt['fresh-token']!).toBeGreaterThanOrEqual(SERVER_MIN_AGE_MS)
    })

    it('posts the token it holds, asking for none, while that token is 24 minutes old', async () => {
      recordPosts()
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      await renderReady()

      await wait(24 * MINUTE)
      await submit(user)

      await waitFor(() => expect(mockSubscribe).toHaveBeenCalledWith({ email: 'hello@example.com', formToken: 'test-token' }))
      expect(mockGetToken).toHaveBeenCalledTimes(1)
    })

    it('fetches a fresh token when the reader comes back to the tab after 30 minutes, and posts it once old enough', async () => {
      const issuedAt = issueTokens('first-token', 'fresh-token')
      const postedAt = recordPosts()
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      await renderReady()

      await leaveAndReturn(31 * MINUTE)
      await waitFor(() => expect(mockGetToken).toHaveBeenCalledTimes(2))
      // Submitting at once: the fresh token is still too young for the server.
      await submit(user)
      await wait(SERVER_MIN_AGE_MS)

      await waitFor(() => expect(screen.getByText(/check your email/i)).toBeInTheDocument())
      expect(mockGetToken).toHaveBeenCalledTimes(2)
      expect(mockSubscribe).toHaveBeenCalledWith({ email: 'hello@example.com', formToken: 'fresh-token' })
      expect(postedAt[0]! - issuedAt['fresh-token']!).toBeGreaterThanOrEqual(SERVER_MIN_AGE_MS)
    })

    it('fetches a fresh token when the window gets focus back after 30 minutes', async () => {
      issueTokens('first-token', 'fresh-token')
      await renderReady()

      await wait(31 * MINUTE)
      act(() => {
        window.dispatchEvent(new Event('focus'))
      })

      await waitFor(() => expect(mockGetToken).toHaveBeenCalledTimes(2))
    })

    it('asks for no new token when the reader comes back within minutes', async () => {
      await renderReady()

      await leaveAndReturn(5 * MINUTE)
      act(() => {
        window.dispatchEvent(new Event('focus'))
      })
      await wait(0)

      expect(mockGetToken).toHaveBeenCalledTimes(1)
    })

    it('says something went wrong, posting nothing, when no fresh token can be fetched', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      await renderReady()
      mockGetToken.mockRejectedValue(new Error('API down'))

      await wait(31 * MINUTE)
      await submit(user)

      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong'))
      expect(mockSubscribe).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: /^subscribe$/i })).toBeEnabled()
    })

    // Its age is how long the form has been open, which is what the server's minimum measures.
    it('posts the first token at once, however soon after it arrives the reader submits', async () => {
      let deliver!: () => void
      let issuedAt = 0
      mockGetToken.mockReset()
      mockGetToken.mockImplementationOnce(
        () =>
          new Promise(resolve => {
            deliver = () => {
              issuedAt = Date.now()
              resolve({ token: 'first-token' })
            }
          }),
      )
      const postedAt = recordPosts()
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      render(<SubscribeForm idPrefix="test" />)

      await user.type(screen.getByPlaceholderText('you@example.com'), 'hello@example.com')
      await act(async () => deliver())
      await user.click(screen.getByRole('button', { name: /^subscribe$/i }))

      await waitFor(() => expect(mockSubscribe).toHaveBeenCalledWith({ email: 'hello@example.com', formToken: 'first-token' }))
      expect(postedAt[0]! - issuedAt).toBeLessThan(SERVER_MIN_AGE_MS)
    })

    it('waits for a refresh already under way when the reader submits, asking for no second token', async () => {
      let deliverFresh!: () => void
      let freshIssuedAt = 0
      mockGetToken.mockReset()
      mockGetToken.mockResolvedValueOnce({ token: 'first-token' }).mockImplementationOnce(
        () =>
          new Promise(resolve => {
            deliverFresh = () => {
              freshIssuedAt = Date.now()
              resolve({ token: 'fresh-token' })
            }
          }),
      )
      const postedAt = recordPosts()
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      await renderReady()

      await leaveAndReturn(31 * MINUTE)
      await waitFor(() => expect(mockGetToken).toHaveBeenCalledTimes(2))
      await submit(user)
      expect(mockSubscribe).not.toHaveBeenCalled()

      await act(async () => deliverFresh())
      await wait(SERVER_MIN_AGE_MS)
      await waitFor(() => expect(screen.getByText(/check your email/i)).toBeInTheDocument())
      expect(mockGetToken).toHaveBeenCalledTimes(2)
      expect(mockSubscribe).toHaveBeenCalledWith({ email: 'hello@example.com', formToken: 'fresh-token' })
      expect(postedAt[0]! - freshIssuedAt).toBeGreaterThanOrEqual(SERVER_MIN_AGE_MS)
    })

    it('asks for one fresh token when the tab turning visible and the window getting focus come together', async () => {
      issueTokens('first-token', 'fresh-token')
      await renderReady()

      await wait(31 * MINUTE)
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
        window.dispatchEvent(new Event('focus'))
      })
      await wait(0)

      expect(mockGetToken).toHaveBeenCalledTimes(2)
    })

    it('asks for no new token when the tab turns hidden, however old the token it holds', async () => {
      await renderReady()

      await wait(31 * MINUTE)
      visibility = 'hidden'
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
      await wait(0)

      expect(mockGetToken).toHaveBeenCalledTimes(1)
    })

    it('keeps the token it holds, saying nothing, when the refresh on return fails, and posts it while young enough', async () => {
      recordPosts()
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      await renderReady()
      mockGetToken.mockRejectedValue(new Error('API down'))

      await leaveAndReturn(21 * MINUTE)
      await waitFor(() => expect(mockGetToken).toHaveBeenCalledTimes(3))
      await wait(0)
      expect(screen.getByRole('status')).toBeEmptyDOMElement()
      await submit(user)

      await waitFor(() => expect(mockSubscribe).toHaveBeenCalledWith({ email: 'hello@example.com', formToken: 'test-token' }))
      expect(mockGetToken).toHaveBeenCalledTimes(3)
    })

    it('shows the paused notice, asking once and posting nothing, when the fresh token is refused as paused', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      await renderReady()
      mockGetToken.mockRejectedValue(pausedError())

      await wait(31 * MINUTE)
      await submit(user)

      await waitFor(() => expect(screen.getByText(/signups are paused/i)).toBeInTheDocument())
      expect(mockGetToken).toHaveBeenCalledTimes(2)
      expect(mockSubscribe).not.toHaveBeenCalled()
    })
  })

  describe('what a subscriber gets', () => {
    it('is said under the form and describes the email field', async () => {
      await renderReady()

      expect(screen.getByText(NEWSLETTER_PROMISE)).toBeInTheDocument()
      expect(screen.getByRole('textbox', { name: /email/i })).toHaveAccessibleDescription(NEWSLETTER_PROMISE)
    })

    it('is centered under the form’s own heading, and left-aligned in a parent’s column', async () => {
      const { unmount } = render(<SubscribeForm idPrefix="test" />)
      await waitFor(() => expect(screen.getByRole('button', { name: /subscribe/i })).toBeEnabled())
      expect(screen.getByText(NEWSLETTER_PROMISE)).toHaveClass('text-center')
      unmount()

      render(<SubscribeForm idPrefix="test" hideHeading />)
      await waitFor(() => expect(screen.getByRole('button', { name: /subscribe/i })).toBeEnabled())
      expect(screen.getByText(NEWSLETTER_PROMISE)).toHaveClass('text-left')
    })

    it('links past issues only when asked to, and reports the click', async () => {
      const onPastIssuesClick = vi.fn()
      const user = userEvent.setup()
      const { rerender } = render(
        <MemoryRouter>
          <SubscribeForm idPrefix="test" />
        </MemoryRouter>,
      )
      await waitFor(() => expect(screen.getByRole('button', { name: /subscribe/i })).toBeEnabled())
      expect(screen.queryByRole('link', { name: /past issues/i })).not.toBeInTheDocument()

      rerender(
        <MemoryRouter>
          <SubscribeForm idPrefix="test" onPastIssuesClick={onPastIssuesClick} />
        </MemoryRouter>,
      )
      const link = screen.getByRole('link', { name: 'Read past issues' })
      expect(link.getAttribute('href')).toBe('/newsletter')
      await user.click(link)
      expect(onPastIssuesClick).toHaveBeenCalledTimes(1)
    })
  })
})
