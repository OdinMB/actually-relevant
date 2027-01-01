import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axe } from 'vitest-axe'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import type { PaginatedResponse, PublicStory } from '@shared/types'
import { makeStory } from '../test/stories'
import { inPrerenderer } from '../test/prerenderer'
import type { StoryListParams } from '../lib/api'
import { BRAND, SITE_URL } from '../config'
import { exampleTopic, SITE_PROFILE, type SiteTopic } from '../siteProfile'

const mockApi = vi.hoisted(() => ({ stories: { list: vi.fn(), get: vi.fn() }, getSubscribeToken: vi.fn() }))
vi.mock('../lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  publicApi: mockApi,
}))
// No year has picks unless a test says so, so the rule's tests run on 2026 whatever lib/yearPicks.ts holds
const mockPicks = vi.hoisted(() => ({ byYear: {} as Record<number, YearPicks> }))
vi.mock('../lib/yearPicks', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/yearPicks')>()),
  picksOf: (year: number) => mockPicks.byYear[year] ?? null,
}))

import { ApiError } from '../lib/api'
import { assembleCuratedReview, assembleYearInReview } from '../lib/yearInReview'
import type { YearPicks } from '../lib/yearPicks'
import { _resetBakedData, captureBakedData } from '../lib/bakedData'
import { toJsonLd } from '../lib/structured-data'
import YearInReviewPage from './YearInReviewPage'

/** A top-level topic of the site profile as a story's issue. */
const issueOf = (topic: SiteTopic) => ({ name: topic.name, slug: topic.slug, parent: null })
// The site profile's topics (on this site Human Development, Planet & Climate, Existential Threats, Science & Technology)
const human = issueOf(exampleTopic(0))
const ISSUE = {
  climate: issueOf(exampleTopic(1)),
  human,
  threats: issueOf(exampleTopic(2)),
  science: issueOf(exampleTopic(3)),
  health: { name: 'Health', slug: 'health', parent: { name: human.name, slug: human.slug } },
}
/** A link whose name holds `text`. */
const naming = (text: string) => (name: string) => name.includes(text)

let day = 0
/** A story published in 2026, each one a day later than the one before. */
function story(id: string, relevance: number, overrides: Partial<PublicStory> = {}): PublicStory {
  day += 1
  const date = new Date(Date.UTC(2026, 1, day)).toISOString()
  return makeStory({ id, slug: id, title: `Headline ${id}`, relevance, datePublished: date, emotionTag: 'calm', issue: ISSUE.climate, ...overrides })
}

/** A section none of the areas is: its stories show only as the top story or a month's */
const GENERAL = { name: 'General News', slug: 'general-news', parent: null }
/**
 * A month's own story: rated 8 (below the top story's 9, as high as any other), the newest of its month
 * (the test stories run from 1 February into March) and in no area, so the month takes it and leaves
 * the areas their stories.
 */
const monthPick = (month: 2 | 3) =>
  makeStory({
    id: `m${month}`,
    slug: `m${month}`,
    title: `Headline m${month}`,
    relevance: 8,
    datePublished: `2026-0${month}-${month === 2 ? 28 : 31}T23:00:00Z`,
    emotionTag: 'calm',
    issue: GENERAL,
  })
const MONTH_PICKS = () => [monthPick(2), monthPick(3)]

function page(stories: PublicStory[], total = stories.length, pageNumber = 1, totalPages = 1): PaginatedResponse<PublicStory> {
  return { data: stories, total, page: pageNumber, pageSize: stories.length, totalPages }
}

interface Api {
  total: number
  pool: PublicStory[][]
  fills: Record<string, PublicStory[]>
}

/** Answers the page's three kinds of request: the year's total, the pool (by page) and the fills (by group). */
function answer({ total, pool, fills }: Api) {
  mockApi.stories.list.mockImplementation(async (params: StoryListParams) => {
    if (params.pageSize === 1) return page([], total)
    if (params.minRelevance === 7) {
      const index = (params.page ?? 1) - 1
      const all = pool.flat()
      return page(pool[index] ?? [], all.length, index + 1, pool.length)
    }
    const key = params.issueSlug ?? params.emotionTags ?? ''
    return page(fills[key] ?? [])
  })
}

function renderYear(year = '2026') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[`/year/${year}`]}>
        <QueryClientProvider client={client}>
          <Routes>
            <Route path="/year/:year" element={<YearInReviewPage />} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>
    </HelmetProvider>,
  )
}

