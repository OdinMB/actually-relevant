import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { PaginatedResponse, PublicNewsletterIssueSummary } from '@shared/types'
import HomePage from './HomePage'
import { aiMarkers, makeStory, announcedText } from '../test/stories'
import { homepageDev, oldHomepageDev } from '../test/overviews'
import { focusRingProblems } from '../test/classes'
import { PositivityProvider, usePositivity } from '../contexts/PositivityContext'

const mockApi = vi.hoisted(() => ({ newsletterArchive: vi.fn() }))
vi.mock('../lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  publicApi: mockApi,
}))

const hero = makeStory({
  id: 'hero',
  slug: 'hero',
  title: 'Hero headline',
  titleLabel: 'Hero label',
  quote: 'Words from the hero story.',
  quoteAttribution: 'Dr. Hero',
  datePublished: '2026-09-22T00:00:00Z',
  issue: { name: 'Human Development', slug: 'human-development', parent: null },
})
const card = makeStory({
  id: 'card',
  slug: 'card',
  title: 'Card headline',
  titleLabel: 'Card label',
  datePublished: '2026-09-21T00:00:00Z',
  issue: { name: 'Human Development', slug: 'human-development', parent: null },
})
const other = makeStory({ id: 'other', slug: 'other', title: 'Other headline', titleLabel: 'Other label' })

/** The hero's analysis points: none by default, so the hero shows its quote. */
const heroReasons = vi.hoisted(() => ({ current: null as string | null }))
/** Fields laid over the hero: none by default. */
const heroExtra = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))
/** The homepage's open ongoing stories: none by default. */
const homepageOngoing = vi.hoisted(() => ({ current: [] as unknown[] }))
/** Planet & Climate's stories after `other`: none by default. */
const planetMore = vi.hoisted(() => ({ current: [] as unknown[] }))

vi.mock('../hooks/useHomepageData', () => ({
  useHomepageData: () => ({
    isLoading: false,
    data: {
      issues: [
        { id: 'i1', name: 'Human Development', slug: 'human-development' },
        { id: 'i2', name: 'Planet & Climate', slug: 'planet-climate' },
      ],
      storiesByIssue: {
        'human-development': { uplifting: [], calm: [{ ...hero, relevanceReasons: heroReasons.current, ...heroExtra.current }, card], negative: [] },
        'planet-climate': { uplifting: [], calm: [other, ...planetMore.current], negative: [] },
      },
      ongoing: homepageOngoing.current,
    },
  }),
}))

const openSubscribe = vi.hoisted(() => vi.fn())
vi.mock('../components/SubscribeProvider', () => ({
  useSubscribe: () => ({ openSubscribe }),
}))

const NOW = new Date('2026-10-25T09:00:00Z')
const DAY_MS = 24 * 60 * 60 * 1000

function archive(...issues: { slug: string; title: string; daysAgo: number; storyCount: number }[]): PaginatedResponse<PublicNewsletterIssueSummary> {
  return {
    data: issues.map(({ daysAgo, ...rest }) => ({ ...rest, edition: 'full', publishedAt: new Date(NOW.getTime() - daysAgo * DAY_MS).toISOString() })),
    total: issues.length,
    page: 1,
    pageSize: 20,
    totalPages: issues.length > 0 ? 1 : 0,
  }
}

let queryClient: QueryClient

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  mockApi.newsletterArchive.mockReset().mockResolvedValue(archive())
  openSubscribe.mockReset()
  heroReasons.current = null
  heroExtra.current = {}
  homepageOngoing.current = []
  planetMore.current = []
})

afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
})

/** Stand-in for the slider: one button per dial position. */
function DialButtons() {
  const { setPositivity } = usePositivity()
  return (
    <>
      {[75, 100].map(value => (
        <button key={value} type="button" onClick={() => setPositivity(value)}>
          Dial to {value}
        </button>
      ))}
    </>
  )
}

function renderHome(path = '/', withDial = false) {
  return render(
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[path]}>
          <PositivityProvider>
            {withDial && <DialButtons />}
            <HomePage />
          </PositivityProvider>
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  )
}

