import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import { axe } from 'vitest-axe'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import type { PublicPodcastResponse } from '@shared/types'
import { AI_DISCLOSURE_COPY } from '../components/ai/aiDisclosureCopy'
import { APPLE_PODCASTS_URL, BRAND, SITE_NAME, SITE_URL } from '../config'
import { PODCAST_SUBSCRIBE_PATH } from '../lib/podcast'
import { inPrerenderer } from '../test/prerenderer'

const mockApi = vi.hoisted(() => ({ podcast: vi.fn() }))
vi.mock('../lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  publicApi: mockApi,
}))

const openSubscribe = vi.hoisted(() => vi.fn())
vi.mock('../components/SubscribeProvider', () => ({
  useSubscribe: () => ({ openSubscribe }),
}))

import PodcastPage, { PODCAST_FEED_URL } from './PodcastPage'
import { ApiError } from '../lib/api'

const AUDIO_URL = 'https://audio.actuallyrelevant.news/episodes/2026-W42-1a2b3c4d.mp3'
const POCKET_CASTS_URL = 'https://pca.st/example'

const RESPONSE: PublicPodcastResponse = {
  show: {
    title: 'Actually Relevant',
    description: 'A weekly briefing. Written and voiced by AI.',
    feedUrl: 'https://actuallyrelevant.news/podcast.xml',
    artworkUrl: 'https://audio.actuallyrelevant.news/show/artwork-2026-10.jpg',
    listenLinks: [
      { name: 'Apple Podcasts', url: APPLE_PODCASTS_URL ?? '' },
      { name: 'Pocket Casts', url: POCKET_CASTS_URL },
    ],
  },
  episodes: [
    {
      id: 'podcast-1',
      title: 'W42: Clean air',
      edition: 'full',
      aiLine: 'AI-generated: Everything in this episode was written and voiced by AI.',
      summary: 'Two stories.',
      note: null,
      publishedAt: '2026-10-12T07:30:00.000Z',
      durationSec: 372,
      audioUrl: AUDIO_URL,
      audioBytes: 123,
      transcriptUrl: null,
      stories: [
        { title: 'Air data ruling', publisher: 'Nation', sourceUrl: 'https://news.example/1', slug: 'air' },
        { title: 'Vaccine rollout', publisher: 'Phys.org', sourceUrl: 'https://news.example/2', slug: null },
      ],
      aiGenerated: { fields: ['title', 'summary', 'audioUrl', 'transcriptUrl'], digitalSourceType: 'x' },
    },
  ],
  upliftingShowOpen: false,
}

function renderPage(path = '/podcast', edition: 'full' | 'uplifting' = 'full') {
  // The episodes hook retries a failure other than 404 once by its own rule; no delay keeps it quick
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } })
  const result = render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[path]}>
        <QueryClientProvider client={client}>
          <PodcastPage edition={edition} />
        </QueryClientProvider>
      </MemoryRouter>
    </HelmetProvider>,
  )
  return { ...result, client }
}

const episodesFailure = () => screen.findByRole('heading', { level: 3, name: "The episodes couldn't load" })

beforeEach(() => {
  vi.clearAllMocks()
  mockApi.podcast.mockResolvedValue(RESPONSE)
})

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard')
})

async function expandStories() {
  const toggle = await screen.findByRole('button', { name: /Stories \(2\)/ })
  fireEvent.click(toggle)
  return toggle
}

/** jsdom has no Clipboard API; the copy button only needs `writeText`. */
function stubClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
}

function subscribeSection() {
  return screen.getByRole('region', { name: 'Subscribe' })
}

