import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import type { PublicOverviewList, PublicStory } from '@shared/types'
import { makeStory } from '../test/stories'
import { listItem, oldListItem } from '../test/overviews'
import type { ServedOverviewListItem } from '../lib/ongoing-served'
import { focusRingProblems } from '../test/classes'
import { inPrerenderer } from '../test/prerenderer'

const mockApi = vi.hoisted(() => ({ issues: { get: vi.fn() }, stories: { list: vi.fn() }, overviews: { list: vi.fn() } }))
vi.mock('../lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  publicApi: mockApi,
}))

import { ApiError, type PublicIssue } from '../lib/api'
import { PositivityProvider, usePositivity } from '../contexts/PositivityContext'
import IssuePage from './IssuePage'

function makeIssue(slug: string, name: string): PublicIssue {
  return {
    id: slug,
    name,
    slug,
    description: `${name} description`,
    intro: `${name} intro`,
    evaluationIntro: '',
    evaluationCriteria: [],
    sourceNames: [],
    makeADifference: [],
    parentId: null,
    children: [],
    parent: null,
  }
}

const ISSUES: Record<string, PublicIssue> = {
  'planet-climate': makeIssue('planet-climate', 'Planet & Climate'),
  'human-development': makeIssue('human-development', 'Human Development'),
}

function page(stories: PublicStory[], pageNumber = 1, totalPages = 1) {
  return { data: stories, total: stories.length * totalPages, page: pageNumber, pageSize: 12, totalPages }
}

const climateStory = makeStory({ id: 'climate', slug: 'climate', title: 'Climate headline' })
const climateStory2 = makeStory({ id: 'climate-2', slug: 'climate-2', title: 'Second page headline' })

/** A request that stays unanswered until the test answers it. */
function pending<T>() {
  let answer: (value: T) => void = () => {}
  const promise = new Promise<T>(resolve => (answer = resolve))
  return { promise, answer }
}

function renderIssue(slug = 'planet-climate', search = '') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[`/issues/${slug}${search}`]}>
        <QueryClientProvider client={client}>
          <Link to="/issues/human-development">Go to Human Development</Link>
          <Routes>
            <Route path="/issues/:slug" element={<IssuePage />} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>
    </HelmetProvider>,
  )
}

const EMPTY = 'No stories published yet in this category.'
const storiesFailure = () => screen.findByRole('heading', { level: 2, name: "The stories couldn't load" })

beforeEach(() => {
  vi.clearAllMocks()
  mockApi.issues.get.mockImplementation(async (slug: string) => {
    const issue = ISSUES[slug]
    if (!issue) throw new ApiError(404, 'Issue not found')
    return issue
  })
  mockApi.stories.list.mockResolvedValue(page([climateStory]))
  mockApi.overviews.list.mockResolvedValue({ on: true, overviews: [] })
})

afterEach(() => vi.unstubAllGlobals())