/** Waits until the archive request has answered or failed. */
async function archiveSettled() {
  await waitFor(() => expect(['success', 'error']).toContain(queryClient.getQueryState(['public-newsletter-archive', 1, 'full'])?.status))
}

describe('HomePage newsletter card', () => {
  const newsletterLinks = () => screen.queryAllByRole('link').filter(link => link.getAttribute('href')?.startsWith('/newsletter'))

  it("leads to the latest issue's web edition in one link, named by its visible text", async () => {
    mockApi.newsletterArchive.mockResolvedValue(
      archive(
        { slug: 'week-43-2026', title: 'Week 43, 2026', daysAgo: 1, storyCount: 6 },
        { slug: 'week-42-2026', title: 'Week 42, 2026', daysAgo: 8, storyCount: 5 },
      ),
    )
    renderHome()

    const card = await screen.findByRole('link', { name: 'This week’s newsletter Week 43, 2026 · 6 stories' })
    expect(card).toHaveAttribute('href', '/newsletter/week-43-2026')
    expect(newsletterLinks()).toEqual([card])
    expect(focusRingProblems(card)).toEqual([])
  })

  it('opens the signup dialog from "Get it by email" beside the issue, on phones as on wider screens', async () => {
    mockApi.newsletterArchive.mockResolvedValue(archive({ slug: 'week-43-2026', title: 'Week 43, 2026', daysAgo: 1, storyCount: 6 }))
    renderHome()

    const card = await screen.findByRole('link', { name: /^This week’s newsletter/ })
    const signup = screen.getByRole('button', { name: 'Get it by email' })
    // Inside the card, after the link to the issue
    expect(screen.getByTestId('latest-issue-slot')).toContainElement(signup)
    expect(card.compareDocumentPosition(signup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Nothing hides it below a breakpoint (jsdom applies no media queries, so the classes stand in)
    for (let el: HTMLElement | null = signup; el && el !== screen.getByTestId('latest-issue-slot'); el = el.parentElement) {
      expect(el.className).not.toMatch(/(^|\s)hidden(\s|$)/)
    }
    expect(focusRingProblems(signup)).toEqual([])

    signup.click()
    expect(openSubscribe).toHaveBeenCalledTimes(1)
  })

  it('calls an issue a week old or older the latest, not this week’s', async () => {
    mockApi.newsletterArchive.mockResolvedValue(archive({ slug: 'week-40-2026', title: 'Week 40, 2026', daysAgo: 20, storyCount: 1 }))
    renderHome()

    expect(await screen.findByRole('link', { name: 'Latest newsletter Week 40, 2026 · 1 story' })).toHaveAttribute('href', '/newsletter/week-40-2026')
  })

  it('asks for the full newsletter’s newest issue on the main site, and for the newest Actually Uplifting issue inside that edition', async () => {
    mockApi.newsletterArchive.mockResolvedValue(archive({ slug: 'week-43-2026', title: 'Week 43, 2026', daysAgo: 1, storyCount: 4 }))
    const { unmount } = renderHome()
    await screen.findByRole('link', { name: /^This week’s newsletter/ })
    expect(mockApi.newsletterArchive).toHaveBeenLastCalledWith(1, 'full')
    unmount()

    // (This file's stories are all calm, so the edition shows no section to put the card above)
    renderHome('/?mix=uplifting')
    await waitFor(() => expect(mockApi.newsletterArchive).toHaveBeenLastCalledWith(1, 'uplifting'))
  })

  it('switches edition as the dial moves into Actually Uplifting and back out, without a reload', async () => {
    mockApi.newsletterArchive.mockImplementation((_page: number, edition: string) =>
      Promise.resolve(
        edition === 'uplifting'
          ? archive({ slug: 'actually-uplifting-week-43-2026', title: 'Uplifting week 43', daysAgo: 1, storyCount: 3 })
          : archive({ slug: 'week-43-2026', title: 'Week 43, 2026', daysAgo: 1, storyCount: 10 }),
      ),
    )
    renderHome('/', true)
    expect(await screen.findByRole('link', { name: /^This week’s newsletter Week 43, 2026/ })).toHaveAttribute('href', '/newsletter/week-43-2026')

    await act(async () => screen.getByRole('button', { name: 'Dial to 100' }).click())
    await waitFor(() => expect(mockApi.newsletterArchive).toHaveBeenLastCalledWith(1, 'uplifting'))

    await act(async () => screen.getByRole('button', { name: 'Dial to 75' }).click())
    expect(await screen.findByRole('link', { name: /^This week’s newsletter Week 43, 2026/ })).toHaveAttribute('href', '/newsletter/week-43-2026')
    expect(screen.queryByRole('link', { name: /Uplifting week 43/ })).toBeNull()
  })

  it.each([
    ['no issue is published', () => mockApi.newsletterArchive.mockResolvedValue(archive())],
    ['the archive fails to load', () => mockApi.newsletterArchive.mockRejectedValue(new Error('Network error'))],
  ])('is not shown when %s, and says nothing about it', async (_, arrange) => {
    arrange()
    renderHome()
    await archiveSettled()

    expect(newsletterLinks()).toEqual([])
    expect(screen.queryByText(/newsletter Week/)).toBeNull()
    expect(screen.getByTestId('latest-issue-slot')).toBeEmptyDOMElement()
  })

  it('arrives into a place kept for it above the first section, so it moves nothing already shown', async () => {
    let answer!: (value: PaginatedResponse<PublicNewsletterIssueSummary>) => void
    mockApi.newsletterArchive.mockReturnValue(new Promise(resolve => (answer = resolve)))
    renderHome()

    const slot = screen.getByTestId('latest-issue-slot')
    const firstSection = screen.getByRole('heading', { level: 2, name: 'Human Development' }).closest('section')!
    expect(slot).toBeEmptyDOMElement()
    expect(slot.compareDocumentPosition(firstSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    await act(async () => answer(archive({ slug: 'week-43-2026', title: 'Week 43, 2026', daysAgo: 1, storyCount: 6 })))

    const card = await screen.findByRole('link', { name: /^This week’s newsletter/ })
    expect(screen.getByTestId('latest-issue-slot')).toBe(slot)
    expect(slot).toContainElement(card)
    // The slot takes the place of the first section's top margin (jsdom can't measure, so the classes stand in)
    // On phones the card's two rows (the link, then "Get it by email") are 115px; the slot keeps 136
    expect(slot).toHaveClass('min-h-[8.5rem]', 'md:min-h-28')
    expect(firstSection).not.toHaveClass('mt-14')
  })
})

describe('HomePage hero teaser', () => {
  it("shows the first analysis point's first two sentences as plain text, without its lead-in label", () => {
    heroReasons.current =
      '- **Scale:** Power is _one_ of the [largest](https://example.org/data) sources of CO_2 and NO_x. It is growing. It is costly.\n- Second point.'
    const { container } = renderHome()
    const teaser = container.querySelector<HTMLElement>('.hero-section p.text-lg')!
    expect(teaser).toHaveTextContent(/^Power is one of the largest sources of CO_2 and NO_x\. It is growing\.$/)
    expect(within(container.querySelector<HTMLElement>('.hero-section')!).queryByText('Words from the hero story.', { exact: false })).toBeNull()
  })
})

describe('HomePage ongoing stories', () => {
  const dev = (slug: string, section: string, over: Parameters<typeof homepageDev>[1] = {}) => homepageDev(slug, { section, stories: 5, ...over })
  const sectionOf = (name: string) => screen.getByRole('heading', { level: 2, name }).closest('section')!

  it("lists every one of a section's developments under its grid, with every open one counted, and takes no story's slot", () => {
    homepageOngoing.current = ['a', 'b', 'c'].map(slug => dev(slug, 'planet-climate'))
    renderHome()
    const section = sectionOf('Planet & Climate')
    const list = within(section).getByRole('complementary', { name: 'More ongoing in Planet & Climate' })
    expect(list).toHaveAttribute('data-ai-generated', 'overview')
    expect(within(list).getAllByRole('listitem')).toHaveLength(3)
    const first = within(list).getByRole('link', { name: /Development a/ })
    expect(first).toHaveAttribute('href', '/ongoing/a')
    expect(focusRingProblems(first)).toEqual([])
    expect(within(list).getByRole('link', { name: 'All 3 ongoing stories' })).toHaveAttribute('href', '/ongoing')
    expect(within(section).queryByRole('article', { name: /Development/ })).toBeNull()
  })

  it('leaves out a development only when a story the section shows is in it, not one the layout cuts', () => {
    // Layout B shows four: `other` and three more; the fifth story, in "glaciers", is not shown
    planetMore.current = ['p1', 'p2', 'p3', 'p4'].map((id, i) =>
      makeStory({
        id,
        slug: id,
        title: `Planet ${id}`,
        datePublished: `2026-09-1${5 - i}T00:00:00Z`,
        overview: i === 3 ? { slug: 'glaciers', title: 'Development glaciers' } : null,
      }),
    )
    homepageOngoing.current = [dev('glaciers', 'planet-climate')]
    renderHome()
    const section = sectionOf('Planet & Climate')
    expect(within(section).queryByRole('heading', { name: 'Planet p4' })).toBeNull()
    expect(within(section).getByRole('complementary', { name: 'More ongoing in Planet & Climate' })).toHaveTextContent(/Development glaciers/)
  })

  it('gives every section its own list, the one with a single development too', () => {
    homepageOngoing.current = [dev('people', 'human-development'), dev('glaciers', 'planet-climate')]
    renderHome()
    expect(within(sectionOf('Human Development')).getByRole('complementary', { name: 'More ongoing in Human Development' })).toHaveTextContent(
      /Development people/,
    )
    expect(within(sectionOf('Planet & Climate')).getByRole('complementary', { name: 'More ongoing in Planet & Climate' })).toHaveTextContent(
      /Development glaciers/,
    )
  })

  it('shows no ongoing block, and does not fail, for developments an older API served during a deploy', () => {
    homepageOngoing.current = [oldHomepageDev('old-a'), oldHomepageDev('old-b')]
    renderHome()
    expect(screen.getByRole('heading', { level: 2, name: 'Planet & Climate' })).toBeInTheDocument()
    expect(screen.queryByRole('complementary', { name: /More ongoing/ })).toBeNull()
  })

  it('shows neither block where no development qualifies, nor once the dial leaves none (which ones do is ongoing-blocks.test.ts)', async () => {
    homepageOngoing.current = [dev('elsewhere', 'science-technology')]
    const { unmount } = renderHome()
    expect(document.querySelector('[data-ai-generated="overview"]')).toBeNull()
    unmount()

    homepageOngoing.current = [dev('alarming', 'planet-climate', { latestTone: 'negative' }), dev('also', 'planet-climate', { latestTone: 'negative' })]
    renderHome('/', true)
    expect(screen.getByRole('complementary', { name: 'More ongoing in Planet & Climate' })).toBeInTheDocument()
    await act(async () => screen.getByRole('button', { name: 'Dial to 75' }).click())
    expect(screen.getByRole('link', { name: /Other headline/ })).toBeInTheDocument()
    expect(document.querySelector('[data-ai-generated="overview"]')).toBeNull()
  })
})

describe('HomePage hero extras', () => {
  it("shows a researched hero's extra sources on its source line, linking to its Sources list", () => {
    heroExtra.current = { sources: { count: 3, outlets: ['DW', 'BBC', 'PBS'].map(name => ({ name, host: null, url: null })) } }
    const { container } = renderHome()
    const heroSection = container.querySelector<HTMLElement>('.hero-section')!
    expect(within(heroSection).getByTestId('card-sources')).toHaveAttribute('href', '/stories/hero#sources')
  })

  it('tags the hero "Ongoing" and shows its ongoing story in the full foot below its intro, with no AI badge of its own', () => {
    heroExtra.current = { overview: homepageDev('hero-dev', { title: 'Hero development' }) }
    const { container } = renderHome()
    const heroSection = container.querySelector<HTMLElement>('.hero-section')!
    expect(within(heroSection).getByText('ONGOING')).toBeInTheDocument()
    const foot = heroSection.querySelector<HTMLElement>('[data-ai-generated="overview"]')!
    expect(foot).toHaveTextContent(/^Part of an ongoing story/)
    expect(within(foot).queryByText('AI')).toBeNull()
    const link = within(foot).getByRole('link', { name: 'Hero development' })
    expect(link).toHaveAttribute('href', '/ongoing/hero-dev')
    const quote = within(heroSection).getByText('Words from the hero story.', { exact: false })
    expect(quote.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('shows neither without sources or an ongoing story', () => {
    const { container } = renderHome()
    const heroSection = container.querySelector<HTMLElement>('.hero-section')!
    expect(within(heroSection).queryByTestId('card-sources')).toBeNull()
    expect(heroSection.querySelector('a[href^="/ongoing/"]')).toBeNull()
  })
})

describe('HomePage hero markers', () => {
  const heroMarkers = (container: HTMLElement) => aiMarkers(container.querySelector<HTMLElement>('.hero-section')!)

  it('marks the title label, the headline and the quote with its attribution by the API fields they come from', () => {
    const { container } = renderHome()
    expect(heroMarkers(container)).toEqual(['span titleLabel', 'h1 title', 'blockquote quote quoteAttribution'])
    expect(screen.getByRole('heading', { level: 1, name: 'Hero headline' })).toHaveAttribute('data-ai-generated', 'title')
  })

  it('marks the first analysis point as `relevanceReasons` where it stands in for the quote', () => {
    heroReasons.current = '- First point. It matters.\n- Second point.'
    const { container } = renderHome()
    expect(heroMarkers(container)).toEqual(['span titleLabel', 'h1 title', 'p relevanceReasons'])
  })

  it('marks the summary where the hero has neither points nor a quote', () => {
    heroExtra.current = { quote: null }
    const { container } = renderHome()
    expect(heroMarkers(container)).toEqual(['span titleLabel', 'h1 title', 'p summary'])
  })

  it("leaves the source's own headline unmarked for a hero without an AI title", () => {
    heroExtra.current = { title: null, titleLabel: null }
    const { container } = renderHome()
    expect(screen.getByRole('heading', { level: 1, name: 'Source headline' })).not.toHaveAttribute('data-ai-generated')
    expect(heroMarkers(container)).toEqual(['blockquote quote quoteAttribution'])
  })
})

describe('HomePage AI disclosure', () => {
  it('shows the "AI" badge next to the hero title label, above the headline', () => {
    const { container } = renderHome()
    const heroSection = container.querySelector<HTMLElement>('.hero-section')!
    const row = within(heroSection).getByText('Hero label').parentElement!
    expect(announcedText(row)).toBe('AI-generated Hero label')
    const headline = within(heroSection).getByRole('heading', { level: 1, name: 'Hero headline' })
    expect(row.compareDocumentPosition(headline) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('follows the hero quote attribution with the AI selection note', () => {
    const { container } = renderHome()
    const heroSection = container.querySelector<HTMLElement>('.hero-section')!
    expect(within(heroSection).getByText('— Dr. Hero · chosen by AI, may be translated')).toBeInTheDocument()
  })

  it('badges every story card link', () => {
    renderHome()
    expect(screen.getByRole('link', { name: 'AI-generated Card label Card headline' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'AI-generated Other label Other headline' })).toBeInTheDocument()
  })

  it('shows the pull quote with the "AI" badge inline in the note', () => {
    const { container } = renderHome()
    const footer = container.querySelector('footer')!
    expect(announcedText(footer)).toMatch(/^— .+ · chosen by AI, may be translated$/)
  })
})
