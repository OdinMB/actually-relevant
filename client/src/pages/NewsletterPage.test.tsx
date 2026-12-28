import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axe } from 'vitest-axe'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { AI_DISCLOSURE_COPY } from '../components/ai/aiDisclosureCopy'
import { BRAND, NEWSLETTER_PROMISE, SITE_NAME } from '../config'
import { literally } from '../test/regex'
import { LONG_DAY_YEAR, siteDate } from '../test/siteDates'
import { inPrerenderer } from '../test/prerenderer'
import { PositivityProvider, usePositivity } from '../contexts/PositivityContext'

const mockApi = vi.hoisted(() => ({ newsletterArchive: vi.fn(), getSubscribeToken: vi.fn() }))
vi.mock('../lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  publicApi: mockApi,
}))

import NewsletterPage from './NewsletterPage'
import { PublishHint } from '../components/admin/NewsletterDetail'
import { ApiError } from '../lib/api'

const UPLIFTING = BRAND.upliftingEdition

/** Stand-in for the slider (one button per dial position) and a readout of the address's query. */
function DialButtons() {
  const { setPositivity } = usePositivity()
  return (
    <>
      {[75, 100].map(value => (
        <button key={value} type="button" onClick={() => setPositivity(value)}>
          Dial to {value}
        </button>
      ))}
      <output data-testid="location">{useLocation().search}</output>
    </>
  )
}

function renderPage(path = '/newsletter', { withDial = false } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const result = render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[path]}>
        <PositivityProvider>
          {withDial && <DialButtons />}
          <QueryClientProvider client={client}>
            <NewsletterPage />
          </QueryClientProvider>
        </PositivityProvider>
      </MemoryRouter>
    </HelmetProvider>,
  )
  return { ...result, client }
}

const ARCHIVE = {
  data: [
    {
      slug: 'week-42-2026',
      title: 'Week 42, 2026',
      edition: 'full',
      publishedAt: '2026-10-18T09:00:00.000Z',
      storyCount: 8,
      topHeadlines: ['Cities cut smog by a third', 'Malaria vaccine reaches a million children', 'Coral reefs recover off Fiji'],
    },
    {
      slug: 'week-41-2026',
      title: 'Week 41, 2026',
      edition: 'full',
      publishedAt: '2026-10-11T09:00:00.000Z',
      storyCount: 1,
      topHeadlines: ['Rivers run clean'],
    },
  ],
  total: 2,
  page: 1,
  pageSize: 20,
  totalPages: 1,
}

beforeEach(() => {
  vi.clearAllMocks()
  mockApi.getSubscribeToken.mockResolvedValue({ token: 'form-token' })
  mockApi.newsletterArchive.mockResolvedValue(ARCHIVE)
})