const section = (name: string | RegExp) => screen.getByRole('region', { name })
const headlines = (root: HTMLElement) =>
  within(root)
    .getAllByRole('heading', { level: 3 })
    .map(h => h.textContent)

const top = () => story('top', 9, { issue: ISSUE.human })
const sixOf = (prefix: string, issue: (typeof ISSUE)[keyof typeof ISSUE], overrides: Partial<PublicStory> = {}) =>
  Array.from({ length: 6 }, (_, i) => story(`${prefix}${i}`, 7, { issue, ...overrides }))

// jsdom has no modal dialog support: opening and closing only toggle the `open` attribute here.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
})

beforeEach(() => {
  vi.clearAllMocks()
  _resetBakedData()
  mockPicks.byYear = {}
  day = 0
  mockApi.getSubscribeToken.mockResolvedValue({ token: 'form-token' })
})

describe('YearInReviewPage', () => {
  // Four distinct areas: a profile with fewer topics lays the page out from fewer
  it.runIf(SITE_PROFILE.topics.length >= 4)(
    'shows the top story once, then each area and the good news, highest rated first and then the most recent',
    async () => {
      const humanTop = top()
      // Older than Science's own 7s, so not shown there
      const uplifting = sixOf('u', ISSUE.science, { emotionTag: 'uplifting' })
      const climate = [story('c-old', 7), story('c-new', 7), story('c-hi', 8), story('u-shown', 8, { emotionTag: 'uplifting' })]
      const human = sixOf('h', ISSUE.health)
      const threats = sixOf('t', ISSUE.threats)
      const science = sixOf('s', ISSUE.science)
      answer({ total: 3155, pool: [[humanTop, ...MONTH_PICKS(), ...uplifting, ...climate, ...human, ...threats, ...science]], fills: {} })
      renderYear()

      expect(await screen.findByText(/In 2026 it published 3,155 stories\./)).toBeInTheDocument()
      expect(headlines(section('The highest-rated story of the year'))).toEqual(['Headline top'])
      // Each month's highest-rated story after the top one, the month named beside it
      const months = section('2026, month by month')
      expect(headlines(months)).toEqual(['Headline m2', 'Headline m3'])
      expect(within(months).getByText('February')).toHaveAttribute('datetime', '2026-02')
      // The top story is in Human Development, and shown only at the top; a sub-area's story counts in its section
      expect(headlines(section(ISSUE.human.name))).toEqual(['Headline h5', 'Headline h4', 'Headline h3', 'Headline h2', 'Headline h1', 'Headline h0'])
      expect(headlines(section(ISSUE.climate.name))).toEqual(['Headline u-shown', 'Headline c-hi', 'Headline c-new', 'Headline c-old'])
      expect(headlines(section(ISSUE.science.name))).toEqual(['Headline s5', 'Headline s4', 'Headline s3', 'Headline s2', 'Headline s1', 'Headline s0'])
      // The good news, whatever their area, without the one Planet & Climate already shows
      expect(headlines(section('The good news of 2026'))).toEqual(['Headline u5', 'Headline u4', 'Headline u3', 'Headline u2', 'Headline u1', 'Headline u0'])
      expect(within(section(ISSUE.threats.name)).getByRole('link', { name: naming(`More in ${ISSUE.threats.name}`) })).toHaveAttribute(
        'href',
        `/issues/${ISSUE.threats.slug}`,
      )
      expect(within(section('The good news of 2026')).getByRole('link', { name: naming(BRAND.upliftingEdition) })).toHaveAttribute('href', '/uplifting')
    },
  )

  it('fills an area short of stories rated 7 with its newest 6s, and asks only for the areas that need it', async () => {
    // The uplifting six are older than Science's own, so the good news keeps them all and needs no fill
    const pool = [
      top(),
      ...MONTH_PICKS(),
      ...sixOf('u', ISSUE.science, { emotionTag: 'uplifting' }),
      ...sixOf('h', ISSUE.human),
      ...sixOf('t', ISSUE.threats),
      ...sixOf('s', ISSUE.science),
    ]
    const climate7 = story('c7', 7)
    pool.push(climate7)
    const climateSixes = [story('c6-a', 6), story('c6-b', 6), story('c6-c', 6), story('c6-d', 6), story('c6-e', 6), story('c6-f', 6)]
    // The fill comes newest first and may repeat the 7s
    answer({ total: 900, pool: [pool], fills: { [ISSUE.climate.slug]: [...climateSixes].reverse().concat(climate7) } })
    renderYear()

    await screen.findByRole('region', { name: ISSUE.climate.name })
    expect(headlines(section(ISSUE.climate.name))).toEqual(['Headline c7', 'Headline c6-f', 'Headline c6-e', 'Headline c6-d', 'Headline c6-c', 'Headline c6-b'])
    const asked: StoryListParams[] = mockApi.stories.list.mock.calls.map(call => call[0] as StoryListParams)
    const fills = asked.filter(params => params.minRelevance === 6)
    expect(fills).toEqual([
      {
        publishedSince: '2026-01-01T00:00:00.000Z',
        publishedBefore: '2027-01-01T00:00:00.000Z',
        issueSlug: ISSUE.climate.slug,
        minRelevance: 6,
        // Six, plus the top story and the twelve months', which may be among the area's newest
        pageSize: 19,
      },
    ])
  })

  it('reads every page of stories rated 7 or more', async () => {
    const first = [top(), ...MONTH_PICKS(), ...sixOf('h', ISSUE.human)]
    const second = [...sixOf('t', ISSUE.threats)]
    answer({ total: 50, pool: [first, second], fills: {} })
    renderYear()

    await screen.findByRole('region', { name: ISSUE.threats.name })
    expect(headlines(section(ISSUE.threats.name))).toHaveLength(6)
    expect(mockApi.stories.list).toHaveBeenCalledWith(expect.objectContaining({ minRelevance: 7, page: 2, pageSize: 100 }))
  })

  it('describes the page for search engines: the stories it shows, each once, and its place on the site', async () => {
    const humanTop = top()
    answer({ total: 20, pool: [[humanTop, story('c1', 7), story('u1', 7, { emotionTag: 'uplifting' })]], fills: {} })
    const { container } = renderYear()
    await screen.findByRole('region', { name: ISSUE.climate.name })

    const schemas = Array.from(container.querySelectorAll('script[type="application/ld+json"]')).map(s => JSON.parse(s.textContent ?? '{}'))
    const collection = schemas.find(s => s['@type'] === 'CollectionPage')
    expect(collection.url).toBe(`${SITE_URL}/year/2026`)
    // u1, February's newest, is February's story (and in Planet & Climate and the good news): listed once, where the page first shows it
    expect(collection.mainEntity.itemListElement.map((item: { url: string }) => item.url)).toEqual([
      `${SITE_URL}/stories/top`,
      `${SITE_URL}/stories/u1`,
      `${SITE_URL}/stories/c1`,
    ])
    expect(schemas.find(s => s['@type'] === 'BreadcrumbList')).toBeTruthy()
    await waitFor(() => expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(`${SITE_URL}/year/2026`))
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull()
  })

  it('says the stories could not load, and loads them in place on "Try again"', async () => {
    mockApi.stories.list.mockRejectedValueOnce(new ApiError(503, 'Service Unavailable'))
    answer({ total: 1, pool: [[top()]], fills: {} })
    mockApi.stories.list.mockRejectedValueOnce(new ApiError(503, 'Service Unavailable'))
    renderYear()

    expect(await screen.findByRole('heading', { level: 2, name: "The stories couldn't load" })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('region', { name: 'The highest-rated story of the year' })).toBeInTheDocument()
  })

  it('has no accessibility violations once loaded', async () => {
    answer({ total: 30, pool: [[top(), ...sixOf('c', ISSUE.climate)]], fills: {} })
    const { container } = renderYear()
    await screen.findByRole('region', { name: ISSUE.climate.name })
    expect(await axe(container)).toHaveNoViolations()
  })
})

