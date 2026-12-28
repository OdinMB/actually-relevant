import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation, useNavigationType } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import type { PublicStory } from '@shared/types'
import { makeStory, announcedText } from '../test/stories'
import { focusRingProblems } from '../test/classes'

const mockApi = vi.hoisted(() => ({ homepage: vi.fn() }))
vi.mock('../lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  publicApi: mockApi,
}))

vi.mock('../components/SubscribeProvider', () => ({
  useSubscribe: () => ({ openSubscribe: vi.fn() }),
}))

import { PositivityProvider } from '../contexts/PositivityContext'
import { BRAND } from '../config'
import { SITE_PROFILE } from '../siteProfile'
import HomePage from './HomePage'

// The site's own topics, which the homepage lays its sections out by, in their order
const ISSUES = SITE_PROFILE.topics.map((topic, i) => ({ id: `i${i + 1}`, name: topic.name, slug: topic.slug }))
const NAMES = ISSUES.map(issue => issue.name)
const LAST = ISSUES.length - 1
type Buckets = { uplifting: PublicStory[]; calm: PublicStory[]; negative: PublicStory[] }
const none: Buckets = { uplifting: [], calm: [], negative: [] }

function story(id: string, day: number, emotionTag: PublicStory['emotionTag']): PublicStory {
  return makeStory({ id, slug: id, title: `${id} headline`, titleLabel: `${id} label`, emotionTag, datePublished: `2026-09-${day}T00:00:00Z` })
}

/** The homepage response with each topic's stories, by the topic's place in the profile's list. */
function homepage(byIndex: Record<number, Partial<Buckets>>) {
  return {
    issues: ISSUES,
    storiesByIssue: Object.fromEntries(ISSUES.map((issue, i) => [issue.slug, { ...none, ...byIndex[i] }])),
  }
}

function LocationProbe() {
  const location = useLocation()
  return (
    <>
      <div data-testid="location">{location.pathname + location.search}</div>
      <div data-testid="navigation-type">{useNavigationType()}</div>
    </>
  )
}

function renderHome(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[url]}>
        <QueryClientProvider client={client}>
          <PositivityProvider>
            <HomePage />
            <LocationProbe />
          </PositivityProvider>
        </QueryClientProvider>
      </MemoryRouter>
    </HelmetProvider>,
  )
}

const NOTE = 'This mix of news has no stories right now. Show the balanced mix'
const EMPTY = 'No stories published yet. Check back soon.'
const SUPPORT = 'Free. Independent. No ads.'
// The newsletter banner's line inside the uplifting edition, where these tests' mix is
const NEWSLETTER = `${BRAND.upliftingEdition}, once a week.`
const sectionHeadings = () => screen.queryAllByRole('heading', { level: 2 }).map(h => h.textContent)
const section = (name: string) => screen.getByRole('heading', { level: 2, name }).closest('section')!
const precedes = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0

/** Stories in every issue, none of them uplifting */
const NO_UPLIFTING = homepage(
  Object.fromEntries(
    ISSUES.map((_, i) => [
      i,
      i === 0
        ? { calm: [story('calm-1', 22, 'calm'), story('calm-2', 21, 'calm')] }
        : i === LAST
          ? { calm: [story(`calm-${i}`, 22 - i, 'calm')] }
          : { negative: [story(`heavy-${i}`, 22 - i, i % 2 ? 'frustrating' : 'scary')] },
    ]),
  ),
)

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
})

describe('HomePage when the mix leaves it with no stories', () => {
  it('says so in a short note with one link to the balanced mix, and shows nothing else', async () => {
    mockApi.homepage.mockResolvedValue(NO_UPLIFTING)
    renderHome('/?mix=uplifting')

    const note = await screen.findByRole('status')
    expect(announcedText(note)).toBe(NOTE)
    const link = within(note).getByRole('link', { name: 'Show the balanced mix' })
    expect(link).toHaveAttribute('href', '/?mix=balanced')
    expect(link).toHaveClass('underline')
    expect(focusRingProblems(link)).toEqual([])

    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(sectionHeadings()).toEqual([])
    expect(screen.queryByTestId('newsletter-slot')).toBeNull()
    expect(screen.queryByText(SUPPORT)).toBeNull()
    expect(screen.queryByText(NEWSLETTER)).toBeNull()
    expect(screen.queryByText(EMPTY)).toBeNull()
  })

  it('shows the balanced mix in place when the link is followed', async () => {
    mockApi.homepage.mockResolvedValue(NO_UPLIFTING)
    renderHome('/?mix=uplifting')

    await userEvent.click(await screen.findByRole('link', { name: 'Show the balanced mix' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'calm-1 headline' })).toBeInTheDocument()
    expect(sectionHeadings()).toEqual(NAMES)
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/\?mix=balanced$/)
    expect(screen.getByTestId('navigation-type')).toHaveTextContent('REPLACE')
    expect(localStorage.getItem('ar-positivity')).toBe('50')
    expect(mockApi.homepage).toHaveBeenCalledTimes(1)
  })

  it.each(['/uplifting', '/uplifting/'])('leaves the landing page at %s for the homepage as a new history entry', async url => {
    mockApi.homepage.mockResolvedValue(NO_UPLIFTING)
    renderHome(url)

    await userEvent.click(await screen.findByRole('link', { name: 'Show the balanced mix' }))

    expect(screen.getByTestId('location')).toHaveTextContent(/^\/\?mix=balanced$/)
    expect(screen.getByTestId('navigation-type')).toHaveTextContent('PUSH')
  })

  it('keeps the other parameters of the address in the link', async () => {
    mockApi.homepage.mockResolvedValue(NO_UPLIFTING)
    renderHome('/?ref=feed&mix=uplifting')

    expect(await screen.findByRole('link', { name: 'Show the balanced mix' })).toHaveAttribute('href', '/?ref=feed&mix=balanced')
  })

  it('also shows the note when the mix comes from the stored preference, not the address', async () => {
    localStorage.setItem('ar-positivity', '100')
    mockApi.homepage.mockResolvedValue(NO_UPLIFTING)
    renderHome('/')

    expect(announcedText(await screen.findByRole('status'))).toBe(NOTE)
  })

  it('says no stories are published, not that the mix has none, when the API answered with none', async () => {
    mockApi.homepage.mockResolvedValue(homepage({}))
    renderHome('/?mix=uplifting')

    expect(await screen.findByText(EMPTY)).toBeInTheDocument()
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Show the balanced mix' })).toBeNull()
  })
})

