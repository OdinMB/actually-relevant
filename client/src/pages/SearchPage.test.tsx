import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router-dom'
import type { PublicStory } from '@shared/types'
import { HelmetProvider } from 'react-helmet-async'
import colors from 'tailwindcss/colors'
import { makeStory } from '../test/stories'
import { contrastRatio } from '../test/contrast'

const mockApi = vi.hoisted(() => ({ stories: { list: vi.fn() } }))
vi.mock('../lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  publicApi: mockApi,
}))

import SearchPage from './SearchPage'
import { ApiError } from '../lib/api'

const ONE_RESULT = {
  data: [makeStory({ id: 'story-1', slug: 'climate-report', title: 'Climate Change Report' })],
  total: 1,
  page: 1,
  pageSize: 12,
  totalPages: 1,
}
const NO_RESULTS = { data: [], total: 0, page: 1, pageSize: 12, totalPages: 0 }

const AI = { name: 'Artificial Intelligence', slug: 'artificial-intelligence', parent: { name: 'Existential Threats', slug: 'existential-threats' } }
const PLANET = { name: 'Planet & Climate', slug: 'planet-climate', parent: null }
const story = (id: string, over: Parameters<typeof makeStory>[0] = {}) => makeStory({ id, slug: id, title: `Story ${id}`, ...over })
const inOngoing = (id: string, slug: string) => story(id, { overview: { slug, title: `Ongoing ${slug}`, stories: 9 } })
const answer = (data: PublicStory[]) => ({ data, total: data.length, page: 1, pageSize: 100, totalPages: 1 })

const location = () => screen.getByTestId('location').textContent
function LocationProbe() {
  const { pathname, search } = useLocation()
  return (
    <span data-testid="location" hidden>
      {pathname + search}
    </span>
  )
}

function renderSearchPage(initialEntry = '/search?q=climate') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <QueryClientProvider client={queryClient}>
          <SearchPage />
          <LocationProbe />
        </QueryClientProvider>
      </MemoryRouter>
    </HelmetProvider>,
  )
}

/** The hex of an element's `text-` or `bg-` class, white or a shade of Tailwind's neutral. */
function colorOf(el: Element, kind: 'text' | 'bg'): string {
  const classes = [...el.classList].filter(c => new RegExp(`^${kind}-(?:white|neutral-\\d00)$`).test(c))
  expect(classes).toHaveLength(1)
  const name = classes[0]!.slice(kind.length + 1)
  return name === 'white' ? '#ffffff' : colors.neutral[name.slice('neutral-'.length) as keyof typeof colors.neutral]
}

const failure = () => screen.findByRole('heading', { level: 2, name: "The search results couldn't load" })
const GENERIC_HINT = 'The connection may have dropped, or the site is busy right now. Please try again.'
const RATE_LIMIT_HINT = 'Too many searches from this network right now. Please try again in a few minutes.'