describe('YearInReviewPage findings', () => {
  const findings = () => section('What the AI read to find them')

  it('shows 2026’s findings after the stories and before the signup, with the key numbers, the sample and the fairness note', async () => {
    answer({ total: 30, pool: [[top(), ...sixOf('c', ISSUE.climate)]], fills: {} })
    const { container } = renderYear()
    await screen.findByRole('region', { name: ISSUE.climate.name })

    const root = findings()
    expect(root).toHaveTextContent(
      'From May to November 2026, the AI looked at 80,213 articles from 98 news feeds. It found about one in 45 important enough to publish.',
    )
    for (const text of ['80,213', 'articles looked at', '1 in 45', 'published (2.2%)', 'About 1 in 3', 'between 2.1% and 2.6% in every month']) {
      expect(root).toHaveTextContent(text)
    }
    // On the page, not in the limits' dialog
    for (const text of [
      /^\*In a random sample of 1,200 headlines, coded by topic without seeing the ratings\.$/,
      /^This doesn't make a national paper worse\./,
    ]) {
      expect(within(root).getByText(text).closest('dialog')).toBeNull()
    }
    const order = Array.from(container.querySelectorAll('section[aria-labelledby]')).map(s => s.getAttribute('aria-labelledby'))
    expect(order.indexOf('year-findings-heading')).toBeGreaterThan(order.indexOf(`year-${ISSUE.climate.slug}-heading`))
    expect(order.indexOf('year-findings-heading')).toBe(order.indexOf('year-subscribe-heading') - 1)
  })

  it('gives screen readers the chart as a table of the six feeds, lowest first, and the all-feeds share', async () => {
    answer({ total: 30, pool: [[top()]], fills: {} })
    renderYear()
    const table = await screen.findByRole('table', { name: /Share of each feed's articles the AI published/ })

    const rows = within(table)
      .getAllByRole('row')
      .slice(1)
      .map(row => Array.from(row.children, cell => cell.textContent))
    expect(rows).toEqual([
      ['The Hindu', '0.3%'],
      ['DER SPIEGEL (top stories)', '0.9%'],
      ['Al Jazeera', '2.0%'],
      ['Foreign Affairs', '12.9%'],
      ['Health Policy Watch', '14.5%'],
      ['UN Climate Change', '28.8%'],
      ['All 98 feeds', '2.2%'],
    ])
  })

  it('shows what the numbers can and can’t say in a dialog a button opens, its list in the page while closed', async () => {
    answer({ total: 30, pool: [[top()]], fills: {} })
    const { container } = renderYear()
    const user = userEvent.setup()
    await screen.findByRole('region', { name: 'The highest-rated story of the year' })
    const limitsDialog = container.querySelector('dialog[aria-label="What these numbers can and can’t say"]')
    // Closed, yet the static HTML carries the list
    expect(limitsDialog).not.toHaveAttribute('open')
    expect(limitsDialog).toHaveTextContent('The AI makes mistakes. It over-rates war and geopolitics and under-rates domestic policy.')
    expect(limitsDialog).toHaveTextContent('Only May to November is complete, because older articles are deleted each month.')

    const button = within(findings()).getByRole('button', { name: 'What these numbers can’t say' })
    await user.click(button)
    const dialog = screen.getByRole('dialog', { name: 'What these numbers can and can’t say' })
    expect(dialog).toHaveAttribute('open')
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(6)
    expect(within(dialog).getByRole('link', { name: 'methodology page' })).toHaveAttribute('href', '/methodology')
    // Focus starts on the heading, so a screen reader reads the list from its start
    await waitFor(() => expect(within(dialog).getByRole('heading', { name: 'What these numbers can and can’t say' })).toHaveFocus())
    expect(await axe(container)).toHaveNoViolations()

    // Escape closes it, and focus goes back to the button; so does Close
    fireEvent(dialog, new Event('cancel', { cancelable: true }))
    expect(dialog).not.toHaveAttribute('open')
    expect(button).toHaveFocus()
    await user.click(button)
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(dialog).not.toHaveAttribute('open')
    expect(button).toHaveFocus()
  })

  it('is static: shown while the stories load', () => {
    mockApi.stories.list.mockReturnValue(new Promise(() => {}))
    renderYear()
    expect(findings()).toBeInTheDocument()
  })

  it('is not on another year’s review', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2028-02-01T00:00:00Z'))
    try {
      answer({ total: 30, pool: [[top()]], fills: {} })
      renderYear('2027')
      expect(await screen.findByRole('heading', { level: 1, name: 'What mattered for humanity in 2027' })).toBeInTheDocument()
      await screen.findByRole('region', { name: 'The highest-rated story of the year' })
      expect(screen.queryByRole('region', { name: 'What the AI read to find them' })).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('YearInReviewPage for a year it has no review of', () => {
  it.each(['2025', '3000', 'last', '02026'])('shows the not-found page for /year/%s, kept out of search results, and asks for nothing', async year => {
    renderYear(year)
    expect(await screen.findByRole('heading', { level: 1, name: '404' })).toBeInTheDocument()
    await waitFor(() => expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex'))
    expect(mockApi.stories.list).not.toHaveBeenCalled()
  })
})

describe('YearInReviewPage in the prerenderer', () => {
  const WAIT = '[data-prerender-wait]'

  it('holds the snapshot until the stories are in, so the static page carries them', async () => {
    await inPrerenderer(async () => {
      let release: () => void = () => {}
      const held = new Promise<void>(resolve => (release = resolve))
      mockApi.stories.list.mockImplementation(async (params: StoryListParams) => {
        await held
        return params.pageSize === 1 ? page([], 10) : page([story('top', 8)])
      })
      const { container } = renderYear()
      expect(container.querySelector(WAIT)).not.toBeNull()

      release()
      expect(await screen.findByRole('region', { name: 'The highest-rated story of the year' })).toBeInTheDocument()
      expect(container.querySelector(WAIT)).toBeNull()
      expect(container.innerHTML).toContain('80,213')
    })
  })

  it('bakes the skeleton, and no failure, when the build cannot reach the API', async () => {
    await inPrerenderer(async () => {
      mockApi.stories.list.mockRejectedValue(new TypeError('Failed to fetch'))
      const { container } = renderYear()
      await waitFor(() => expect(mockApi.stories.list).toHaveBeenCalled())
      await waitFor(() => expect(container.querySelector(WAIT)).toBeNull())
      expect(container.querySelector('.animate-pulse')).not.toBeNull()
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
      // The findings are static, so the snapshot carries them anyway
      expect(screen.getByRole('region', { name: 'What the AI read to find them' })).toBeInTheDocument()
      expect(container.querySelector('script[data-baked]')).toBeNull()
    })
  })

  it('bakes the review it shows into the page as data, safe for story text that closes a script', async () => {
    await inPrerenderer(async () => {
      answer({ total: 10, pool: [[story('top', 9, { title: 'Ends </script><b>early' })]], fills: {} })
      const { container } = renderYear()
      await screen.findByRole('region', { name: 'The highest-rated story of the year' })

      const script = container.querySelector('script[type="application/json"][data-baked="year-in-review:2026"]')
      expect(script?.innerHTML).not.toContain('</script>')
      expect(script?.innerHTML).not.toContain('<b>')
      // What a visitor's browser reads back from the static page
      const staticPage = document.implementation.createHTMLDocument('static')
      staticPage.body.innerHTML = container.innerHTML
      captureBakedData(staticPage)
      _resetBakedData()
      const baked = JSON.parse(staticPage.querySelector('script[data-baked]')?.textContent ?? '{}')
      expect(baked.v).toBe(2)
      expect(baked.review.months).toEqual([])
      expect(baked.review.top.title).toBe('Ends </script><b>early')
      expect(baked.review.total).toBe(10)
    })
  })
})

describe('YearInReviewPage for a visitor of the static page', () => {
  /** The static page as the build baked it, read before the app starts (main.tsx). */
  function staticPageBaked(value: unknown) {
    const doc = document.implementation.createHTMLDocument('static')
    doc.body.innerHTML = `<script type="application/json" data-baked="year-in-review:2026">${toJsonLd(value)}</script>`
    captureBakedData(doc)
  }

  it('shows the baked stories on its first render, with no skeleton, then quietly loads the current ones', async () => {
    const bakedTop = story('baked-top', 9)
    staticPageBaked({ v: 2, at: Date.parse('2026-12-20T00:00:00Z'), review: assembleYearInReview({ total: 3000, pool: [bakedTop], fills: {} }) })
    let release: () => void = () => {}
    const held = new Promise<void>(resolve => (release = resolve))
    mockApi.stories.list.mockImplementation(async (params: StoryListParams) => {
      await held
      return params.pageSize === 1 ? page([], 3155) : page([story('fresh-top', 9)])
    })
    const { container } = renderYear()

    // At once, before any request answers
    expect(headlines(section('The highest-rated story of the year'))).toEqual(['Headline baked-top'])
    expect(screen.getByText(/In 2026 it published 3,000 stories\./)).toBeInTheDocument()
    expect(container.querySelector('.animate-pulse')).toBeNull()
    expect(mockApi.stories.list).toHaveBeenCalled()

    release()
    await waitFor(() => expect(headlines(section('The highest-rated story of the year'))).toEqual(['Headline fresh-top']))
  })

  it('keeps the baked stories when the background load fails', async () => {
    staticPageBaked({ v: 2, at: 0, review: assembleYearInReview({ total: 5, pool: [story('baked-top', 9)], fills: {} }) })
    mockApi.stories.list.mockRejectedValue(new TypeError('Failed to fetch'))
    renderYear()

    await waitFor(() => expect(mockApi.stories.list).toHaveBeenCalled())
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(headlines(section('The highest-rated story of the year'))).toEqual(['Headline baked-top'])
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it.each([
    ['another shape', { v: 2, review: { stories: [] } }],
    // A page baked before the months: its review has no `months`
    ['the shape before the months', { v: 1, at: 0, review: { total: 5, top: null, groups: {} } }],
  ])('ignores baked data of %s and loads as usual', async (_name, value) => {
    staticPageBaked(value)
    answer({ total: 1, pool: [[story('top', 9)]], fills: {} })
    const { container } = renderYear()
    expect(container.querySelector('.animate-pulse')).not.toBeNull()
    expect(await screen.findByRole('region', { name: 'The highest-rated story of the year' })).toBeInTheDocument()
  })
})

describe('YearInReviewPage layout', () => {
  it('opens with the year and links each section it shows from its contents row', async () => {
    answer({ total: 30, pool: [[top(), ...MONTH_PICKS(), ...sixOf('c', ISSUE.climate)]], fills: {} })
    const { container } = renderYear()
    await screen.findByRole('region', { name: ISSUE.climate.name })

    expect(screen.getByRole('heading', { level: 1, name: 'What mattered for humanity in 2026' })).toBeInTheDocument()
    const contents = screen.getByRole('navigation', { name: 'In this review' })
    const links = within(contents)
      .getAllByRole('link')
      .map(link => [link.textContent, link.getAttribute('href')])
    // Only the sections there are: no area without stories, no good news without any
    expect(links).toEqual([
      ['Story of the year', '#year-top'],
      ['Month by month', '#year-months'],
      [ISSUE.climate.name, `#year-${ISSUE.climate.slug}`],
      ['The numbers', '#year-findings'],
    ])
    for (const [, href] of links) expect(container.querySelector(href ?? '')).not.toBeNull()
  })

  it('shows an area as a chapter: numbered, its highest-rated story first and largest, and a link to more', async () => {
    answer({ total: 30, pool: [[top(), ...MONTH_PICKS(), ...sixOf('c', ISSUE.climate)]], fills: {} })
    renderYear()
    const chapter = await screen.findByRole('region', { name: ISSUE.climate.name })
    const position = SITE_PROFILE.topics.findIndex(topic => topic.slug === ISSUE.climate.slug) + 1
    expect(chapter).toHaveTextContent(String(position).padStart(2, '0'))
    expect(headlines(chapter)[0]).toBe('Headline c5')
    expect(within(chapter).getByRole('link', { name: naming(`More in ${ISSUE.climate.name}`) })).toHaveAttribute('href', `/issues/${ISSUE.climate.slug}`)
  })

  it('shows the top story’s quote beside it, with the quote’s AI note', async () => {
    answer({ total: 3, pool: [[top()]], fills: {} })
    renderYear()
    const spotlight = await screen.findByRole('region', { name: 'The highest-rated story of the year' })
    expect(within(spotlight).getByText('A real person said this.')).toBeInTheDocument()
    expect(spotlight).toHaveTextContent(/chosen by\s*AI/)
  })

  it('shows the good news right after the story of the year, before the months and the areas', async () => {
    // In no area, so only the good news shows them
    const uplifting = [story('u1', 7, { emotionTag: 'uplifting', issue: GENERAL }), story('u2', 7, { emotionTag: 'uplifting', issue: GENERAL })]
    answer({ total: 30, pool: [[top(), ...MONTH_PICKS(), ...sixOf('c', ISSUE.climate), ...uplifting]], fills: {} })
    const { container } = renderYear()
    await screen.findByRole('region', { name: 'The good news of 2026' })

    const order = Array.from(container.querySelectorAll('section[aria-labelledby]')).map(s => s.getAttribute('aria-labelledby'))
    expect(order.slice(0, 4)).toEqual(['year-top-heading', 'year-good-news-heading', 'year-months-heading', `year-${ISSUE.climate.slug}-heading`])
    const contents = within(screen.getByRole('navigation', { name: 'In this review' }))
      .getAllByRole('link')
      .map(link => link.textContent)
    expect(contents.slice(0, 4)).toEqual(['Story of the year', 'The good news', 'Month by month', ISSUE.climate.name])
  })

  it('holds the intro once, between the h1 and the story of the year, which phones show before it', async () => {
    answer({ total: 30, pool: [[top(), ...MONTH_PICKS(), ...sixOf('c', ISSUE.climate)]], fills: {} })
    renderYear()
    const spotlight = await screen.findByRole('region', { name: 'The highest-rated story of the year' })

    const disclosure = screen.getAllByText(/Every story below was rated, picked for publication and written up by AI\./)
    expect(disclosure).toHaveLength(1)
    const h1 = screen.getByRole('heading', { level: 1 })
    const contents = screen.getByRole('navigation', { name: 'In this review' })
    // The page's order for screen readers and the keyboard: h1, intro, contents, story of the year
    expect(h1.compareDocumentPosition(disclosure[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(disclosure[0]!.compareDocumentPosition(contents) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(contents.compareDocumentPosition(spotlight) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('has no contents row and no months while the stories load', () => {
    mockApi.stories.list.mockReturnValue(new Promise(() => {}))
    renderYear()
    expect(screen.queryByRole('navigation', { name: 'In this review' })).toBeNull()
    expect(screen.queryByRole('region', { name: '2026, month by month' })).toBeNull()
  })
})

describe('YearInReviewPage for a year with picks', () => {
  const PICKS: YearPicks = {
    top: 'p-top',
    goodNews: ['p-up2', 'p-up1'],
    months: ['p-jan', 'p-gone', 'p-mar'],
    areas: { [ISSUE.climate.slug]: ['p-c2', 'p-c1'], [ISSUE.human.slug]: ['p-h1'] },
  }
  /** The picked stories the API still has: p-gone is no longer published. */
  const published = () =>
    new Map<string, PublicStory | null>(
      [
        story('p-top', 8),
        story('p-up1', 6, { emotionTag: 'uplifting' }),
        story('p-up2', 5, { emotionTag: 'uplifting', issue: ISSUE.health }),
        makeStory({ id: 'p-jan', slug: 'p-jan', title: 'Headline p-jan', relevance: 7, datePublished: '2026-01-31T12:00:00Z', issue: GENERAL }),
        makeStory({ id: 'p-mar', slug: 'p-mar', title: 'Headline p-mar', relevance: 6, datePublished: '2026-03-13T12:00:00Z', issue: GENERAL }),
        story('p-c1', 7),
        story('p-c2', 6),
        story('p-h1', 6, { issue: ISSUE.health }),
      ].map(s => [s.id, s]),
    )

  function answerPicks(stories = published(), total = 3191) {
    mockPicks.byYear[2026] = PICKS
    mockApi.stories.list.mockImplementation(async (params: StoryListParams) => page([], params.pageSize === 1 ? total : 0))
    mockApi.stories.get.mockImplementation(async (slug: string) => {
      const found = stories.get(slug)
      if (!found) throw new ApiError(404, 'Story not found')
      return { ...found, research: null, researched: false, updates: [] }
    })
  }

  it('shows the picks in their order, the good news after the story of the year, and skips one no longer published', async () => {
    answerPicks()
    const { container } = renderYear()

    expect(await screen.findByText(/In 2026 it published 3,191 stories\./)).toBeInTheDocument()
    expect(headlines(section('The highest-rated story of the year'))).toEqual(['Headline p-top'])
    expect(headlines(section('The good news of 2026'))).toEqual(['Headline p-up2', 'Headline p-up1'])
    const months = section('2026, month by month')
    expect(headlines(months)).toEqual(['Headline p-jan', 'Headline p-mar'])
    expect(within(months).getByText('January')).toHaveAttribute('datetime', '2026-01')
    expect(within(months).getByText('March')).toHaveAttribute('datetime', '2026-03')
    expect(headlines(section(ISSUE.climate.name))).toEqual(['Headline p-c2', 'Headline p-c1'])
    expect(headlines(section(ISSUE.human.name))).toEqual(['Headline p-h1'])

    const order = Array.from(container.querySelectorAll('section[aria-labelledby]')).map(s => s.getAttribute('aria-labelledby'))
    expect(order.slice(0, 3)).toEqual(['year-top-heading', 'year-good-news-heading', 'year-months-heading'])
  })

  it('says the stories were chosen with AI help and reviewed by the editor, where a year by rule says what the rule does', async () => {
    const description = () => document.head.querySelector('meta[name="description"]')?.getAttribute('content') ?? ''
    answerPicks()
    const { unmount } = renderYear()
    const curatedMonths = await screen.findByRole('region', { name: '2026, month by month' })
    expect(within(curatedMonths).getByText('One story a month.')).toBeInTheDocument()
    expect(
      screen.getByText(
        /The ones on this page were chosen with AI help and reviewed by the site's editor\. No editor reviews the site's daily stories before they're published\./,
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText(/This page lists the ones it rated highest\./)).not.toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/by hand/)
    await waitFor(() => expect(description()).toMatch(/^The 2026 stories that mattered most for humanity: /))
    unmount()

    mockPicks.byYear = {}
    answer({ total: 3191, pool: [[top(), ...MONTH_PICKS()]], fills: {} })
    renderYear()
    const ruleMonths = await screen.findByRole('region', { name: '2026, month by month' })
    expect(within(ruleMonths).getByText('The highest-rated story of each month.')).toBeInTheDocument()
    expect(screen.getByText(/This page lists the ones it rated highest\. No editor reviews anything before it's published\./)).toBeInTheDocument()
    await waitFor(() => expect(description()).toMatch(/^The 2026 stories an AI rated most important for humanity: /))
  })

  it('bakes the picks into the static page as cards’ data, without the story page’s extras', async () => {
    await inPrerenderer(async () => {
      answerPicks()
      const { container } = renderYear()
      await screen.findByRole('region', { name: ISSUE.climate.name })
      const baked = container.querySelector('script[data-baked="year-in-review:2026"]')?.textContent ?? ''
      expect(baked).toContain('Headline p-up2')
      expect(baked).not.toContain('"researched"')
      expect(baked).not.toContain('"updates"')
    })
  })

  it('asks for each pick once by its address and for the year’s total, and never for the rule’s pool', async () => {
    answerPicks()
    renderYear()
    await screen.findByRole('region', { name: ISSUE.climate.name })

    const asked = mockApi.stories.get.mock.calls.map(call => call[0])
    expect([...asked].sort()).toEqual(['p-c1', 'p-c2', 'p-gone', 'p-h1', 'p-jan', 'p-mar', 'p-top', 'p-up1', 'p-up2'])
    expect(mockApi.stories.list).toHaveBeenCalledTimes(1)
    expect(mockApi.stories.list).toHaveBeenCalledWith({ publishedSince: '2026-01-01T00:00:00.000Z', publishedBefore: '2027-01-01T00:00:00.000Z', pageSize: 1 })
  })

  it('says the stories could not load when a pick fails for another reason than being gone', async () => {
    answerPicks()
    mockApi.stories.get.mockRejectedValueOnce(new ApiError(503, 'Service Unavailable'))
    renderYear()
    expect(await screen.findByRole('heading', { level: 2, name: "The stories couldn't load" })).toBeInTheDocument()
  })

  it('shows a visitor the baked picks and does not load them again', async () => {
    const review = assembleCuratedReview({ total: 3000, picks: PICKS, stories: published() })
    const doc = document.implementation.createHTMLDocument('static')
    doc.body.innerHTML = `<script type="application/json" data-baked="year-in-review:2026">${toJsonLd({ v: 2, at: 0, review })}</script>`
    captureBakedData(doc)
    answerPicks()
    renderYear()

    expect(headlines(section('The good news of 2026'))).toEqual(['Headline p-up2', 'Headline p-up1'])
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(mockApi.stories.get).not.toHaveBeenCalled()
    expect(mockApi.stories.list).not.toHaveBeenCalled()
  })

  it('leaves a later year to the rule', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2028-02-01T00:00:00Z'))
    try {
      answerPicks()
      renderYear('2027')
      await screen.findByRole('heading', { level: 1, name: 'What mattered for humanity in 2027' })
      await waitFor(() => expect(mockApi.stories.list).toHaveBeenCalledWith(expect.objectContaining({ minRelevance: 7 })))
      expect(mockApi.stories.get).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})
