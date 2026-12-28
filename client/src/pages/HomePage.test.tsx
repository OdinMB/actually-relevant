import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import HomePage from './HomePage'
import { aiMarkers, makeStory, announcedText } from '../test/stories'
import { homepageDev, oldHomepageDev } from '../test/overviews'
import { focusRingProblems } from '../test/classes'
import { PositivityProvider, usePositivity } from '../contexts/PositivityContext'
import { SITE_PROFILE } from '../siteProfile'

// The page shows the site's own topics: the first two hold stories, the last none
const [FIRST, SECOND] = SITE_PROFILE.topics as [(typeof SITE_PROFILE.topics)[number], (typeof SITE_PROFILE.topics)[number]]
const ELSEWHERE = SITE_PROFILE.topics[SITE_PROFILE.topics.length - 1]!

// The page asks the public API for nothing beyond the mocked homepage data
vi.mock('../lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  publicApi: {},
}))

const hero = makeStory({
  id: 'hero',
  slug: 'hero',
  title: 'Hero headline',
  titleLabel: 'Hero label',
  quote: 'Words from the hero story.',
  quoteAttribution: 'Dr. Hero',
  datePublished: '2026-09-22T00:00:00Z',
  issue: { name: FIRST.name, slug: FIRST.slug, parent: null },
})
const card = makeStory({
  id: 'card',
  slug: 'card',
  title: 'Card headline',
  titleLabel: 'Card label',
  datePublished: '2026-09-21T00:00:00Z',
  issue: { name: FIRST.name, slug: FIRST.slug, parent: null },
})
const other = makeStory({ id: 'other', slug: 'other', title: 'Other headline', titleLabel: 'Other label' })

/** The hero's analysis points: none by default, so the hero shows its quote. */
const heroReasons = vi.hoisted(() => ({ current: null as string | null }))
/** Fields laid over the hero: none by default. */
const heroExtra = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))
/** The homepage's open ongoing stories: none by default. */
const homepageOngoing = vi.hoisted(() => ({ current: [] as unknown[] }))
/** The second topic's stories after `other`: none by default. */
const planetMore = vi.hoisted(() => ({ current: [] as unknown[] }))

vi.mock('../hooks/useHomepageData', () => ({
  useHomepageData: () => ({
    isLoading: false,
    data: {
      issues: [
        { id: 'i1', name: FIRST.name, slug: FIRST.slug },
        { id: 'i2', name: SECOND.name, slug: SECOND.slug },
      ],
      storiesByIssue: {
        [FIRST.slug]: { uplifting: [], calm: [{ ...hero, relevanceReasons: heroReasons.current, ...heroExtra.current }, card], negative: [] },
        [SECOND.slug]: { uplifting: [], calm: [other, ...planetMore.current], negative: [] },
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

let queryClient: QueryClient

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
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

describe('HomePage newsletter button', () => {
  it('puts one "Get the newsletter" button under the hero, before the first section, and it opens the signup dialog', async () => {
    renderHome()

    const slot = await screen.findByTestId('newsletter-slot')
    const signup = within(slot).getByRole('button', { name: 'Get the newsletter' })
    expect(within(slot).queryAllByRole('link')).toEqual([])
    const heroHeading = screen.getByRole('heading', { level: 1, name: 'Hero headline' })
    const firstSection = screen.getByRole('heading', { level: 2, name: FIRST.name }).closest('section')!
    expect(heroHeading.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(slot.compareDocumentPosition(firstSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // The slot takes the place of the first section's top margin (jsdom can't measure, so the classes stand in)
    expect(firstSection).not.toHaveClass('mt-14')
    expect(focusRingProblems(signup)).toEqual([])

    signup.click()
    expect(openSubscribe).toHaveBeenCalledTimes(1)
    expect(openSubscribe).toHaveBeenCalledWith({ source: 'home_button' })
  })

  it("says under the button what the newsletter is, as the button's description, and still links no issue", async () => {
    renderHome()
    const slot = await screen.findByTestId('newsletter-slot')
    const signup = within(slot).getByRole('button', { name: 'Get the newsletter' })
    const line = slot.querySelector('p')!
    expect(line).toBeInTheDocument()
    expect(signup.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(signup).toHaveAccessibleDescription(line.textContent!)
    expect(within(slot).queryAllByRole('link')).toEqual([])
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
    homepageOngoing.current = ['a', 'b', 'c'].map(slug => dev(slug, SECOND.slug))
    renderHome()
    const section = sectionOf(SECOND.name)
    const list = within(section).getByRole('complementary', { name: `More ongoing in ${SECOND.name}` })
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
    homepageOngoing.current = [dev('glaciers', SECOND.slug)]
    renderHome()
    const section = sectionOf(SECOND.name)
    expect(within(section).queryByRole('heading', { name: 'Planet p4' })).toBeNull()
    expect(within(section).getByRole('complementary', { name: `More ongoing in ${SECOND.name}` })).toHaveTextContent(/Development glaciers/)
  })

  it('gives every section its own list, the one with a single development too', () => {
    homepageOngoing.current = [dev('people', FIRST.slug), dev('glaciers', SECOND.slug)]
    renderHome()
    expect(within(sectionOf(FIRST.name)).getByRole('complementary', { name: `More ongoing in ${FIRST.name}` })).toHaveTextContent(/Development people/)
    expect(within(sectionOf(SECOND.name)).getByRole('complementary', { name: `More ongoing in ${SECOND.name}` })).toHaveTextContent(/Development glaciers/)
  })

  it('shows no ongoing block, and does not fail, for developments an older API served during a deploy', () => {
    homepageOngoing.current = [oldHomepageDev('old-a'), oldHomepageDev('old-b')]
    renderHome()
    expect(screen.getByRole('heading', { level: 2, name: SECOND.name })).toBeInTheDocument()
    expect(screen.queryByRole('complementary', { name: /More ongoing/ })).toBeNull()
  })

  it('shows neither block where no development qualifies, nor once the dial leaves none (which ones do is ongoing-blocks.test.ts)', async () => {
    homepageOngoing.current = [dev('elsewhere', ELSEWHERE.slug)]
    const { unmount } = renderHome()
    expect(document.querySelector('[data-ai-generated="overview"]')).toBeNull()
    unmount()

    homepageOngoing.current = [dev('alarming', SECOND.slug, { latestTone: 'negative' }), dev('also', SECOND.slug, { latestTone: 'negative' })]
    renderHome('/', true)
    expect(screen.getByRole('complementary', { name: `More ongoing in ${SECOND.name}` })).toBeInTheDocument()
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