describe('SearchPage', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mockApi.stories.list.mockResolvedValue(ONE_RESULT)
  })

  it('renders search results heading with query', async () => {
    renderSearchPage('/search?q=climate')
    expect(await screen.findByRole('heading', { level: 1, name: 'Search results for “climate”' })).toBeInTheDocument()
  })

  it('shows prompt when no query provided', async () => {
    renderSearchPage('/search')
    expect(await screen.findByText('Enter a search term to find stories.')).toBeTruthy()
  })

  it('reports a failed search as an error, not as zero results', async () => {
    mockApi.stories.list.mockRejectedValueOnce(new Error('429'))
    renderSearchPage('/search?q=climate')
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.queryByText(/No results found/)).toBeNull()
    expect(screen.queryByText(/\d+ results?$/)).toBeNull()
  })

  it.each([
    ['the server fails', new ApiError(500, 'Failed to fetch stories')],
    ['the connection drops', new TypeError('Failed to fetch')],
  ])('says the results could not load, under the search heading, when %s', async (_, error) => {
    mockApi.stories.list.mockRejectedValue(error)
    renderSearchPage('/search?q=climate')

    const heading = await failure()
    expect(screen.getByRole('alert')).toContainElement(heading)
    expect(screen.getByRole('alert')).toHaveTextContent(GENERIC_HINT)
    expect(screen.getByRole('heading', { level: 1, name: 'Search results for “climate”' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('says to wait a few minutes when too many searches were made', async () => {
    mockApi.stories.list.mockRejectedValue(new ApiError(429, 'Too many search requests. Please try again later.'))
    renderSearchPage('/search?q=climate')

    const heading = await failure()
    const alert = screen.getByRole('alert')
    expect(alert).toContainElement(heading)
    expect(alert).toHaveTextContent(RATE_LIMIT_HINT)
    expect(alert).not.toHaveTextContent(GENERIC_HINT)
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('keeps saying to wait while "Try again" runs after too many searches', async () => {
    mockApi.stories.list
      .mockRejectedValueOnce(new ApiError(429, 'Too many search requests. Please try again later.'))
      .mockReturnValueOnce(new Promise(() => {}))
    renderSearchPage('/search?q=climate')
    await failure()

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByRole('button', { name: 'Trying again...' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(RATE_LIMIT_HINT)
  })

  it('says the usual line when the next attempt fails for another reason', async () => {
    mockApi.stories.list
      .mockRejectedValueOnce(new ApiError(429, 'Too many search requests. Please try again later.'))
      .mockRejectedValueOnce(new ApiError(500, 'Failed to fetch stories'))
    renderSearchPage('/search?q=climate')
    await failure()

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(GENERIC_HINT))
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('shows the results in place when "Try again" succeeds', async () => {
    mockApi.stories.list.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(ONE_RESULT)
    renderSearchPage('/search?q=climate')
    await failure()

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('1 result')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Climate Change Report/ })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(mockApi.stories.list).toHaveBeenCalledTimes(2)
  })

  it('asks for every result at once, so filtering, sorting and showing more ask nothing again', async () => {
    mockApi.stories.list.mockResolvedValue(answer(Array.from({ length: 12 }, (_, i) => story(`s${i}`, { issue: i % 2 ? AI : PLANET }))))
    renderSearchPage('/search?q=climate')
    await screen.findByText('12 results')
    expect(mockApi.stories.list).toHaveBeenCalledWith({ search: 'climate', page: 1, pageSize: 100 })

    await userEvent.click(screen.getByRole('button', { name: /^Existential Threats/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Newest' }))
    expect(mockApi.stories.list).toHaveBeenCalledTimes(1)
  })

  it('groups the results of one ongoing story where its best-ranked result stood, with no "Ongoing" tag or foot inside, between single stories', async () => {
    mockApi.stories.list.mockResolvedValue(answer([story('a'), inOngoing('b', 'ebola'), story('c'), inOngoing('d', 'ebola'), inOngoing('e', 'floods')]))
    renderSearchPage('/search?q=climate')
    const group = await screen.findByRole('region', { name: 'Ongoing ebola' })
    expect(group).toHaveAttribute('data-ai-generated', 'overview')
    expect(group).toHaveTextContent(/Ongoing story · 9 stories · 2 of your results/)
    expect(within(group).getByRole('link', { name: 'Ongoing ebola' })).toHaveAttribute('href', '/ongoing/ebola')
    expect(
      within(group)
        .getAllByRole('article')
        .map(a => within(a).getByRole('heading').textContent),
    ).toEqual(['Story b', 'Story d'])
    expect(within(group).queryByText('ONGOING')).toBeNull()
    expect(within(group).queryByRole('link', { name: /9 stories/ })).toBeNull()

    const order = [...document.querySelectorAll('article, section[data-ai-generated]')].filter(e => !group.contains(e) || e === group)
    expect(order.map(e => (e === group ? 'group' : within(e as HTMLElement).getByRole('heading').textContent))).toEqual([
      'Story a',
      'group',
      'Story c',
      'Story e',
    ])
    // A lone result of an ongoing story keeps its tag and foot
    const lone = screen.getByRole('heading', { name: 'Story e' }).closest('article')!
    expect(within(lone).getByText('ONGOING')).toBeInTheDocument()
    expect(within(lone).getByRole('link', { name: 'Ongoing floods 9 stories' })).toHaveAttribute('href', '/ongoing/floods')
  })

  it('opens the rest of a group of more than three behind "Show N more from this story"', async () => {
    mockApi.stories.list.mockResolvedValue(answer(['a', 'b', 'c', 'd', 'e'].map(id => inOngoing(id, 'ebola'))))
    renderSearchPage('/search?q=climate')
    const group = await screen.findByRole('region', { name: 'Ongoing ebola' })
    expect(within(group).getAllByRole('article')).toHaveLength(3)
    const more = within(group).getByRole('button', { name: 'Show 2 more from this story' })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(more)
    expect(within(group).getAllByRole('article')).toHaveLength(5)
    expect(within(group).getByRole('button', { name: 'Show fewer' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('filters by section with counts of all the results, and keeps the filter in the address', async () => {
    mockApi.stories.list.mockResolvedValue(answer([story('a', { issue: PLANET }), story('b', { issue: AI }), story('c', { issue: AI })]))
    renderSearchPage('/search?q=climate')
    const all = await screen.findByRole('button', { name: 'All 3' })
    expect(all).toHaveAttribute('aria-pressed', 'true')
    const threats = screen.getByRole('button', { name: 'Existential Threats 2' })
    await userEvent.click(threats)
    expect(threats).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByRole('article').map(a => within(a).getByRole('heading').textContent)).toEqual(['Story b', 'Story c'])
    expect(screen.getByText('2 results')).toBeInTheDocument()
    expect(location()).toMatch(/section=existential-threats/)
  })

  it.each([
    ['All', null],
    ['a section', 'existential-threats'],
  ])("shows each filter's count at 4.5:1 or more on its pill, pressed or not, with %s chosen (WCAG 1.4.3)", async (_, section) => {
    mockApi.stories.list.mockResolvedValue(answer([story('a', { issue: PLANET }), story('b', { issue: AI })]))
    renderSearchPage(section ? `/search?q=climate&section=${section}` : '/search?q=climate')
    const filters = await screen.findByRole('group', { name: 'Filter by section' })
    const pills = within(filters).getAllByRole('button')
    expect(pills.map(p => p.getAttribute('aria-pressed'))).toContain('false')
    for (const pill of pills) {
      const count = pill.querySelector(':scope > span:last-child')!
      expect(count.textContent).toMatch(/^\d+$/)
      expect(contrastRatio(colorOf(count, 'text'), colorOf(pill, 'bg'))).toBeGreaterThanOrEqual(4.5)
    }
  })

  it("leaves the search box's placeholder to the site's one rule, 4.7:1 on white, with no lighter override", async () => {
    renderSearchPage('/search?q=climate')
    const box = await screen.findByRole('searchbox', { name: 'Search stories' })
    expect([...box.classList].filter(c => c.startsWith('placeholder:'))).toEqual([])
  })

  it('sorts newest first on "Newest", and back by best match', async () => {
    mockApi.stories.list.mockResolvedValue(
      answer([story('old', { datePublished: '2026-01-05T00:00:00Z' }), story('new', { datePublished: '2026-11-05T00:00:00Z' })]),
    )
    renderSearchPage('/search?q=climate')
    await screen.findByText('2 results')
    const headings = () => screen.getAllByRole('article').map(a => within(a).getByRole('heading').textContent)
    expect(headings()).toEqual(['Story old', 'Story new'])
    await userEvent.click(screen.getByRole('button', { name: 'Newest' }))
    expect(headings()).toEqual(['Story new', 'Story old'])
    expect(location()).toMatch(/sort=newest/)
    await userEvent.click(screen.getByRole('button', { name: 'Best match' }))
    expect(headings()).toEqual(['Story old', 'Story new'])
  })

  it('shows ten entries, ten more on "Show more results", and moves focus to the first one it adds', async () => {
    mockApi.stories.list.mockResolvedValue(answer(Array.from({ length: 23 }, (_, i) => story(`s${i}`))))
    renderSearchPage('/search?q=climate')
    await screen.findByText('23 results')
    expect(screen.getAllByRole('article')).toHaveLength(10)
    await userEvent.click(screen.getByRole('button', { name: 'Show more results' }))
    expect(screen.getAllByRole('article')).toHaveLength(20)
    expect(screen.getByRole('link', { name: /Story s10/ })).toHaveFocus()
    await userEvent.click(screen.getByRole('button', { name: 'Show more results' }))
    expect(screen.getAllByRole('article')).toHaveLength(23)
    expect(screen.queryByRole('button', { name: 'Show more results' })).toBeNull()
  })

  it('searches again from its own box, keeping the sort', async () => {
    renderSearchPage('/search?q=climate&sort=newest')
    const box = await screen.findByRole('searchbox', { name: 'Search stories' })
    expect(box).toHaveValue('climate')
    await userEvent.clear(box)
    await userEvent.type(box, 'ebola{Enter}')
    await waitFor(() => expect(mockApi.stories.list).toHaveBeenLastCalledWith({ search: 'ebola', page: 1, pageSize: 100 }))
    expect(location()).toBe('/search?q=ebola&sort=newest')
  })

  it('says nothing was found only when the search answers with no results', async () => {
    mockApi.stories.list.mockResolvedValue(NO_RESULTS)
    renderSearchPage('/search?q=nothing')

    expect(await screen.findByText('No results found for “nothing”.')).toBeInTheDocument()
    expect(screen.getByText('0 results')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
