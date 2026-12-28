import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { inPrerenderer } from '../test/prerenderer'
import { announcedText } from '../test/stories'
import { signUpIn } from '../test/signup'
import { axe } from 'vitest-axe'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import type { PublicNewsletterIssue } from '@shared/types'
import { ApiError } from '../lib/api'
import { BRAND, SITE_NAME, SITE_URL } from '../config'
import { exampleTopic, SITE_PROFILE, type SiteTopic } from '../siteProfile'
import { sectionSlug } from '../lib/newsletter-issue'
import { getCategoryColor } from '../lib/category-colors'

const mockApi = vi.hoisted(() => ({ newsletterIssue: vi.fn(), issues: { list: vi.fn() }, getSubscribeToken: vi.fn(), subscribe: vi.fn(), podcast: vi.fn() }))
vi.mock('../lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  publicApi: mockApi,
}))

const openSubscribe = vi.hoisted(() => vi.fn())
vi.mock('../components/SubscribeProvider', () => ({
  useSubscribe: () => ({ openSubscribe }),
}))

import NewsletterIssuePage from './NewsletterIssuePage'

/** From the second topic on, round the list: the first topic `fits`. */
const topicFrom = (start: number, fits: (topic: SiteTopic) => boolean) =>
  [...SITE_PROFILE.topics.slice(start), ...SITE_PROFILE.topics.slice(0, start)].find(fits)
/** The issue's one section: a topic of the site's whose slug is its name as a slug, so the page finds it without the categories. */
const NAMED = topicFrom(1, topic => sectionSlug(topic.name) === topic.slug)
const SECTION = NAMED ?? exampleTopic(1)
/** A topic in another color than the section's. */
const OTHER_TOPIC = topicFrom(2, topic => topic.color !== SECTION.color)
const UPLIFTING = BRAND.upliftingEdition

const ISSUE: PublicNewsletterIssue = {
  slug: 'week-42-2026',
  title: 'Week 42, 2026',
  edition: 'full',
  publishedAt: '2026-10-18T09:00:00.000Z',
  aiLabel: { lead: 'AI', text: 'selected the stories in this issue and wrote the headlines and summaries.' },
  note: null,
  content: [
    'A hopeful week for clean air.',
    '',
    '---',
    '',
    `# ${SECTION.name}`,
    '',
    '## Cities cut smog',
    `Nation · [original article](https://news.example/1) ·[ongoing story timeline](${SITE_URL}/ongoing/clean-air-push)`,
    '',
    'Based on 4 sources: Nation, DW, BBC +1',
    '',
    'Why it matters for millions.',
    '',
    '## Old story',
    'Other · [original article](https://news.example/2)',
    '',
    '> "A quote."',
    '> — Someone',
  ].join('\n'),
  stories: [
    {
      headline: 'Cities cut smog',
      title: 'Cities cut smog',
      titleLabel: 'Air Quality',
      sourceTitle: 'Smog falls',
      sourceUrl: 'https://news.example/1',
      publisher: 'Nation',
      slug: 'clean-air',
    },
    { headline: 'Old story', title: null, titleLabel: null, sourceTitle: 'Old story', sourceUrl: 'https://news.example/2', publisher: 'Other', slug: null },
  ],
  leadLine: null,
  aiGenerated: { fields: ['content', 'stories', 'leadLine'], digitalSourceType: 'x' },
}

function renderPage(slug = 'week-42-2026', address = `/newsletter/${slug}`) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[address]}>
        <QueryClientProvider client={client}>
          <Routes>
            <Route path="/newsletter/:slug" element={<NewsletterIssuePage />} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>
    </HelmetProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mockApi.newsletterIssue.mockResolvedValue(ISSUE)
  mockApi.issues.list.mockResolvedValue([])
  mockApi.getSubscribeToken.mockResolvedValue({ token: 'form-token', editionChoice: true })
  mockApi.podcast.mockRejectedValue(new Error('not asked for in this test'))
})

/** The colored dot in a section heading. */
function dotOf(heading: HTMLElement): string {
  return heading.querySelector('.rounded-full')?.className ?? ''
}