describe('IssuePage when the issue does not load', () => {
  it('says the issue was not found when the API answers 404', async () => {
    renderIssue('no-such-issue')
    expect(await screen.findByRole('heading', { level: 1, name: 'Issue Not Found' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('keeps the not-found view out of search results', async () => {
    renderIssue('no-such-issue')
    await screen.findByRole('heading', { level: 1, name: 'Issue Not Found' })
    await waitFor(() => expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex'))
  })

  it('leaves an issue that exists indexable', async () => {
    renderIssue()
    await screen.findByRole('heading', { level: 1, name: 'Planet & Climate' })
    await waitFor(() => expect(document.head.querySelector('meta[property="og:url"]')).not.toBeNull())
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull()
  })

  it('says the issue could not load right now on any other failure, and loads it in place on "Try again"', async () => {
    mockApi.issues.get.mockRejectedValueOnce(new ApiError(503, 'Service Unavailable'))
    renderIssue()

    const heading = await screen.findByRole('heading', { level: 1, name: "This issue couldn't load" })
    expect(screen.getByRole('alert')).toContainElement(heading)
    expect(screen.queryByText(/not found|does not exist/i)).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Planet & Climate' })).toBeInTheDocument()
  })
})

describe('IssuePage story list', () => {
  it('says the stories could not load, under the issue heading, when the list fails', async () => {
    mockApi.stories.list.mockRejectedValue(new TypeError('Failed to fetch'))
    renderIssue()

    expect(await screen.findByRole('heading', { level: 1, name: 'Planet & Climate' })).toBeInTheDocument()
    const heading = await storiesFailure()
    expect(screen.getByRole('alert')).toContainElement(heading)
    expect(screen.queryByText(EMPTY)).toBeNull()
  })

  it('loads the stories in place when "Try again" succeeds', async () => {
    mockApi.stories.list.mockRejectedValueOnce(new ApiError(500, 'Failed to fetch stories')).mockResolvedValueOnce(page([climateStory]))
    renderIssue()
    await storiesFailure()

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('Climate headline')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows a skeleton, not "no stories", while the list loads', async () => {
    mockApi.stories.list.mockReturnValue(pending().promise)
    const { container } = renderIssue()

    expect(await screen.findByRole('heading', { level: 1, name: 'Planet & Climate' })).toBeInTheDocument()
    expect(container.querySelector('.animate-pulse')).not.toBeNull()
    expect(screen.queryByText(EMPTY)).toBeNull()
  })

  it('says no stories are published only when the API answers with none', async () => {
    mockApi.stories.list.mockResolvedValue(page([]))
    renderIssue()
    expect(await screen.findByText(EMPTY)).toBeInTheDocument()
  })

  it('keeps the current page on screen while the next one loads', async () => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const next = pending<ReturnType<typeof page>>()
    mockApi.stories.list.mockResolvedValueOnce(page([climateStory], 1, 2)).mockReturnValueOnce(next.promise)
    renderIssue()
    await screen.findByText('Climate headline')

    await userEvent.click(screen.getByRole('button', { name: 'Page 2' }))

    await waitFor(() => expect(mockApi.stories.list).toHaveBeenCalledTimes(2))
    expect(screen.getByText('Climate headline')).toBeInTheDocument()
    expect(screen.queryByText(EMPTY)).toBeNull()

    next.answer(page([climateStory2], 2, 2))
    expect(await screen.findByText('Second page headline')).toBeInTheDocument()
    expect(screen.queryByText('Climate headline')).toBeNull()
  })

  it.each([
    ['smoothly', false, 'smooth'],
    ['at once for a reader who asks for less motion', true, 'auto'],
  ] as const)('scrolls to the top %s when another page is picked', async (_, reduce, behavior) => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduce && query === '(prefers-reduced-motion: reduce)', media: query }))
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    mockApi.stories.list.mockResolvedValue(page([climateStory], 1, 2))
    renderIssue()
    await screen.findByText('Climate headline')

    await userEvent.click(screen.getByRole('button', { name: 'Page 2' }))

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior })
  })

  it('after another page is picked, moves focus to the issue heading and says which page shows once it is in', async () => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const next = pending<ReturnType<typeof page>>()
    mockApi.stories.list.mockResolvedValueOnce(page([climateStory], 1, 3)).mockReturnValueOnce(next.promise)
    renderIssue()
    await screen.findByText('Climate headline')
    const heading = screen.getByRole('heading', { level: 1, name: 'Planet & Climate' })
    const status = screen.getByRole('status')

    await userEvent.click(screen.getByRole('button', { name: 'Page 2' }))

    expect(heading).toHaveFocus()
    expect(status).toBeEmptyDOMElement()

    next.answer(page([climateStory2], 2, 3))
    await waitFor(() => expect(status).toHaveTextContent('Page 2 of 3'))
    expect(screen.getByText('Second page headline')).toBeInTheDocument()
    expect(heading).toHaveFocus()
  })

  it('keeps the failure and the focused button, not the previous page, while a failed page is tried again', async () => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const retry = pending<ReturnType<typeof page>>()
    mockApi.stories.list
      .mockResolvedValueOnce(page([climateStory], 1, 2))
      .mockRejectedValueOnce(new ApiError(503, 'Service Unavailable'))
      .mockReturnValueOnce(retry.promise)
    renderIssue()
    await screen.findByText('Climate headline')
    await userEvent.click(screen.getByRole('button', { name: 'Page 2' }))
    await storiesFailure()
    const button = screen.getByRole('button', { name: 'Try again' })

    await userEvent.click(button)

    expect(await screen.findByRole('button', { name: 'Trying again...' })).toBe(button)
    expect(button).toHaveFocus()
    expect(screen.queryByText('Climate headline')).toBeNull()

    retry.answer(page([climateStory2], 2, 2))
    expect(await screen.findByText('Second page headline')).toBeInTheDocument()
  })

  it("never shows another issue's stories while the new issue's load", async () => {
    renderIssue()
    await screen.findByText('Climate headline')
    mockApi.stories.list.mockReturnValue(pending().promise)

    await userEvent.click(screen.getByRole('link', { name: 'Go to Human Development' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Human Development' })).toBeInTheDocument()
    expect(screen.queryByText('Climate headline')).toBeNull()
    expect(screen.queryByText(EMPTY)).toBeNull()
  })
})

describe('IssuePage story grid on desktop', () => {
  /** Columns each card grid fills on desktop, and how many columns its cards take. */
  function gridRows(container: HTMLElement) {
    return [...container.querySelectorAll<HTMLElement>('.grid')]
      .filter(grid => /md:grid-cols-\d/.test(grid.className))
      .map(grid => ({
        columns: Number(/md:grid-cols-(\d)/.exec(grid.className)![1]),
        cells: [...grid.children].reduce((sum, child) => sum + (/md:col-span-2/.test(child.className) ? 2 : 1), 0),
      }))
  }

  it.each(Array.from({ length: 12 }, (_, i) => i + 1))('leaves no row part-empty with %i stories on the page', async count => {
    const stories = Array.from({ length: count }, (_, i) => makeStory({ id: `s${i}`, slug: `s${i}`, title: `Story ${i}` }))
    mockApi.stories.list.mockResolvedValue(page(stories))
    const { container } = renderIssue()
    await screen.findByText(`Story ${count - 1}`)

    expect(container.querySelectorAll('article')).toHaveLength(count)
    for (const row of gridRows(container)) expect(row.cells % row.columns).toBe(0)
  })
})

describe('IssuePage head', () => {
  const meta = (selector: string) => document.head.querySelector(selector)?.getAttribute('content')

  it("names the topic's own preview image, with its type, as the backend's link preview does", async () => {
    renderIssue()
    await screen.findByRole('heading', { level: 1, name: 'Planet & Climate' })
    await waitFor(() => expect(meta('meta[property="og:image"]')).toBe('/api/section-images/issues/planet-climate.png'))
    expect(meta('meta[name="twitter:image"]')).toBe('/api/section-images/issues/planet-climate.png')
    expect(meta('meta[property="og:image:type"]')).toBe('image/png')
    expect(meta('meta[property="og:image:width"]')).toBe('1200')
    expect(meta('meta[property="og:image:height"]')).toBe('630')
  })

  const canonical = () => [...document.head.querySelectorAll('link[rel="canonical"]')].map(link => link.getAttribute('href'))

  it('names the topic as its canonical and og:url on the first page', async () => {
    renderIssue('planet-climate', '?page=1')
    await screen.findByRole('heading', { level: 1, name: 'Planet & Climate' })
    await waitFor(() => expect(canonical()).toEqual(['https://actuallyrelevant.news/issues/planet-climate']))
    expect(meta('meta[property="og:url"]')).toBe('https://actuallyrelevant.news/issues/planet-climate')
  })

  it('keeps a later page of the list in its canonical and og:url, as the backend does', async () => {
    mockApi.stories.list.mockResolvedValue(page([climateStory2], 2, 3))
    renderIssue('planet-climate', '?page=2')
    await screen.findByRole('heading', { level: 1, name: 'Planet & Climate' })
    await waitFor(() => expect(canonical()).toEqual(['https://actuallyrelevant.news/issues/planet-climate?page=2']))
    expect(meta('meta[property="og:url"]')).toBe('https://actuallyrelevant.news/issues/planet-climate?page=2')
    expect(await screen.findByText('Second page headline')).toBeInTheDocument()
  })

  it('goes back to the first page when the reader changes the mix, not on arrival', async () => {
    mockApi.stories.list.mockResolvedValue(page([climateStory2], 2, 3))
    function AllUplifting() {
      const { setPositivity } = usePositivity()
      return <button onClick={() => setPositivity(100)}>All uplifting</button>
    }
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <HelmetProvider>
        <MemoryRouter initialEntries={['/issues/planet-climate?page=2']}>
          <QueryClientProvider client={client}>
            <PositivityProvider>
              <AllUplifting />
              <Routes>
                <Route path="/issues/:slug" element={<IssuePage />} />
              </Routes>
            </PositivityProvider>
          </QueryClientProvider>
        </MemoryRouter>
      </HelmetProvider>,
    )
    await screen.findByRole('heading', { level: 1, name: 'Planet & Climate' })
    await waitFor(() => expect(canonical()).toEqual(['https://actuallyrelevant.news/issues/planet-climate?page=2']))

    await userEvent.click(screen.getByRole('button', { name: 'All uplifting' }))
    await waitFor(() => expect(canonical()).toEqual(['https://actuallyrelevant.news/issues/planet-climate']))
  })
})