describe('HomePage when the mix leaves some sections with no stories', () => {
  // Three sections shown under a hidden first one, for the banners after the second and the third: four topics or more
  it.runIf(ISSUES.length >= 4)('shows only the sections with stories, and lays out and places its banners by those', async () => {
    mockApi.homepage.mockResolvedValue(
      homepage({
        0: { calm: [story('calm-1', 30, 'calm')] },
        1: { uplifting: [story('up-1', 29, 'uplifting'), story('up-2', 28, 'uplifting')] },
        2: { uplifting: [story('up-3', 27, 'uplifting')] },
        3: { uplifting: [story('up-4', 26, 'uplifting')] },
      }),
    )
    renderHome('/?mix=uplifting')
    const [, second, third, fourth] = NAMES as [string, string, string, string]

    expect(await screen.findByRole('heading', { level: 1, name: 'up-1 headline' })).toBeInTheDocument()
    expect(sectionHeadings()).toEqual([second, third, fourth])
    expect(screen.queryByRole('status')).toBeNull()

    // The first section shown sits under the newsletter button's slot, which takes its top margin
    const slot = screen.getByTestId('newsletter-slot')
    expect(precedes(slot, section(second))).toBe(true)
    expect(section(second)).not.toHaveClass('mt-14')
    expect(section(third)).toHaveClass('mt-14')

    // The support banner follows the second section shown (when the profile has a donation page), the newsletter banner the third
    if (SITE_PROFILE.support) {
      const support = screen.getByText(SUPPORT)
      expect(precedes(section(third), support)).toBe(true)
      expect(precedes(support, section(fourth))).toBe(true)
    } else expect(screen.queryByText(SUPPORT)).toBeNull()
    expect(precedes(section(fourth), screen.getByText(NEWSLETTER))).toBe(true)
  })

  it('ends with the last section shown, with no pull quote after it', async () => {
    // Every topic but the last has uplifting stories, the first two
    const byIndex: Record<number, Partial<Buckets>> = { 0: { uplifting: [story('up-1', 30, 'uplifting'), story('up-2', 29, 'uplifting')] } }
    for (let i = 1; i < LAST; i++) byIndex[i] = { uplifting: [story(`up-${i + 2}`, 29 - i, 'uplifting')] }
    byIndex[LAST] = { calm: [story('calm-1', 26, 'calm')] }
    mockApi.homepage.mockResolvedValue(homepage(byIndex))
    const { container } = renderHome('/?mix=uplifting')

    await screen.findByRole('heading', { level: 1, name: 'up-1 headline' })
    expect(sectionHeadings()).toEqual(NAMES.slice(0, LAST))
    // One pull quote, after the first section; none below the last one shown
    const pullQuotes = container.querySelectorAll('footer')
    expect(pullQuotes).toHaveLength(1)
    expect(precedes(section(NAMES[0]!), pullQuotes[0]!)).toBe(true)
    expect(precedes(pullQuotes[0]!, section(NAMES[1]!))).toBe(true)
  })

  it('shows the one story a mix has as the hero, and says nothing about the rest', async () => {
    mockApi.homepage.mockResolvedValue(
      homepage({
        0: { uplifting: [story('up-1', 30, 'uplifting')] },
        1: { calm: [story('calm-1', 29, 'calm')] },
      }),
    )
    renderHome('/?mix=uplifting')

    expect(await screen.findByRole('heading', { level: 1, name: 'up-1 headline' })).toBeInTheDocument()
    expect(sectionHeadings()).toEqual([])
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByText(EMPTY)).toBeNull()
  })
})