describe('NewsletterPage', () => {
  it('shows the AI subtitle, then the signup form, then the past issues', async () => {
    renderPage()
    const subtitle = screen.getByText(AI_DISCLOSURE_COPY.newsletterSubtitle.lead, { exact: false })
    const email = screen.getByRole('textbox', { name: /email/i })
    const firstIssue = await screen.findByRole('link', { name: 'Week 42, 2026' })
    expect(subtitle.compareDocumentPosition(email) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(email.compareDocumentPosition(firstIssue) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(subtitle.textContent).toContain(AI_DISCLOSURE_COPY.newsletterSubtitle.tail)
  })

  it('shows a skeleton while loading, then links each issue with its date and story count', async () => {
    const { container } = renderPage()
    expect(container.querySelector('.animate-pulse')).not.toBeNull()
    const link = await screen.findByRole('link', { name: 'Week 42, 2026' })
    expect(link.getAttribute('href')).toBe('/newsletter/week-42-2026')
    expect(screen.getByText(siteDate('2026-10-18', LONG_DAY_YEAR))).toBeInTheDocument()
    expect(screen.getByText(/8 stories/)).toBeInTheDocument()
    expect(screen.getByText(/1 story$/)).toBeInTheDocument()
    expect(mockApi.newsletterArchive).toHaveBeenCalledWith(1, undefined)
  })

  it("names each issue's top headlines between its title and its date, as AI text and not as links", async () => {
    renderPage()
    const title = await screen.findByRole('link', { name: 'Week 42, 2026' })
    const issue = title.closest('li')!

    const headlines = within(issue).getByText('Cities cut smog by a third · Malaria vaccine reaches a million children · Coral reefs recover off Fiji')
    expect(headlines).toHaveAttribute('data-ai-generated', 'topHeadlines')
    expect(within(issue).getAllByRole('link')).toEqual([title])
    expect(title.compareDocumentPosition(headlines) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(headlines.compareDocumentPosition(within(issue).getByText(siteDate('2026-10-18', LONG_DAY_YEAR))) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByText('Rivers run clean')).toHaveAttribute('data-ai-generated', 'topHeadlines')
  })

  it.each([
    ['has no story headings', { topHeadlines: [] }],
    ['comes in a response cached before the headlines were served', {}],
  ])('names no headline for an issue that %s', async (_, headlines) => {
    const issue = { slug: 'week-40-2026', title: 'Week 40, 2026', edition: 'full', publishedAt: '2026-10-04T09:00:00.000Z', storyCount: 0, ...headlines }
    mockApi.newsletterArchive.mockResolvedValue({ ...ARCHIVE, data: [issue], total: 1 })
    renderPage()
    await screen.findByRole('link', { name: 'Week 40, 2026' })
    expect(document.querySelector('[data-ai-generated="topHeadlines"]')).toBeNull()
  })

  it('says what a subscriber gets in the left-aligned column, without a link back to this page', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByRole('button', { name: /^subscribe$/i })).toBeEnabled())

    expect(screen.getByText(NEWSLETTER_PROMISE)).toHaveClass('text-left')
    expect(screen.queryByRole('link', { name: /past issues/i })).not.toBeInTheDocument()
  })

  it('links the newsletter RSS feed, visibly and for feed autodiscovery', async () => {
    renderPage()
    const link = screen.getByRole('link', { name: 'Follow new issues by RSS' })
    expect(link.getAttribute('href')).toBe('/api/newsletters/feed.xml')
    await waitFor(() => {
      const alternate = document.head.querySelector('link[rel="alternate"][type="application/rss+xml"]')
      expect(alternate?.getAttribute('href')).toBe('/api/newsletters/feed.xml')
      expect(alternate?.getAttribute('title')).toBe(`${SITE_NAME} newsletter`)
    })
  })

  it("previews as the newsletter: the newsletter's own image, with its type", async () => {
    renderPage()
    const meta = (selector: string) => document.head.querySelector(selector)?.getAttribute('content')
    await waitFor(() => expect(meta('meta[property="og:image"]')).toBe('/api/section-images/newsletter.png'))
    expect(meta('meta[name="twitter:image"]')).toBe('/api/section-images/newsletter.png')
    expect(meta('meta[property="og:image:type"]')).toBe('image/png')
  })

  it('offers the podcast after the past issues', async () => {
    renderPage()
    const lastIssue = await screen.findByRole('link', { name: 'Week 41, 2026' })
    const podcast = screen.getByRole('link', { name: 'Try the weekly podcast' })
    expect(podcast.getAttribute('href')).toBe('/podcast')
    expect(lastIssue.compareDocumentPosition(podcast) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('says so when no issue is published yet', async () => {
    mockApi.newsletterArchive.mockResolvedValue({ data: [], total: 0, page: 1, pageSize: 20, totalPages: 0 })
    renderPage()
    expect(await screen.findByText('No issues have been published yet.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('has no detectable accessibility violations', async () => {
    const { container } = renderPage()
    await screen.findByRole('link', { name: 'Week 42, 2026' })
    expect(await axe(container)).toHaveNoViolations()
  })
})

describe('NewsletterPage edition filter', () => {
  const UPLIFTING_ARCHIVE = {
    ...ARCHIVE,
    data: [{ slug: 'actually-uplifting-week-42-2026', title: 'Week 42, 2026', edition: 'uplifting', publishedAt: '2026-10-18T09:10:00.000Z', storyCount: 4 }],
    total: 1,
  }
  const option = (name: string) => within(screen.getByRole('group', { name: 'Show issues' })).getByRole('button', { name })

  afterEach(() => localStorage.clear())

  it('opens on all issues on the main site', async () => {
    renderPage()
    await screen.findByRole('link', { name: 'Week 42, 2026' })
    expect(option('All issues')).toHaveAttribute('aria-pressed', 'true')
    expect(option(UPLIFTING)).toHaveAttribute('aria-pressed', 'false')
    expect(mockApi.newsletterArchive).toHaveBeenCalledWith(1, undefined)
  })

  it('opens on Actually Uplifting inside that edition, and lists all issues once asked to', async () => {
    mockApi.newsletterArchive.mockImplementation((_page: number, edition?: string) => Promise.resolve(edition === 'uplifting' ? UPLIFTING_ARCHIVE : ARCHIVE))
    renderPage('/newsletter?mix=uplifting')

    const link = await screen.findByRole('link', { name: 'Week 42, 2026' })
    expect(link).toHaveAttribute('href', '/newsletter/actually-uplifting-week-42-2026')
    expect(option(UPLIFTING)).toHaveAttribute('aria-pressed', 'true')
    expect(mockApi.newsletterArchive).toHaveBeenCalledWith(1, 'uplifting')

    await userEvent.click(option('All issues'))
    expect(await screen.findByRole('link', { name: 'Week 41, 2026' })).toBeInTheDocument()
    expect(option('All issues')).toHaveAttribute('aria-pressed', 'true')
    expect(mockApi.newsletterArchive).toHaveBeenLastCalledWith(1, undefined)
  })

  it.each([
    ['/newsletter?edition=uplifting', 'uplifting', UPLIFTING],
    ['/newsletter?mix=uplifting&edition=all', undefined, 'All issues'],
  ])('honors %s', async (path, edition, pressed) => {
    renderPage(path)
    await waitFor(() => expect(mockApi.newsletterArchive).toHaveBeenCalledWith(1, edition))
    expect(option(pressed)).toHaveAttribute('aria-pressed', 'true')
  })

  it('tags each Actually Uplifting issue with its edition, and no full issue', async () => {
    mockApi.newsletterArchive.mockResolvedValue({ ...ARCHIVE, data: [...UPLIFTING_ARCHIVE.data, ARCHIVE.data[1]] })
    renderPage()

    const items = await screen.findAllByRole('listitem')
    expect(within(items[0]!).getByText(UPLIFTING)).toBeInTheDocument()
    expect(within(items[1]!).queryByText(UPLIFTING)).toBeNull()
  })

  it('says so when the edition has no issue yet', async () => {
    mockApi.newsletterArchive.mockResolvedValue({ data: [], total: 0, page: 1, pageSize: 20, totalPages: 0 })
    renderPage('/newsletter?edition=uplifting')
    expect(await screen.findByText(`No ${UPLIFTING} issues have been published yet.`)).toBeInTheDocument()
  })

  describe('as the dial moves, without a reload', () => {
    beforeEach(() =>
      mockApi.newsletterArchive.mockImplementation((_page: number, edition?: string) => Promise.resolve(edition === 'uplifting' ? UPLIFTING_ARCHIVE : ARCHIVE)),
    )
    const dial = (value: number) => act(async () => screen.getByRole('button', { name: `Dial to ${value}` }).click())
    const search = () => new URLSearchParams(screen.getByTestId('location').textContent ?? '')

    it('opens Actually Uplifting when the dial reaches "Only uplifting", and all issues when it leaves', async () => {
      renderPage('/newsletter', { withDial: true })
      await screen.findByRole('link', { name: 'Week 41, 2026' })
      expect(option('All issues')).toHaveAttribute('aria-pressed', 'true')

      await dial(100)
      expect(await screen.findByRole('link', { name: 'Week 42, 2026' })).toHaveAttribute('href', '/newsletter/actually-uplifting-week-42-2026')
      expect(option(UPLIFTING)).toHaveAttribute('aria-pressed', 'true')

      await dial(75)
      expect(await screen.findByRole('link', { name: 'Week 41, 2026' })).toBeInTheDocument()
      expect(option('All issues')).toHaveAttribute('aria-pressed', 'true')
    })

    it('lets the dial leaving the edition override a filter picked inside it, and drops it from the address', async () => {
      renderPage('/newsletter?mix=uplifting', { withDial: true })
      await screen.findByRole('link', { name: 'Week 42, 2026' })
      await userEvent.click(option('All issues'))
      await dial(75)
      await dial(100)

      await waitFor(() => expect(search().has('edition')).toBe(false))
      expect(option(UPLIFTING)).toHaveAttribute('aria-pressed', 'true')
      expect(search().get('mix')).toBe('uplifting')
    })

    it('lets the dial entering the edition override a filter picked outside it, and drops it from the address', async () => {
      renderPage('/newsletter?mix=balanced&edition=uplifting', { withDial: true })
      await screen.findByRole('link', { name: 'Week 42, 2026' })
      await dial(100)
      await dial(75)

      await waitFor(() => expect(search().has('edition')).toBe(false))
      expect(option('All issues')).toHaveAttribute('aria-pressed', 'true')
      expect(search().get('mix')).toBe('mostly-uplifting')
    })

    it('keeps a picked filter while the dial moves on the same side of the edition line', async () => {
      renderPage('/newsletter?mix=balanced', { withDial: true })
      await screen.findByRole('link', { name: 'Week 41, 2026' })
      await userEvent.click(option(UPLIFTING))
      await dial(75)
      expect(option(UPLIFTING)).toHaveAttribute('aria-pressed', 'true')
      expect(search().get('edition')).toBe('uplifting')
    })

    it('preselects the signup form’s edition to follow the dial', async () => {
      mockApi.getSubscribeToken.mockResolvedValue({ token: 't', editionChoice: true })
      renderPage('/newsletter', { withDial: true })
      // The full edition's option names the site; a fork's uplifting edition may carry the site's name too ("Climate Desk Good News")
      const fullEdition = (name: string) => literally(SITE_NAME).test(name) && !literally(UPLIFTING).test(name)
      const full = await screen.findByRole('radio', { name: fullEdition })
      expect(full).toBeChecked()

      await dial(100)
      expect(screen.getByRole('radio', { name: literally(UPLIFTING) })).toBeChecked()
      await dial(75)
      expect(screen.getByRole('radio', { name: fullEdition })).toBeChecked()
    })
  })
})

describe('NewsletterPage when the past issues do not load', () => {
  const failure = () => screen.findByRole('heading', { level: 3, name: "The past issues couldn't load" })

  it.each([
    ['the server fails', new ApiError(500, 'Failed to fetch newsletters')],
    ['the API is not there', new ApiError(404, 'Not Found')],
    ['the connection drops', new TypeError('Failed to fetch')],
  ])('says the past issues could not load, under their heading, when %s', async (_, error) => {
    mockApi.newsletterArchive.mockRejectedValue(error)
    renderPage()

    const heading = await failure()
    expect(screen.getByRole('alert')).toContainElement(heading)
    expect(screen.getByRole('region', { name: 'Past issues' })).toContainElement(heading)
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.queryByText('No issues have been published yet.')).toBeNull()
  })

  it('lists the issues in place when "Try again" succeeds', async () => {
    mockApi.newsletterArchive.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(ARCHIVE)
    renderPage()
    await failure()

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByRole('link', { name: 'Week 42, 2026' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(mockApi.newsletterArchive).toHaveBeenCalledTimes(2)
  })

  it('says so when the next page fails, and shows that page once "Try again" succeeds', async () => {
    const page2 = { ...ARCHIVE, data: [{ slug: 'week-40-2026', title: 'Week 40, 2026', publishedAt: '2026-10-04T09:00:00.000Z', storyCount: 5 }], page: 2 }
    mockApi.newsletterArchive.mockImplementation((page: number) =>
      page === 1 ? Promise.resolve({ ...ARCHIVE, totalPages: 2 }) : Promise.reject(new TypeError('Failed to fetch')),
    )
    renderPage()
    await screen.findByRole('link', { name: 'Week 42, 2026' })

    await userEvent.click(screen.getByRole('button', { name: 'Next page' }))
    await failure()
    expect(screen.queryByRole('link', { name: 'Week 42, 2026' })).toBeNull()

    mockApi.newsletterArchive.mockImplementation((page: number) => Promise.resolve(page === 1 ? { ...ARCHIVE, totalPages: 2 } : { ...page2, totalPages: 2 }))
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('link', { name: 'Week 40, 2026' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('after another page is picked, moves focus to the Past issues heading and says which page shows once it is in', async () => {
    const page2 = {
      ...ARCHIVE,
      data: [{ slug: 'week-40-2026', title: 'Week 40, 2026', publishedAt: '2026-10-04T09:00:00.000Z', storyCount: 5 }],
      page: 2,
      totalPages: 2,
    }
    let answerPage2: (value: typeof page2) => void = () => {}
    mockApi.newsletterArchive.mockImplementation((page: number) =>
      page === 1 ? Promise.resolve({ ...ARCHIVE, totalPages: 2 }) : new Promise(resolve => (answerPage2 = resolve)),
    )
    renderPage()
    await screen.findByRole('link', { name: 'Week 42, 2026' })
    const issues = screen.getByRole('region', { name: 'Past issues' })
    const heading = within(issues).getByRole('heading', { name: 'Past issues' })
    const status = within(issues).getByRole('status')

    await userEvent.click(screen.getByRole('button', { name: 'Next page' }))

    expect(heading).toHaveFocus()
    expect(status).toBeEmptyDOMElement()

    answerPage2(page2)
    await waitFor(() => expect(status).toHaveTextContent('Page 2 of 2'))
    expect(screen.getByRole('link', { name: 'Week 40, 2026' })).toBeInTheDocument()
    expect(heading).toHaveFocus()
  })

  it('keeps the signup form usable beside the failure', async () => {
    mockApi.newsletterArchive.mockRejectedValue(new TypeError('Failed to fetch'))
    renderPage()
    await failure()

    expect(screen.getByRole('textbox', { name: /email/i })).toBeInTheDocument()
  })

  it('has no detectable accessibility violations in the failure', async () => {
    mockApi.newsletterArchive.mockRejectedValue(new TypeError('Failed to fetch'))
    const { container } = renderPage()
    await failure()
    expect(await axe(container)).toHaveNoViolations()
  })

  it('asks for no issues in the prerenderer and shows the skeleton, so neither a dated list nor a failure is baked into the static page', async () => {
    await inPrerenderer(async () => {
      const { container } = renderPage()

      // Time for a request to be made and answered, were one made
      await act(() => new Promise(resolve => setTimeout(resolve, 20)))
      expect(mockApi.newsletterArchive).not.toHaveBeenCalled()
      expect(container.querySelector('.animate-pulse')).not.toBeNull()
      expect(screen.queryByRole('link', { name: 'Week 42, 2026' })).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })
})

describe('PublishHint (admin)', () => {
  it('says that publishing makes a draft public on the website', () => {
    render(<PublishHint newsletter={{ status: 'draft', slug: null }} />)
    expect(screen.getByText(/Publishing makes this issue public on the website/)).toBeInTheDocument()
  })

  it("links a published issue's public page", () => {
    render(<PublishHint newsletter={{ status: 'published', slug: 'week-42-2026' }} />)
    expect(screen.getByRole('link', { name: '/newsletter/week-42-2026' }).getAttribute('href')).toBe('/newsletter/week-42-2026')
  })
})