describe('IssuePage in the prerenderer', () => {
  const WAIT = '[data-prerender-wait]'

  it("holds the snapshot while the topic loads, so the prerendered page carries the topic's head, not the homepage's", async () => {
    await inPrerenderer(async () => {
      const topic = pending<PublicIssue>()
      mockApi.issues.get.mockReturnValue(topic.promise)
      const { container } = renderIssue()
      expect(container.querySelector(WAIT)).not.toBeNull()

      topic.answer(ISSUES['planet-climate']!)
      expect(await screen.findByRole('heading', { level: 1, name: 'Planet & Climate' })).toBeInTheDocument()
      expect(container.querySelector(WAIT)).toBeNull()
      await waitFor(() =>
        expect(document.head.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe('https://actuallyrelevant.news/issues/planet-climate'),
      )
      expect(document.title).toBe('Planet & Climate - Actually Relevant')
      expect(document.head.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe('/api/section-images/issues/planet-climate.png')
    })
  })

  it('bakes no dated stories: the topic header stands over the stories skeleton, and no stories are asked for', async () => {
    await inPrerenderer(async () => {
      const { container } = renderIssue()
      expect(await screen.findByRole('heading', { level: 1, name: 'Planet & Climate' })).toBeInTheDocument()
      expect(container.querySelector(WAIT)).toBeNull()
      expect(container.querySelector('.animate-pulse')).not.toBeNull()
      expect(screen.queryByText('Climate headline')).toBeNull()
      expect(mockApi.stories.list).not.toHaveBeenCalled()
      expect(mockApi.overviews.list).not.toHaveBeenCalled()
      expect(screen.queryByRole('complementary', { name: /Ongoing in/ })).toBeNull()
    })
  })

  it('lets the snapshot go ahead with the skeleton once the topic fails to load, baking in no failure', async () => {
    await inPrerenderer(async () => {
      mockApi.issues.get.mockRejectedValue(new TypeError('Failed to fetch'))
      const { container } = renderIssue()
      await waitFor(() => expect(mockApi.issues.get).toHaveBeenCalled())
      await waitFor(() => expect(container.querySelector(WAIT)).toBeNull())
      expect(container.querySelector('.animate-pulse')).not.toBeNull()
      expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    })
  })

  it('marks nothing outside the prerenderer', () => {
    mockApi.issues.get.mockReturnValue(pending<PublicIssue>().promise)
    const { container } = renderIssue()
    expect(container.querySelector(WAIT)).toBeNull()
  })
})

describe('IssuePage ongoing stories', () => {
  const block = () => screen.findByRole('complementary', { name: 'Ongoing in Planet & Climate' })
  const answer = (overviews: ServedOverviewListItem[]) => mockApi.overviews.list.mockResolvedValue({ on: true, overviews })
  const stories = (n: number) => Array.from({ length: n }, (_, i) => makeStory({ id: `s${i}`, slug: `s${i}`, title: `Story ${i}` }))

  it("asks for the issue's own developments and shows them after the first group of stories, before its divider", async () => {
    answer([listItem('floods', { title: 'Floods in Pakistan' })])
    mockApi.stories.list.mockResolvedValue(page(stories(6)))
    renderIssue()
    const aside = await block()

    expect(mockApi.overviews.list).toHaveBeenCalledWith(undefined, 'planet-climate')
    const articles = screen.getAllByRole('article')
    expect(articles[3]!.compareDocumentPosition(aside) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(aside.compareDocumentPosition(articles[4]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const divider = aside.nextElementSibling
    expect(divider).not.toBeNull()
    expect(divider!.compareDocumentPosition(articles[4]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(aside).getByRole('link', { name: /Floods in Pakistan/ })).toHaveAttribute('href', '/ongoing/floods')
    expect(within(aside).getByRole('link', { name: 'All ongoing stories' })).toHaveAttribute('href', '/ongoing')
  })

  it('shortens its header to "Ongoing" and "All" on a phone, so it stays one line, and keeps the full names for screen readers', async () => {
    answer([listItem('floods', { title: 'Floods in Pakistan' })])
    mockApi.stories.list.mockResolvedValue(page(stories(6)))
    renderIssue()
    const aside = await block()
    const phoneOnly = [...aside.querySelectorAll('.sr-only.sm\\:not-sr-only')]
    expect(phoneOnly.map(s => s.textContent)).toEqual([' in Planet & Climate', ' ongoing stories'])
  })

  it('shows the developments when no story is published at the dial', async () => {
    answer([listItem('floods', { title: 'Floods in Pakistan' })])
    mockApi.stories.list.mockResolvedValue(page([]))
    renderIssue()
    const aside = await block()
    expect(aside.compareDocumentPosition(screen.getByText(EMPTY)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('shows six open developments and folds the rest, the quiet ones counted, behind a button', async () => {
    const open = Array.from({ length: 7 }, (_, i) =>
      listItem(`open-${i}`, { title: `Open ${i}`, lastEntryAt: `2026-11-${String(20 - i).padStart(2, '0')}T08:00:00.000Z` }),
    )
    answer([...open, listItem('quiet', { title: 'Gone quiet one', status: 'quiet' })])
    renderIssue()
    const aside = await block()
    const fold = within(aside).getByRole('button', { name: '+ 2 more, 1 of them quiet' })
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    const folded = document.getElementById(fold.getAttribute('aria-controls') ?? '')!
    expect(folded).not.toBeVisible()
    expect(within(folded).getByText('Gone quiet one')).toBeInTheDocument()
    expect(within(aside).getAllByRole('link', { name: /Open \d/ })).toHaveLength(6)

    await userEvent.click(fold)

    expect(fold).toHaveAttribute('aria-expanded', 'true')
    expect(fold).toHaveAccessibleName('Show fewer')
    expect(folded).toBeVisible()
  })

  it('says nothing is developing and names the last one followed when none is open', async () => {
    answer([listItem('heat', { title: 'European heat records', status: 'quiet' })])
    renderIssue()
    const aside = await block()
    expect(within(aside).getByText('Nothing in this issue is developing right now. The last one we followed:')).toBeInTheDocument()
    expect(within(aside).getByRole('link', { name: /European heat records/ })).toBeInTheDocument()
  })

  it('shows no block, and the stories, for developments an older API listed during a deploy (every issue, no activity)', async () => {
    answer([oldListItem('old-floods', { title: 'Floods in Pakistan' })])
    renderIssue()
    expect(await screen.findByText('Climate headline')).toBeInTheDocument()
    expect(screen.queryByRole('complementary', { name: /Ongoing in/ })).toBeNull()
  })

  it('shows no block, and the stories, when the developments could not load', async () => {
    mockApi.overviews.list.mockRejectedValue(new TypeError('Failed to fetch'))
    renderIssue()
    expect(await screen.findByText('Climate headline')).toBeInTheDocument()
    expect(screen.queryByRole('complementary', { name: /Ongoing in/ })).toBeNull()
  })

  it('holds the stories behind their skeleton until the developments are in, so the block never pushes them down', async () => {
    const list = pending<PublicOverviewList>()
    mockApi.overviews.list.mockReturnValue(list.promise)
    const { container } = renderIssue()
    await screen.findByRole('heading', { level: 1, name: 'Planet & Climate' })
    await waitFor(() => expect(mockApi.stories.list).toHaveBeenCalled())
    expect(container.querySelector('.animate-pulse')).not.toBeNull()
    expect(screen.queryByText('Climate headline')).toBeNull()

    list.answer({ on: true, overviews: [listItem('floods', { title: 'Floods in Pakistan' })] })
    expect(await block()).toBeInTheDocument()
    expect(screen.getByText('Climate headline')).toBeInTheDocument()
  })
})

describe('IssuePage controls', () => {
  it('shows only the brand ring on keyboard focus on the RSS icon, the sub-topics and the about section', async () => {
    mockApi.issues.get.mockResolvedValue({
      ...ISSUES['planet-climate']!,
      children: [{ ...makeIssue('ecosystems', 'Ecosystems'), publishedStoryCount: 2 }],
      makeADifference: [{ label: 'A way to help', url: 'https://example.org/help' }],
    })
    renderIssue()
    await screen.findByText('Climate headline')

    const controls = [
      screen.getByRole('link', { name: 'RSS feed for Planet & Climate' }),
      screen.getByRole('link', { name: 'Ecosystems' }),
      ...screen.getAllByRole('link', { name: /A way to help/, hidden: true }),
      screen.getByText('About Planet & Climate', { selector: 'summary' }),
    ]
    for (const control of controls) expect(focusRingProblems(control)).toEqual([])
  })
})
