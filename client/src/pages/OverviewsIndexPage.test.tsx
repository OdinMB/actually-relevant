import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { announcedText } from '../test/stories'
import { activityAt, listItem, oldListItem } from '../test/overviews'
import { SITE_URL } from '../config'

const mockApi = vi.hoisted(() => ({ overviews: { list: vi.fn(), get: vi.fn() } }))
vi.mock('../lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  publicApi: mockApi,
}))

import OverviewsIndexPage from './OverviewsIndexPage'

const NOW = new Date('2026-12-03T12:00:00.000Z')
const HUMAN = { name: 'Human Development', slug: 'human-development' }

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={['/ongoing']}>
        <QueryClientProvider client={client}>
          <OverviewsIndexPage />
        </QueryClientProvider>
      </MemoryRouter>
    </HelmetProvider>,
  )
}

const section = (name: string) => screen.getByRole('heading', { level: 2, name }).closest('section') as HTMLElement

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('OverviewsIndexPage', () => {
  it('leads with the busiest open developments, groups the other open ones by area and lists the rest as gone quiet', async () => {
    mockApi.overviews.list.mockResolvedValue({
      on: true,
      overviews: [
        listItem('ebola', { title: 'Ebola in Ituri', area: HUMAN, section: HUMAN, activity: activityAt(NOW, [1, 2, 3, 9]) }),
        listItem('floods', { title: 'Floods in Pakistan', activity: activityAt(NOW, [4]) }),
        listItem('ceasefire', { title: 'Sudan ceasefire talks', activity: activityAt(NOW, [80, 120]) }),
        listItem('heat', { title: 'European heat records', status: 'quiet', lastEntryAt: '2026-08-14T08:00:00.000Z' }),
      ],
    })
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: 'Ongoing Stories' })).toBeInTheDocument()

    const leaders = within(section('Most active now')).getAllByRole('heading', { level: 3 })
    expect(leaders.map(h => announcedText(h))).toEqual(['Ebola in Ituri', 'Floods in Pakistan'])
    // The badge sits in the label row above a large title, as story cards carry theirs
    expect(leaders.map(h => announcedText(h.previousElementSibling!))).toEqual(['AI-generated Human Development', 'AI-generated Planet & Climate'])
    expect(within(section('Most active now')).getByText('4 new')).toBeInTheDocument()

    const developing = section('Also developing')
    expect(within(developing).getByText('1 development in 1 issue area')).toBeInTheDocument()
    expect(within(developing).getByRole('link', { name: /Sudan ceasefire talks/ })).toHaveAttribute('href', '/ongoing/ceasefire')

    expect(within(section('Gone quiet')).getByRole('link', { name: /European heat records/ })).toHaveAttribute('href', '/ongoing/heat')
    await waitFor(() => expect(document.head.querySelector('link[rel="canonical"]')).toHaveAttribute('href', `${SITE_URL}/ongoing`))
  })

  it('marks every AI-written title, each the link to its page', async () => {
    mockApi.overviews.list.mockResolvedValue({
      on: true,
      overviews: [
        listItem('ebola', { title: 'Ebola in Ituri', activity: activityAt(NOW, [1]) }),
        listItem('heat', { title: 'European heat records', status: 'closed', closedReason: 'faded' }),
      ],
    })
    renderPage()
    const link = await screen.findByRole('link', { name: /Ebola in Ituri/ })

    expect(link).toHaveAttribute('href', '/ongoing/ebola')
    const titles = Array.from(document.querySelectorAll('[data-ai-generated="title"]')).map(t => announcedText(t))
    expect(titles).toEqual(expect.arrayContaining(['Ebola in Ituri', 'AI-generated European heat records', 'Latest of ebola']))
    expect(document.querySelectorAll('[data-ai-generated="overview"]').length).toBeGreaterThanOrEqual(2)
  })

  it('has no "Most active now" when no open development has a story in six weeks', async () => {
    mockApi.overviews.list.mockResolvedValue({
      on: true,
      overviews: [listItem('ceasefire', { title: 'Sudan ceasefire talks', activity: activityAt(NOW, [60]) })],
    })
    renderPage()
    expect(await screen.findByRole('heading', { level: 2, name: 'Developing' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2, name: 'Most active now' })).toBeNull()
  })

  it('shows a phone two cards of an area and the rest behind its "more" button', async () => {
    const quietFor = (slug: string) => listItem(slug, { title: `Story ${slug}`, activity: activityAt(NOW, [70]) })
    mockApi.overviews.list.mockResolvedValue({ on: true, overviews: ['a', 'b', 'c', 'd'].map(quietFor) })
    renderPage()
    const more = await screen.findByRole('button', { name: /2 more in Planet & Climate/ })
    const cards = within(section('Developing')).getAllByRole('listitem')
    expect(cards.map(c => c.classList.contains('hidden'))).toEqual([false, false, true, true])
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(document.getElementById(more.getAttribute('aria-controls') ?? '')).toContainElement(cards[3] ?? null)

    await userEvent.click(more)

    expect(more).toHaveAttribute('aria-expanded', 'true')
    expect(more).toHaveAccessibleName(/Show fewer in Planet & Climate/)
    expect(cards.some(c => c.classList.contains('hidden'))).toBe(false)
  })

  it('shows a development an older API listed (during a deploy) without its activity, and does not fail', async () => {
    mockApi.overviews.list.mockResolvedValue({
      on: true,
      overviews: [oldListItem('old-open', { title: 'Old open one' }), oldListItem('old-quiet', { title: 'Old quiet one', status: 'quiet' })],
    })
    renderPage()
    expect(await screen.findByRole('link', { name: /Old open one/ })).toHaveAttribute('href', '/ongoing/old-open')
    expect(screen.getByRole('link', { name: /Old quiet one/ })).toHaveAttribute('href', '/ongoing/old-quiet')
  })

  it('says so when none is public right now', async () => {
    mockApi.overviews.list.mockResolvedValue({ on: true, overviews: [] })
    renderPage()
    expect(await screen.findByText('No ongoing stories right now.')).toBeInTheDocument()
  })

  it('is not found, with noindex, while overviews are switched off', async () => {
    mockApi.overviews.list.mockResolvedValue({ on: false, overviews: [] })
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: 'Page Not Found' })).toBeInTheDocument()
    await waitFor(() => expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex'))
  })
})