describe('PodcastPage', () => {
  it('shows the AI subtitle before any episode', async () => {
    renderPage()
    const subtitle = screen.getByText(AI_DISCLOSURE_COPY.podcastSubtitle.lead, { exact: false })
    const episode = await screen.findByRole('heading', { name: /W42: Clean air/ })
    expect(subtitle.compareDocumentPosition(episode) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('says "AI" in the subtitle once, through the inline badge', () => {
    renderPage()
    const subtitle = screen.getByText(AI_DISCLOSURE_COPY.podcastSubtitle.lead, { exact: false })
    const { lead, tail } = AI_DISCLOSURE_COPY.podcastSubtitle
    expect(`${lead} ${tail}`).not.toMatch(/\bAI\b/)
    expect(subtitle.querySelectorAll('[aria-hidden="true"]')).toHaveLength(1)
  })

  it("previews as the podcast: the podcast's own image, with its type", async () => {
    renderPage()
    const meta = (selector: string) => document.head.querySelector(selector)?.getAttribute('content')
    await waitFor(() => expect(meta('meta[property="og:image"]')).toBe('/api/section-images/podcast.png'))
    expect(meta('meta[name="twitter:image"]')).toBe('/api/section-images/podcast.png')
    expect(meta('meta[property="og:image:type"]')).toBe('image/png')
  })

  it("shows an episode's one-off note after its summary, outside the AI-marked fields, with its link", async () => {
    const note = {
      signedBy: 'The editors',
      paragraphs: [[{ text: 'Listen to the end: ' }, { text: 'https://example.org/ask', href: 'https://example.org/ask' }]],
    }
    mockApi.podcast.mockResolvedValue({ ...RESPONSE, episodes: [{ ...RESPONSE.episodes[0]!, note }] })
    const { container } = renderPage()
    const heading = await screen.findByRole('heading', { level: 4, name: 'A note from The editors' })
    const block = heading.closest('[data-person-note]') as HTMLElement
    const summary = screen.getByText('Two stories.')
    expect(summary.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(block.closest('[data-ai-generated]')).toBeNull()
    expect(within(block).getByRole('link', { name: 'https://example.org/ask' })).toHaveAttribute('href', 'https://example.org/ask')
    expect(await axe(container)).toHaveNoViolations()
  })

  it('does not repeat the per-episode AI line on the page', async () => {
    renderPage()
    await screen.findByRole('heading', { name: /W42: Clean air/ })
    expect(screen.queryByText(RESPONSE.episodes[0]!.aiLine)).toBeNull()
  })

  it('collapses each episode story list until its toggle is pressed', async () => {
    renderPage()
    const toggle = await screen.findByRole('button', { name: /Stories \(2\)/ })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    const list = document.getElementById(toggle.getAttribute('aria-controls') ?? '')
    expect(list).not.toBeNull()
    expect(list?.hidden).toBe(true)
    expect(screen.queryByRole('link', { name: 'Air data ruling' })).toBeNull()

    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(list?.hidden).toBe(false)

    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(list?.hidden).toBe(true)
  })

  it('links the episode transcript page beside the stories toggle', async () => {
    renderPage()
    const toggle = await screen.findByRole('button', { name: /Stories \(2\)/ })
    const transcript = screen.getByRole('link', { name: /Transcript/ })
    expect(transcript.getAttribute('href')).toBe('/podcast/podcast-1/transcript')
    expect(toggle.closest('[data-episode-actions]')).toBe(transcript.closest('[data-episode-actions]'))
  })

  it('has no stories toggle for an episode without stories, but still its transcript link', async () => {
    mockApi.podcast.mockResolvedValue({ ...RESPONSE, episodes: [{ ...RESPONSE.episodes[0], stories: [] }] })
    renderPage()
    await screen.findByRole('heading', { name: /W42: Clean air/ })
    expect(screen.queryByRole('button', { name: /Stories/ })).toBeNull()
    expect(screen.getByRole('link', { name: /Transcript/ }).getAttribute('href')).toBe('/podcast/podcast-1/transcript')
  })

  it('streams each episode from the CDN without preloading', async () => {
    const { container } = renderPage()
    await screen.findByRole('heading', { name: /W42: Clean air/ })
    const audio = container.querySelector('audio')
    expect(audio?.getAttribute('src')).toBe(AUDIO_URL)
    expect(audio?.getAttribute('preload')).toBe('none')
  })

  // A profile without an Apple Podcasts link shows no Apple badge, so these two have nothing to check
  it.runIf(APPLE_PODCASTS_URL !== null)('shows each configured app once, in its order, in the Subscribe row and not under Episodes', async () => {
    renderPage()
    await screen.findByRole('heading', { name: /W42: Clean air/ })
    const apple = screen.getAllByRole('link', { name: /Apple Podcasts/ })
    const pocketCasts = screen.getAllByRole('link', { name: /Pocket Casts/ })
    expect(apple).toHaveLength(1)
    expect(pocketCasts).toHaveLength(1)
    expect(apple[0]).toHaveAccessibleName('Listen on Apple Podcasts (opens in new tab)')
    expect(apple[0]?.getAttribute('href')).toBe(APPLE_PODCASTS_URL)
    expect(pocketCasts[0]).toHaveAccessibleName('Listen on Pocket Casts (opens in new tab)')
    expect(pocketCasts[0]?.getAttribute('href')).toBe(POCKET_CASTS_URL)
    expect(pocketCasts[0]?.getAttribute('target')).toBe('_blank')
    expect(subscribeSection()).toContainElement(apple[0] ?? null)
    expect(subscribeSection()).toContainElement(pocketCasts[0] ?? null)
    expect(apple[0]!.compareDocumentPosition(pocketCasts[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const copy = within(subscribeSection()).getByRole('button', { name: 'Copy RSS feed' })
    expect(pocketCasts[0]!.compareDocumentPosition(copy) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it.runIf(APPLE_PODCASTS_URL !== null)('links Apple Podcasts with its badge before the show data loads, and keeps it if loading fails', async () => {
    mockApi.podcast.mockRejectedValue(new Error('down'))
    renderPage()
    const apple = within(subscribeSection()).getByRole('link', { name: 'Listen on Apple Podcasts (opens in new tab)' })
    expect(apple.getAttribute('href')).toBe(APPLE_PODCASTS_URL)
    await episodesFailure()
    expect(within(subscribeSection()).getByRole('link', { name: /Listen on Apple Podcasts/ })).toBeInTheDocument()
  })

  describe('when the episodes do not load', () => {
    it.each([
      ['the server fails', new ApiError(500, 'Failed to fetch podcast')],
      ['the API is not there', new ApiError(404, 'Not Found')],
      ['the connection drops', new TypeError('Failed to fetch')],
    ])('says the episodes could not load, under their heading, when %s', async (_, error) => {
      mockApi.podcast.mockRejectedValue(error)
      renderPage()

      const heading = await episodesFailure()
      expect(screen.getByRole('alert')).toContainElement(heading)
      expect(screen.getByRole('region', { name: 'Episodes' })).toContainElement(heading)
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
      expect(screen.queryByText('The first episode is on its way.')).toBeNull()
    })

    it('shows the episodes in place when "Try again" succeeds', async () => {
      // The load and its one retry fail; Try again succeeds
      const failure = new TypeError('Failed to fetch')
      mockApi.podcast.mockRejectedValueOnce(failure).mockRejectedValueOnce(failure).mockResolvedValueOnce(RESPONSE)
      renderPage()
      await episodesFailure()

      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

      expect(await screen.findByRole('heading', { name: /W42: Clean air/ })).toBeInTheDocument()
      expect(screen.queryByRole('alert')).toBeNull()
      expect(mockApi.podcast).toHaveBeenCalledTimes(3)
    })

    it('has no a11y violations', async () => {
      mockApi.podcast.mockRejectedValue(new TypeError('Failed to fetch'))
      const { container } = renderPage()
      await episodesFailure()
      expect(await axe(container)).toHaveNoViolations()
    })

    it('asks for no episodes in the prerenderer and shows "Loading episodes", so neither a dated list nor a failure is baked into the static page', async () => {
      await inPrerenderer(async () => {
        mockApi.podcast.mockResolvedValue(RESPONSE)
        renderPage()

        // Time for a request to be made and answered, were one made
        await act(() => new Promise(resolve => setTimeout(resolve, 20)))
        expect(mockApi.podcast).not.toHaveBeenCalled()
        expect(screen.getByText('Loading episodes…')).toBeInTheDocument()
        expect(screen.queryByText('W42: Clean air')).toBeNull()
        expect(screen.queryByRole('alert')).toBeNull()
      })
    })
  })

  it('says the first episode is on its way only when the show has none', async () => {
    mockApi.podcast.mockResolvedValue({ ...RESPONSE, episodes: [] })
    renderPage()
    expect(await screen.findByText('The first episode is on its way.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows the feed address as text to select, not as a link to the XML', () => {
    renderPage()
    expect(within(subscribeSection()).getByText(PODCAST_FEED_URL)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: PODCAST_FEED_URL })).toBeNull()
  })

  it('copies the feed address and announces "Copied"', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    stubClipboard(writeText)
    renderPage()
    // The live region is in the page before the copy, so its change is announced
    const status = within(subscribeSection()).getByRole('status')
    expect(status.textContent).toBe('')
    fireEvent.click(within(subscribeSection()).getByRole('button', { name: 'Copy RSS feed' }))
    expect(writeText).toHaveBeenCalledWith(PODCAST_FEED_URL)
    await waitFor(() => expect(status.textContent).toBe('Copied'))
  })

  // A screen reader announces the status only when its text changes, so a repeat must change it too
  it('announces "Copied" again when the feed is copied a second time while it still shows', async () => {
    stubClipboard(vi.fn().mockResolvedValue(undefined))
    renderPage()
    const status = within(subscribeSection()).getByRole('status')
    const copy = within(subscribeSection()).getByRole('button', { name: 'Copy RSS feed' })
    fireEvent.click(copy)
    await waitFor(() => expect(status.textContent).toBe('Copied'))

    fireEvent.click(copy)
    await waitFor(() => expect(status.textContent).toBe(''))
    await waitFor(() => expect(status.textContent).toBe('Copied'))
  })

  it('announces the pointer to the address again when a second copy fails too', async () => {
    renderPage()
    const status = within(subscribeSection()).getByRole('status')
    const copy = within(subscribeSection()).getByRole('button', { name: 'Copy RSS feed' })
    fireEvent.click(copy)
    await waitFor(() => expect(status.textContent).toMatch(/select the address/i))

    fireEvent.click(copy)
    await waitFor(() => expect(status.textContent).toBe(''))
    await waitFor(() => expect(status.textContent).toMatch(/select the address/i))
  })

  it('points to the address when the browser does not allow the copy', async () => {
    stubClipboard(vi.fn().mockRejectedValue(new Error('denied')))
    renderPage()
    const status = within(subscribeSection()).getByRole('status')
    fireEvent.click(within(subscribeSection()).getByRole('button', { name: 'Copy RSS feed' }))
    await waitFor(() => expect(status.textContent).toMatch(/select the address/i))
  })

  it('points to the address when the browser has no clipboard access', async () => {
    renderPage()
    const status = within(subscribeSection()).getByRole('status')
    fireEvent.click(within(subscribeSection()).getByRole('button', { name: 'Copy RSS feed' }))
    await waitFor(() => expect(status.textContent).toMatch(/select the address/i))
  })

  it('links our analysis only for stories that have a page', async () => {
    renderPage()
    await expandStories()
    expect(screen.getByRole('link', { name: 'Air data ruling' }).getAttribute('href')).toBe('/stories/air')
    expect(screen.queryByRole('link', { name: 'Vaccine rollout' })).toBeNull()
    expect(screen.getAllByRole('link', { name: 'source' })).toHaveLength(2)
  })

  it('offers the newsletter after the episodes', async () => {
    renderPage()
    const episode = await screen.findByRole('heading', { name: /W42: Clean air/ })
    const subscribe = screen.getByRole('button', { name: 'Get the weekly newsletter' })
    expect(episode.compareDocumentPosition(subscribe) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('link', { name: 'read past issues' }).getAttribute('href')).toBe('/newsletter')

    fireEvent.click(subscribe)
    expect(openSubscribe).toHaveBeenCalledTimes(1)
    expect(openSubscribe).toHaveBeenCalledWith({ source: 'podcast' })
  })

  describe('arriving through a link to the Subscribe section', () => {
    const original = Element.prototype.scrollIntoView
    const scrolledTo: Element[] = []
    beforeEach(() => {
      scrolledTo.length = 0
      // jsdom has no scrollIntoView
      Element.prototype.scrollIntoView = function (this: Element) {
        scrolledTo.push(this)
      }
    })
    afterEach(() => {
      Element.prototype.scrollIntoView = original
    })

    it('scrolls to the Subscribe heading', () => {
      renderPage(PODCAST_SUBSCRIBE_PATH)
      expect(scrolledTo).toEqual([screen.getByRole('heading', { level: 2, name: 'Subscribe' })])
    })

    it('does not scroll without a hash', () => {
      renderPage()
      expect(scrolledTo).toEqual([])
    })
  })

  it('has no a11y violations', async () => {
    const { container } = renderPage()
    await screen.findByRole('heading', { name: /W42: Clean air/ })
    expect(await axe(container)).toHaveNoViolations()
    await expandStories()
    expect(await axe(container)).toHaveNoViolations()
  })

  it('asks for the main show, and points to the uplifting show only once that show is public', async () => {
    renderPage()
    await screen.findByRole('heading', { name: /W42: Clean air/ })
    expect(mockApi.podcast).toHaveBeenCalledWith('full')
    expect(screen.queryByRole('link', { name: `Listen to ${BRAND.upliftingEdition}` })).toBeNull()
  })

  it('points to the uplifting show under the subtitle once it is public', async () => {
    mockApi.podcast.mockResolvedValue({ ...RESPONSE, upliftingShowOpen: true })
    renderPage()
    expect(await screen.findByRole('link', { name: `Listen to ${BRAND.upliftingEdition}` })).toHaveAttribute('href', '/podcast/uplifting')
  })
})

describe('PodcastPage for the uplifting show', () => {
  const UPLIFTING_FEED = `${SITE_URL}/podcast-uplifting.xml`
  const UPLIFTING: PublicPodcastResponse = {
    show: { ...RESPONSE.show, title: BRAND.upliftingEdition, feedUrl: UPLIFTING_FEED, listenLinks: [] },
    episodes: [{ ...RESPONSE.episodes[0]!, id: 'podcast-u1', title: 'W42: Good news', edition: 'uplifting' }],
    upliftingShowOpen: true,
  }
  const renderUplifting = () => renderPage('/podcast/uplifting', 'uplifting')

  it('is "Page not found", kept out of search, while the show is switched off', async () => {
    mockApi.podcast.mockRejectedValue(new ApiError(404, 'Podcast not found'))
    renderUplifting()
    expect(await screen.findByText('Page not found.')).toBeInTheDocument()
    expect(mockApi.podcast).toHaveBeenCalledWith('uplifting')
    await waitFor(() => expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex'))
    expect(screen.queryByRole('heading', { name: BRAND.upliftingEdition })).toBeNull()
  })

  it('shows nothing of the show before the API says it is public', () => {
    mockApi.podcast.mockReturnValue(new Promise(() => {}))
    renderUplifting()
    expect(screen.queryByRole('heading', { name: BRAND.upliftingEdition })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Subscribe' })).toBeNull()
  })

  it('shows the show with its own feed and episodes, without the main show’s Apple badge, and points back to the main show', async () => {
    mockApi.podcast.mockResolvedValue(UPLIFTING)
    renderUplifting()
    expect(await screen.findByRole('heading', { level: 1, name: BRAND.upliftingEdition })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: /W42: Good news/ })).toBeInTheDocument()
    expect(within(subscribeSection()).getByText(UPLIFTING_FEED)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Apple Podcasts/ })).toBeNull()
    expect(screen.getByRole('link', { name: `listen to ${SITE_NAME}` })).toHaveAttribute('href', '/podcast')
    await waitFor(() => expect(document.head.querySelector('link[rel="alternate"]')?.getAttribute('href')).toBe(UPLIFTING_FEED))
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(`${SITE_URL}/podcast/uplifting`)
  })

  it('has no a11y violations', async () => {
    mockApi.podcast.mockResolvedValue(UPLIFTING)
    const { container } = renderUplifting()
    await screen.findByRole('heading', { name: /W42: Good news/ })
    expect(await axe(container)).toHaveNoViolations()
  })
})
