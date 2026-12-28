import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { inPrerenderer } from '../test/prerenderer'
import { axe } from 'vitest-axe'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import type { PublicPodcastEpisodeDetail } from '@shared/types'
import { AI_DISCLOSURE_COPY } from '../components/ai/aiDisclosureCopy'
import { ApiError } from '../lib/api'
import { PODCAST_SUBSCRIBE_PATH } from '../lib/podcast'
import { announcedText } from '../test/stories'

const mockApi = vi.hoisted(() => ({ podcastEpisode: vi.fn() }))
vi.mock('../lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  publicApi: mockApi,
}))

const openSubscribe = vi.hoisted(() => vi.fn())
vi.mock('../components/SubscribeProvider', () => ({
  useSubscribe: () => ({ openSubscribe }),
}))

import PodcastTranscriptPage from './PodcastTranscriptPage'

const AUDIO_URL = 'https://audio.actuallyrelevant.news/episodes/2026-W42-1a2b3c4d.mp3'

const metaContent = (selector: string) => document.head.querySelector(selector)?.getAttribute('content')

const EPISODE: PublicPodcastEpisodeDetail = {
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
  transcriptUrl: 'https://audio.actuallyrelevant.news/episodes/x.vtt',
  stories: [
    { title: 'Air data ruling', publisher: 'Nation', sourceUrl: 'https://news.example/1', slug: 'air' },
    { title: 'Vaccine rollout', publisher: 'Phys.org', sourceUrl: 'https://news.example/2', slug: null },
  ],
  aiGenerated: { fields: ['title', 'summary', 'audioUrl', 'transcriptUrl', 'transcript'], digitalSourceType: 'x' },
  transcript: [
    { story: null, turns: [{ speaker: 'Host A', text: 'Everything you are about to hear was written by AI.' }] },
    { story: null, turns: [{ speaker: 'Host A', text: 'Welcome to the week.' }] },
    {
      story: { title: 'Air data ruling', publisher: 'Nation', sourceUrl: 'https://news.example/1', slug: 'air' },
      turns: [
        { speaker: 'Host B', text: 'A court ruled on air data.' },
        { speaker: 'Host A', text: 'It matters for millions.' },
      ],
    },
    {
      story: { title: 'Vaccine rollout', publisher: 'Phys.org', sourceUrl: 'https://news.example/2', slug: null },
      turns: [{ speaker: 'Host A', text: 'Ten more countries.' }],
    },
    { story: null, turns: [{ speaker: 'Host A', text: 'Thanks for listening.' }] },
  ],
}

function renderPage(id = 'podcast-1') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[`/podcast/${id}/transcript`]}>
        <QueryClientProvider client={client}>
          <Routes>
            <Route path="/podcast/:id/transcript" element={<PodcastTranscriptPage />} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>
    </HelmetProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mockApi.podcastEpisode.mockResolvedValue(EPISODE)
})