describe('NewsletterIssuePage', () => {
  it('titles an issue by its lead line, as its link preview does, with the newsletter image that carries the AI badge', async () => {
    mockApi.newsletterIssue.mockResolvedValue({ ...ISSUE, leadLine: 'Week 42: Cities cut smog' })
    renderPage()
    await screen.findByRole('heading', { level: 1, name: 'Week 42, 2026' })
    const meta = (selector: string) => document.head.querySelector(selector)?.getAttribute('content')
    await waitFor(() => expect(document.title).toBe(`Week 42: Cities cut smog - ${SITE_NAME} Newsletter`))
    expect(meta('meta[property="og:title"]')).toBe('Week 42: Cities cut smog')
    // The card title carries the lead story's AI headline, so the card's image carries the AI label
    expect(meta('meta[property="og:image"]')).toBe('/api/section-images/newsletter-issue.png')
    expect(meta('meta[name="twitter:image"]')).toBe('/api/section-images/newsletter-issue.png')
    // The breadcrumb keeps the issue's own title
    const jsonLd = [...document.querySelectorAll('script[type="application/ld+json"]')].map(script => script.textContent).join('')
    expect(jsonLd).toContain('"name":"Week 42, 2026"')
  })

  it("sets the page's own title and description, unlabeled, and the newsletter's preview image when the issue has no lead line", async () => {
    renderPage()
    await screen.findByRole('heading', { level: 1 })
    const meta = (selector: string) => document.head.querySelector(selector)?.getAttribute('content')
    const description = `Week 42, 2026 of the ${SITE_NAME} weekly newsletter: the stories that matter to humanity this week, to read on the web.`
    await waitFor(() => expect(meta('meta[property="og:image"]')).toBe('/api/section-images/newsletter.png'))
    expect(document.title).toBe(`Week 42, 2026 - ${SITE_NAME} Newsletter`)
    expect(meta('meta[property="og:title"]')).toBe(`Week 42, 2026 - ${SITE_NAME} Newsletter`)
    // Its title carries no AI headline (none of its stories has a page to lead with), so no AI label
    expect(meta('meta[name="description"]')).toBe(description)
    expect(meta('meta[property="og:description"]')).toBe(description)
    expect(meta('meta[name="twitter:image"]')).toBe('/api/section-images/newsletter.png')
    expect(meta('meta[property="og:image:type"]')).toBe('image/png')
  })

  it('tags an uplifting issue above its title, and names the edition in its page title; a full issue has no tag', async () => {
    mockApi.newsletterIssue.mockResolvedValue({ ...ISSUE, slug: 'actually-uplifting-week-42-2026', edition: 'uplifting' })
    const { unmount } = renderPage('actually-uplifting-week-42-2026')
    const heading = await screen.findByRole('heading', { level: 1, name: 'Week 42, 2026' })
    // The signup's edition choice names the edition too; the tag is the name outside it
    const tags = () => screen.queryAllByText(UPLIFTING).filter(el => !el.closest('section[aria-labelledby="issue-signup-heading"]'))
    expect(tags()).toHaveLength(1)
    expect(tags()[0]!.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await waitFor(() => expect(document.title).toBe(`${UPLIFTING} · Week 42, 2026 - ${SITE_NAME} Newsletter`))
    unmount()

    // Its lead line names the edition already
    mockApi.newsletterIssue.mockResolvedValue({
      ...ISSUE,
      slug: 'actually-uplifting-week-42-2026',
      edition: 'uplifting',
      leadLine: `${UPLIFTING} · Week 42: Cities cut smog`,
    })
    const led = renderPage('actually-uplifting-week-42-2026')
    await screen.findByRole('heading', { level: 1, name: 'Week 42, 2026' })
    await waitFor(() => expect(document.title).toBe(`${UPLIFTING} · Week 42: Cities cut smog - ${SITE_NAME} Newsletter`))
    led.unmount()

    mockApi.newsletterIssue.mockResolvedValue(ISSUE)
    renderPage()
    await screen.findByRole('heading', { level: 1, name: 'Week 42, 2026' })
    expect(tags()).toHaveLength(0)
  })

  it("shows the issue's AI label before any AI-written text", async () => {
    renderPage()
    const label = await screen.findByText(ISSUE.aiLabel.text, { exact: false })
    const intro = screen.getByText('A hopeful week for clean air.')
    const line = label.closest('[data-newsletter-ai-label]')!
    expect(line).not.toBeNull()
    expect(label.compareDocumentPosition(intro) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // The "AI" badge is the sentence's subject and its only "AI"
    expect(line.querySelector('[aria-hidden="true"]')?.textContent).toBe('AI')
    expect(line.querySelector('strong')).toBeNull()
    expect(announcedText(line)).toBe('AI selected the stories in this issue and wrote the headlines and summaries.')
    expect(intro.closest('[data-ai-generated="content"]')).not.toBeNull()
  })

  it('renders each story headline with the AI badge and title label, linked to its story page', async () => {
    renderPage()
    const heading = await screen.findByRole('heading', { level: 3, name: 'Cities cut smog' })
    expect(heading.querySelector('a')?.getAttribute('href')).toBe('/stories/clean-air')
    const labelRow = heading.previousElementSibling as HTMLElement
    expect(labelRow.textContent).toContain('AI')
    expect(labelRow.textContent).toContain('Air Quality')
    // A story that is no longer published keeps the badge but has no link
    const old = screen.getByRole('heading', { level: 3, name: 'Old story' })
    expect(old.querySelector('a')).toBeNull()
    expect(old.previousElementSibling?.textContent).toContain('AI')
  })

  it('keeps site links in the app and opens other links in a new tab', async () => {
    renderPage()
    // The link to the timeline of the ongoing story the story is in, last in its publisher line
    expect((await screen.findByRole('link', { name: 'ongoing story timeline' })).getAttribute('href')).toBe('/ongoing/clean-air-push')
    const original = screen.getAllByRole('link', { name: 'original article' })[0]!
    expect(original.getAttribute('target')).toBe('_blank')
    expect(original.getAttribute('rel')).toBe('noopener noreferrer')
  })

  it('renders issue sections as headings under the page title', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: 'Week 42, 2026' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: SECTION.name })).toBeInTheDocument()
  })

  // Each of these two needs a profile with such a topic: two colors, and a slug made from the name
  it.runIf(OTHER_TOPIC !== undefined)("colors a section's dot by its category, found by name among the site's categories", async () => {
    // Renamed since: the slug, not the name, picks the color
    mockApi.issues.list.mockResolvedValue([{ name: SECTION.name, slug: OTHER_TOPIC!.slug, children: [] }])
    renderPage()
    const section = await screen.findByRole('heading', { level: 2, name: SECTION.name })
    await waitFor(() => expect(dotOf(section)).toContain(getCategoryColor(OTHER_TOPIC!.slug).dotBg))
  })

  it.runIf(NAMED !== undefined)("colors a section's dot from its name while the categories cannot load", async () => {
    mockApi.issues.list.mockRejectedValue(new ApiError(503, 'Service Unavailable'))
    renderPage()
    const section = await screen.findByRole('heading', { level: 2, name: SECTION.name })
    expect(dotOf(section)).toContain(getCategoryColor(SECTION.slug).dotBg)
    expect(getCategoryColor(SECTION.slug).dotBg).not.toBe(getCategoryColor('general-news').dotBg)
  })

  it("sets each story's publisher line in small type, apart from its text", async () => {
    renderPage()
    const meta = (await screen.findAllByRole('link', { name: 'original article' }))[0]!.closest('p')!
    expect(meta.textContent).toContain('Nation')
    expect(meta.className).toContain('text-sm')
    // A researched story's sources line, under it, in the same small type
    expect(screen.getByText('Based on 4 sources: Nation, DW, BBC +1').className).toContain('text-sm')
    expect(screen.getByText('Why it matters for millions.').className).not.toContain('text-sm')
  })

  it('shows a quote and its attribution apart, as the email does', async () => {
    renderPage()
    const quote = await screen.findByText('“A quote.”')
    const attribution = screen.getByText('— Someone')
    expect(quote.closest('blockquote')).toContainElement(attribution)
    expect(quote).not.toContainElement(attribution)
  })

  it('opens the signup dialog from "Get the newsletter by email" at the end of the issue, without leaving the page', async () => {
    renderPage()
    const lastText = await screen.findByText('A quote.', { exact: false })
    const signup = screen.getByRole('button', { name: 'Get the newsletter by email' })
    expect(lastText.compareDocumentPosition(signup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(signup.closest('[data-ai-generated]')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Get the newsletter by email' })).toBeNull()

    fireEvent.click(signup)
    expect(openSubscribe).toHaveBeenCalledTimes(1)
    expect(openSubscribe).toHaveBeenCalledWith({ source: 'newsletter_issue', edition: 'full' })
    // "All issues" still leads to the archive
    expect(screen.getByRole('link', { name: '← All issues' })).toHaveAttribute('href', '/newsletter')
  })

  it("ends with the podcast offer and the podcast's listings, after the issue's text", async () => {
    mockApi.podcast.mockResolvedValue({
      show: { listenLinks: [{ name: 'Spotify', url: 'https://open.spotify.com/show/x' }] },
      episodes: [],
      upliftingShowOpen: false,
    })
    renderPage()
    const spotify = await screen.findByRole('link', { name: 'Listen on Spotify (opens in new tab)' })
    const offer = screen.getByRole('link', { name: 'Try the weekly podcast' })
    expect(screen.getByText('A quote.', { exact: false }).compareDocumentPosition(offer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(offer.compareDocumentPosition(spotify) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(spotify.closest('[data-ai-generated]')).toBeNull()
  })

  describe('the signup under the label', () => {
    const topSignup = () => document.querySelector<HTMLElement>('section[aria-labelledby="issue-signup-heading"]')!

    it('sits after the AI label and before the issue text, outside the AI-written content', async () => {
      renderPage()
      const block = await screen.findByRole('region', { name: 'Get this in your inbox every week' })
      const label = document.querySelector('[data-newsletter-ai-label]')!
      const content = document.querySelector('[data-ai-generated="content"]')!
      expect(label.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(block.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(block.closest('[data-ai-generated]')).toBeNull()
      expect(within(block).getByRole('textbox', { name: 'Email address' })).toBeInTheDocument()
    })

    it.each([
      ['full', 'week-42-2026', SITE_NAME],
      ['uplifting', 'actually-uplifting-week-42-2026', UPLIFTING],
    ] as const)("preselects the issue's own edition (%s)", async (edition, slug, optionName) => {
      mockApi.newsletterIssue.mockResolvedValue({ ...ISSUE, slug, edition })
      renderPage(slug)
      await screen.findByRole('heading', { level: 1 })
      const group = await within(topSignup()).findByRole('group', { name: 'Which edition?' })
      expect(within(group).getByRole('radio', { name: optionName })).toBeChecked()
    })

    it("keeps the edition row's place while the form loads, so the issue under it does not move", async () => {
      let answer: (value: { token: string; editionChoice: boolean }) => void = () => {}
      mockApi.getSubscribeToken.mockReturnValue(new Promise(resolve => (answer = resolve)))
      renderPage()
      await screen.findByRole('heading', { level: 1 })
      expect(topSignup().querySelector('[data-edition-placeholder]')).not.toBeNull()

      answer({ token: 'form-token', editionChoice: true })
      await within(topSignup()).findByRole('group', { name: 'Which edition?' })
      expect(topSignup().querySelector('[data-edition-placeholder]')).toBeNull()
    })

    it("keeps the edition row's place when the editions are closed, so its height never depends on the answer", async () => {
      mockApi.getSubscribeToken.mockResolvedValue({ token: 'form-token', editionChoice: false })
      renderPage()
      await screen.findByRole('heading', { level: 1 })
      await waitFor(() => expect(within(topSignup()).getByRole('button', { name: 'Subscribe' })).toBeEnabled())
      expect(topSignup().querySelector('[data-edition-placeholder]')).not.toBeNull()
    })

    it('counts a signup from it as issue_top, apart from the footer dialog', async () => {
      const saEvent = vi.fn()
      vi.stubGlobal('sa_event', saEvent)
      mockApi.subscribe.mockResolvedValue({ success: true, message: 'ok' })
      try {
        renderPage()
        await screen.findByRole('heading', { level: 1 })
        await signUpIn(topSignup())
        await waitFor(() => expect(saEvent).toHaveBeenCalledWith('newsletter_signup_issue_top'))
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('leaves itself out while signups are paused', async () => {
      mockApi.getSubscribeToken.mockRejectedValue(new ApiError(503, 'Newsletter signups are paused.', 'SIGNUPS_PAUSED'))
      renderPage()
      await screen.findByRole('heading', { level: 1 })
      await waitFor(() => expect(topSignup()).toBeNull())
    })

    it.each([
      ['a full issue, editions closed', 'full', false, 'Get this in your inbox every week'],
      ['an Actually Uplifting issue, editions open', 'uplifting', true, 'Get this in your inbox every week'],
      ['an Actually Uplifting issue, editions closed', 'uplifting', false, 'Get the newsletter in your inbox every week'],
    ] as const)("promises the issue's own edition only where a signup gets it: %s", async (_, edition, editionChoice, heading) => {
      mockApi.newsletterIssue.mockResolvedValue({ ...ISSUE, edition })
      mockApi.getSubscribeToken.mockResolvedValue({ token: 'form-token', editionChoice })
      renderPage()
      await screen.findByRole('heading', { level: 1 })
      await waitFor(() => expect(within(topSignup()).getByRole('button', { name: 'Subscribe' })).toBeEnabled())
      expect(screen.getByRole('region', { name: heading })).toBe(topSignup())
    })
  })

  it('opens the signup dialog on Actually Uplifting from an Actually Uplifting issue, wherever the dial is', async () => {
    mockApi.newsletterIssue.mockResolvedValue({ ...ISSUE, slug: 'actually-uplifting-week-42-2026', edition: 'uplifting' })
    renderPage('actually-uplifting-week-42-2026')
    fireEvent.click(await screen.findByRole('button', { name: 'Get the newsletter by email' }))
    expect(openSubscribe).toHaveBeenCalledWith({ source: 'newsletter_issue', edition: 'uplifting' })
  })

  it('offers the podcast after the issue text', async () => {
    renderPage()
    const lastText = await screen.findByText('A quote.', { exact: false })
    const podcast = screen.getByRole('link', { name: 'Try the weekly podcast' })
    expect(podcast.getAttribute('href')).toBe('/podcast')
    expect(lastText.compareDocumentPosition(podcast) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(podcast.closest('[data-ai-generated]')).toBeNull()
  })

  describe('the ask to pass the issue on', () => {
    const ISSUE_URL = `${SITE_URL}/newsletter/week-42-2026`

    function stubClipboard(writeText: (text: string) => Promise<void>) {
      const fn = vi.fn(writeText)
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: fn }, configurable: true })
      return fn
    }

    /** The footer's status region, always on the page so a result is announced. */
    const copyStatus = (copy: HTMLElement) => within(copy.closest('footer')!).getByRole('status')

    afterEach(() => {
      Reflect.deleteProperty(navigator, 'clipboard')
    })

    it('comes first in the card footer, outside the AI-written text, with no AI wording', async () => {
      renderPage()
      const copy = await screen.findByRole('button', { name: 'Copy link' })
      const line = copy.closest('p')!
      expect(line.textContent).toBe("Know someone who'd like this issue? Copy link and send it to them.")
      expect(line.textContent).not.toMatch(/\bAI\b/)
      expect(line.closest('[data-ai-generated]')).toBeNull()
      expect(line.closest('footer')?.firstElementChild).toContainElement(line)
      const allIssues = screen.getByRole('link', { name: '← All issues' })
      expect(line.compareDocumentPosition(allIssues) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(copyStatus(copy).textContent).toBe('')
    })

    it("copies the issue's canonical address, never the browser's, and announces it", async () => {
      const writeText = stubClipboard(() => Promise.resolve())
      renderPage('week-42-2026', '/newsletter/week-42-2026?ref=friend#stories')
      const copy = await screen.findByRole('button', { name: 'Copy link' })

      fireEvent.click(copy)
      await waitFor(() => expect(copyStatus(copy).textContent).toBe('Copied'))
      expect(writeText).toHaveBeenCalledWith(ISSUE_URL)
      await waitFor(() => expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(ISSUE_URL))
    })

    it('announces "Copied" again on a second press', async () => {
      stubClipboard(() => Promise.resolve())
      renderPage()
      const copy = await screen.findByRole('button', { name: 'Copy link' })
      fireEvent.click(copy)
      await waitFor(() => expect(copyStatus(copy).textContent).toBe('Copied'))

      fireEvent.click(copy)
      await waitFor(() => expect(copyStatus(copy).textContent).toBe(''))
      await waitFor(() => expect(copyStatus(copy).textContent).toBe('Copied'))
    })

    it('says how to copy the address by hand when the browser does not copy', async () => {
      stubClipboard(() => Promise.reject(new Error('NotAllowedError')))
      renderPage()
      const copy = await screen.findByRole('button', { name: 'Copy link' })
      fireEvent.click(copy)
      await waitFor(() => expect(copyStatus(copy).textContent).toBe('Could not copy. Please copy the address from your browser.'))
    })
  })

  it('shows the not-found state for an unpublished issue', async () => {
    mockApi.newsletterIssue.mockRejectedValue(new ApiError(404, 'Issue not found'))
    renderPage('draft-issue')
    expect(await screen.findByRole('heading', { name: 'Issue Not Found' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('shows the not-found state and its noindex whatever the prerender flag says, since issue pages are never prerendered', async () => {
    await inPrerenderer(async () => {
      mockApi.newsletterIssue.mockRejectedValue(new ApiError(404, 'Issue not found'))
      renderPage('draft-issue')
      expect(await screen.findByRole('heading', { level: 1, name: 'Issue Not Found' })).toBeInTheDocument()
      await waitFor(() => expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex'))
    })
  })

  it('says the issue could not load right now on any other failure, and loads it in place on "Try again"', async () => {
    mockApi.newsletterIssue.mockRejectedValueOnce(new ApiError(503, 'Service Unavailable'))
    renderPage()

    const heading = await screen.findByRole('heading', { level: 1, name: "This issue couldn't load" })
    expect(screen.getByRole('alert')).toContainElement(heading)
    expect(screen.queryByText(/not found|taken down/i)).toBeNull()
    expect(screen.getByRole('link', { name: '← All issues' })).toHaveAttribute('href', '/newsletter')

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Week 42, 2026' })).toBeInTheDocument()
  })

  it('has no detectable accessibility violations', async () => {
    const { container } = renderPage()
    await screen.findByRole('heading', { level: 1, name: 'Week 42, 2026' })
    expect(await axe(container)).toHaveNoViolations()
  })

  describe("a person's one-off note", () => {
    const NOTE: PublicNewsletterIssue['note'] = {
      signedBy: 'The editors',
      paragraphs: [
        [{ text: 'Thanks for reading this year.' }],
        [{ text: 'Tell us what to cover: ' }, { text: 'https://example.org/ask', href: 'https://example.org/ask' }, { text: '.' }],
      ],
    }

    it('shows it after the AI label and before the AI-written text, outside it, with no AI badge and its link', async () => {
      mockApi.newsletterIssue.mockResolvedValue({ ...ISSUE, note: NOTE })
      renderPage()
      const heading = await screen.findByRole('heading', { level: 2, name: 'A note from The editors' })
      const block = heading.closest('[data-person-note]')!
      const label = screen.getByText(ISSUE.aiLabel.text, { exact: false })
      const intro = screen.getByText('A hopeful week for clean air.')
      expect(label.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(block.compareDocumentPosition(intro) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(block.closest('[data-ai-generated]')).toBeNull()
      expect(block.querySelector('[data-ai-generated]')).toBeNull()
      expect(within(block as HTMLElement).queryByText('AI')).toBeNull()
      expect(within(block as HTMLElement).getByText('Thanks for reading this year.')).toBeInTheDocument()
      expect(within(block as HTMLElement).getByRole('link', { name: 'https://example.org/ask' })).toHaveAttribute('href', 'https://example.org/ask')
    })

    it('shows nothing of a note for an issue without one', async () => {
      renderPage()
      await screen.findByRole('heading', { level: 1, name: 'Week 42, 2026' })
      expect(document.querySelector('[data-person-note]')).toBeNull()
      expect(screen.queryByText(/A note from/)).toBeNull()
    })

    it('has no detectable accessibility violations with a note', async () => {
      mockApi.newsletterIssue.mockResolvedValue({ ...ISSUE, note: NOTE })
      const { container } = renderPage()
      await screen.findByRole('heading', { level: 2, name: 'A note from The editors' })
      expect(await axe(container)).toHaveNoViolations()
    })
  })
})
