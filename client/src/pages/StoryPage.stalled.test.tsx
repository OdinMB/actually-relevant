import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { queryClient as appQueryClient } from '../lib/query'
import { READ_RESPONSE_TIMEOUT_MS } from '../lib/api'
import { stalledFetch, type FetchMock } from '../test/fetch'
import { makeStory } from '../test/stories'
import StoryPage from './StoryPage'

// The real API client: every request goes to a connection that never answers.
let fetchMock: FetchMock

function renderPage() {
  // The app's own query defaults, so the page retries as it does for readers
  const client = new QueryClient({ defaultOptions: appQueryClient.getDefaultOptions() })
  render(
    <HelmetProvider>
      <MemoryRouter initialEntries={['/stories/stalled-story']}>
        <QueryClientProvider client={client}>
          <Routes>
            <Route path="/stories/:slug" element={<StoryPage />} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>
    </HelmetProvider>,
  )
}

async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

const failureHeading = () => screen.queryByRole('heading', { level: 1, name: "This story couldn't load" })
const storyRequests = () => fetchMock.mock.calls.filter(([url]) => url === '/api/stories/stalled-story').length

beforeEach(() => {
  vi.useFakeTimers()
  fetchMock = stalledFetch()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('StoryPage on a connection that never answers', () => {
  it('gives up after a second attempt and offers "Try again", instead of keeping its skeleton', async () => {
    renderPage()

    // The first attempt gives up at the limit, and the retry starts a second later (TanStack
    // Query's first retry delay); the page keeps its skeleton meanwhile
    await wait(READ_RESPONSE_TIMEOUT_MS + 1500)
    expect(storyRequests()).toBe(2)
    expect(failureHeading()).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()

    // The retry gives up at the limit too: 41 s after the page opened
    await wait(READ_RESPONSE_TIMEOUT_MS - 1000)
    expect(failureHeading()).toBeNull()
    await wait(1000)
    expect(storyRequests()).toBe(2)
    expect(failureHeading()).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('The connection may have dropped, or the site is busy right now. Please try again.')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled()
    expect(screen.queryByText(/not found|removed/i)).toBeNull()
  })

  it('shows the story without context once the context request gives up, instead of keeping its skeleton', async () => {
    const story = makeStory({ slug: 'stalled-story', title: 'Arrived headline' })
    fetchMock = stalledFetch({
      '/api/stories/stalled-story': () => new Response(JSON.stringify(story)),
      '/api/stories/stalled-story/timeline': () => new Response(JSON.stringify({ timeline: null })),
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()
    const storyHeading = () => screen.queryByRole('heading', { level: 1, name: /Arrived headline/ })

    await wait(READ_RESPONSE_TIMEOUT_MS - 1)
    expect(storyHeading()).toBeNull()

    // A moment past the limit, for TanStack Query's batched notifications to reach the page
    await wait(100)
    expect(storyHeading()).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