describe('PodcastTranscriptPage', () => {
  it('loads the episode named in the URL', async () => {
    renderPage('podcast-1')
    await screen.findByRole('heading', { level: 1, name: /W42: Clean air/ })
    expect(mockApi.podcastEpisode).toHaveBeenCalledWith('podcast-1')
  })

  it('shows the AI subtitle before the transcript', async () => {
    renderPage()
    const firstTurn = await screen.findByText('Welcome to the week.')
    const subtitle = screen.getByText(AI_DISCLOSURE_COPY.podcastSubtitle.lead, { exact: false })
    expect(subtitle.compareDocumentPosition(firstTurn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('describes the episode for search and link previews by its summary behind the AI label, as the backend does', async () => {
    renderPage()
    await screen.findByText('Welcome to the week.')
    await waitFor(() => expect(metaContent('meta[name="description"]')).toBe('AI: Two stories.'))
    expect(metaContent('meta[property="og:description"]')).toBe('AI: Two stories.')
  })

  it("names the podcast's preview image, with its type, as the backend does", async () => {
    renderPage()
    await screen.findByText('Welcome to the week.')
    await waitFor(() => expect(metaContent('meta[property="og:image"]')).toBe('/api/section-images/podcast.png'))
    expect(metaContent('meta[name="twitter:image"]')).toBe('/api/section-images/podcast.png')
    expect(metaContent('meta[property="og:image:type"]')).toBe('image/png')
  })

  it('cuts the labeled description, not the summary alone, to the description limits at a word', async () => {
    const summary = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ')
    mockApi.podcastEpisode.mockResolvedValue({ ...EPISODE, summary })
    renderPage()
    const description = `AI: ${summary}`
    // The whole words that fit before the limit's last character, then the ellipsis
    const atWord = (max: number) => `${description.slice(0, description.lastIndexOf(' ', max - 1))}…`
    await waitFor(() => expect(metaContent('meta[name="description"]')).toBe(atWord(160)))
    expect(metaContent('meta[property="og:description"]')).toBe(atWord(200))
  })

  it('marks the title, behind its "AI" badge, and the transcript as AI-written, by their API fields', async () => {
    renderPage()
    const title = await screen.findByRole('heading', { level: 1 })
    expect(announcedText(title)).toBe('AI-generated W42: Clean air')
    const marked = Array.from(document.querySelectorAll('[data-ai-generated]')).map(el => `${el.localName} ${el.getAttribute('data-ai-generated')}`)
    expect(marked).toEqual(['h1 title', 'section transcript'])
  })

  it('renders one paragraph per turn, each under its host name', async () => {
    const { container } = renderPage()
    await screen.findByText('Welcome to the week.')
    const turns = container.querySelectorAll('[data-transcript-turn]')
    expect(turns).toHaveLength(6)
    expect(turns[2]!.textContent).toBe('Host B: A court ruled on air data.')
  })

  it('heads each story segment with the story, linked to our story page when it has one', async () => {
    renderPage()
    const air = await screen.findByRole('heading', { level: 3, name: 'Air data ruling' })
    expect(air.querySelector('a')?.getAttribute('href')).toBe('/stories/air')
    const vaccine = screen.getByRole('heading', { level: 3, name: 'Vaccine rollout' })
    expect(vaccine.querySelector('a')).toBeNull()
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(2)
  })

  it('streams the episode from the CDN without preloading and links back to all episodes', async () => {
    const { container } = renderPage()
    await screen.findByText('Welcome to the week.')
    const audio = container.querySelector('audio')
    expect(audio?.getAttribute('src')).toBe(AUDIO_URL)
    expect(audio?.getAttribute('preload')).toBe('none')
    expect(container.querySelector('a[href="/podcast"]')).not.toBeNull()
  })

  it("links /podcast's Subscribe section beside the way back to all episodes", async () => {
    renderPage()
    await screen.findByText('Welcome to the week.')
    expect(screen.getByRole('link', { name: /All episodes/ }).getAttribute('href')).toBe('/podcast')
    expect(screen.getByRole('link', { name: 'Subscribe to the podcast' }).getAttribute('href')).toBe(PODCAST_SUBSCRIBE_PATH)
  })

  it("links an Actually Uplifting episode's own show and its Subscribe section", async () => {
    mockApi.podcastEpisode.mockResolvedValue({ ...EPISODE, edition: 'uplifting' })
    renderPage()
    await screen.findByText('Welcome to the week.')
    expect(screen.getByRole('link', { name: /All episodes/ }).getAttribute('href')).toBe('/podcast/uplifting')
    expect(screen.getByRole('link', { name: 'Subscribe to the podcast' }).getAttribute('href')).toBe('/podcast/uplifting#podcast-subscribe-heading')
  })

  it('offers the newsletter after the transcript and the story list', async () => {
    renderPage()
    await screen.findByText('Welcome to the week.')
    const storyList = screen.getByRole('heading', { level: 2, name: 'Stories in this episode' })
    const subscribe = screen.getByRole('button', { name: 'Get the weekly newsletter' })
    expect(storyList.compareDocumentPosition(subscribe) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('link', { name: 'read past issues' }).getAttribute('href')).toBe('/newsletter')

    fireEvent.click(subscribe)
    expect(openSubscribe).toHaveBeenCalledTimes(1)
    expect(openSubscribe).toHaveBeenCalledWith({ source: 'podcast' })
  })

  it('says the episode was not found when it is not published', async () => {
    mockApi.podcastEpisode.mockRejectedValue(new ApiError(404, 'Episode not found'))
    const { container } = renderPage('gone')
    await screen.findByRole('heading', { level: 1, name: /not found/i })
    expect(container.querySelector('audio')).toBeNull()
    expect(container.querySelector('a[href="/podcast"]')).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('says the episode was not found, with noindex, whatever the prerender flag says, since transcript pages are never prerendered', async () => {
    await inPrerenderer(async () => {
      mockApi.podcastEpisode.mockRejectedValue(new ApiError(404, 'Episode not found'))
      renderPage('gone')
      expect(await screen.findByRole('heading', { level: 1, name: 'Episode Not Found' })).toBeInTheDocument()
      await waitFor(() => expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex'))
    })
  })

  it('says the transcript could not load right now on any other failure, and loads it in place on "Try again"', async () => {
    mockApi.podcastEpisode.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const { container } = renderPage()

    const heading = await screen.findByRole('heading', { level: 1, name: "This transcript couldn't load" })
    expect(screen.getByRole('alert')).toContainElement(heading)
    expect(screen.queryByText(/not found|taken down/i)).toBeNull()
    expect(container.querySelector('a[href="/podcast"]')).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Welcome to the week.')).toBeInTheDocument()
  })

  it('has no a11y violations', async () => {
    const { container } = renderPage()
    await screen.findByText('Welcome to the week.')
    expect(await axe(container)).toHaveNoViolations()
  })
})
