import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import type { PublicGlossaryPage } from '@shared/types'
import { ApiError } from '../lib/api'
import { announcedText } from '../test/stories'
import { SITE_NAME, SITE_URL } from '../config'
import { signUpIn } from '../test/signup'
import { SHORT_MONTH_YEAR, siteDate } from '../test/siteDates'

const mockApi = vi.hoisted(() => ({ glossary: { list: vi.fn(), get: vi.fn() }, getSubscribeToken: vi.fn(), subscribe: vi.fn() }))
vi.mock('../lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  publicApi: mockApi,
}))

import GlossaryPage from './GlossaryPage'
import GlossaryIndexPage from './GlossaryIndexPage'

const page: PublicGlossaryPage = {
  slug: 'el-nino',
  headword: 'El Niño',
  sentences: [
    { text: 'El Niño is a warming of the central Pacific.', sourceIds: ['S1'] },
    { text: 'It recurs every few years.', sourceIds: ['S1', 'S2'] },
  ],
  sources: [
    { id: 'S1', url: 'https://noaa.example/enso', title: 'What is ENSO?', outlet: 'NOAA', date: null },
    { id: 'S2', url: 'https://met.example/el-nino', title: 'El Niño explained', outlet: 'Met Office', date: null },
  ],
  checkedAt: '2026-12-01T00:00:00.000Z',
  stories: 2,
  timeline: null,
  storyList: [
    { slug: 'coffee', title: 'Coffee harvest falls', titleLabel: 'Colombia', datePublished: '2026-11-20T00:00:00.000Z' },
    { slug: 'floods', title: 'Floods in Kenya', titleLabel: null, datePublished: '2026-11-10T00:00:00.000Z' },
  ],
  aiGenerated: { fields: ['headword', 'sentences', 'storyList'], models: ['m'], digitalSourceType: 'x' },
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[path]}>
        <QueryClientProvider client={client}>
          <Routes>
            <Route path="/glossary" element={<GlossaryIndexPage />} />
            <Route path="/glossary/:slug" element={<GlossaryPage />} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>
    </HelmetProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mockApi.getSubscribeToken.mockResolvedValue({ token: 'form-token', editionChoice: true })
})

describe('GlossaryPage', () => {
  it('shows the entry: headword, AI label, cited sentences, sources and the stories it explains, with the head the backend writes too', async () => {
    mockApi.glossary.get.mockResolvedValue(page)
    renderAt('/glossary/el-nino')
    expect(await screen.findByRole('heading', { level: 1, name: 'El Niño' })).toHaveAttribute('data-ai-generated', 'headword')
    expect(announcedText(screen.getByText(/^Researched and written by/))).toBe('Researched and written by AI.')
    expect(document.querySelector('[data-ai-generated="sentences"]')!.textContent).toBe(
      'El Niño is a warming of the central Pacific.1 It recurs every few years.1,2',
    )
    expect(screen.getByRole('link', { name: 'El Niño explained' })).toHaveAttribute('href', 'https://met.example/el-nino')
    expect(screen.getByText(`Checked ${siteDate('2026-12-01', SHORT_MONTH_YEAR)} · Explains 2 stories`)).toBeInTheDocument()
    const stories = screen.getByRole('region', { name: 'Stories it explains' })
    expect(within(stories).getByRole('link', { name: 'AI-generated Colombia: Coffee harvest falls' })).toHaveAttribute('href', '/stories/coffee')
    await waitFor(() => expect(document.title).toBe(`El Niño: glossary - ${SITE_NAME}`))
    expect(document.head.querySelector('meta[name="description"]')).toHaveAttribute(
      'content',
      'El Niño is a warming of the central Pacific. Researched and written by AI.',
    )
    expect(document.head.querySelector('link[rel="canonical"]')).toHaveAttribute('href', `${SITE_URL}/glossary/el-nino`)
  })

  it('cuts a long first sentence at a word, so the description still ends with the AI label, as the backend does', async () => {
    mockApi.glossary.get.mockResolvedValue({ ...page, sentences: [{ text: 'word '.repeat(60).trim(), sourceIds: ['S1'] }] })
    renderAt('/glossary/el-nino')
    await screen.findByRole('heading', { level: 1, name: 'El Niño' })
    await waitFor(() =>
      expect(document.head.querySelector('meta[name="description"]')?.getAttribute('content')).toMatch(/word… Researched and written by AI\.$/),
    )
    expect(document.head.querySelector('meta[name="description"]')!.getAttribute('content')!.length).toBeLessThanOrEqual(160)
  })

  it('marks the headword, the sentences and the stories it explains as AI-written, by their API fields', async () => {
    mockApi.glossary.get.mockResolvedValue(page)
    renderAt('/glossary/el-nino')
    await screen.findByRole('heading', { level: 1, name: 'El Niño' })
    const marked = Array.from(document.querySelectorAll('[data-ai-generated]')).map(el => `${el.localName} ${el.getAttribute('data-ai-generated')}`)
    expect(marked).toEqual(['h1 headword', 'p sentences', 'section storyList'])
  })

  it.each([
    ['after the stories it explains', page],
    ['after its sources when it lists no stories', { ...page, storyList: [] }],
  ])('asks for the newsletter at the end, %s, outside everything AI-written', async (_, entry) => {
    mockApi.glossary.get.mockResolvedValue(entry)
    renderAt('/glossary/el-nino')
    const signup = await screen.findByRole('region', { name: 'Follow stories like this: one email a week' })
    expect(await within(signup).findByRole('textbox', { name: 'Email address' })).toBeInTheDocument()
    expect(signup.closest('[data-ai-generated]')).toBeNull()
    expect(signup.querySelector('[data-ai-generated]')).toBeNull()
    const last = screen.queryByRole('region', { name: 'Stories it explains' }) ?? screen.getByText(/^Checked /)
    expect(last.compareDocumentPosition(signup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('counts a signup from it as glossary_inline', async () => {
    const saEvent = vi.fn()
    vi.stubGlobal('sa_event', saEvent)
    mockApi.glossary.get.mockResolvedValue(page)
    mockApi.subscribe.mockResolvedValue({ success: true, message: 'ok' })
    try {
      renderAt('/glossary/el-nino')
      await signUpIn(await screen.findByRole('region', { name: 'Follow stories like this: one email a week' }))
      await waitFor(() => expect(saEvent).toHaveBeenCalledWith('newsletter_signup_glossary_inline'))
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('is not found, with noindex, for an entry not shown or while the glossary is off', async () => {
    mockApi.glossary.get.mockRejectedValue(new ApiError(404, 'Glossary entry not found'))
    renderAt('/glossary/el-nino')
    expect(await screen.findByRole('heading', { level: 1, name: 'Glossary Entry Not Found' })).toBeInTheDocument()
    await waitFor(() => expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex'))
  })
})

describe('GlossaryIndexPage', () => {
  it('lists every entry shown by headword, each linking its page', async () => {
    mockApi.glossary.list.mockResolvedValue({ on: true, entries: [{ slug: 'el-nino', headword: 'El Niño', stories: 3 }] })
    renderAt('/glossary')
    expect(await screen.findByRole('heading', { level: 1, name: 'Glossary' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'El Niño' })).toHaveAttribute('href', '/glossary/el-nino')
    expect(screen.getByText('Explains 3 stories')).toBeInTheDocument()
  })

  it('marks each headword as AI-written, by its API field', async () => {
    mockApi.glossary.list.mockResolvedValue({ on: true, entries: [{ slug: 'el-nino', headword: 'El Niño', stories: 3 }] })
    renderAt('/glossary')
    expect(await screen.findByRole('link', { name: 'El Niño' })).toHaveAttribute('data-ai-generated', 'headword')
    expect(document.querySelectorAll('[data-ai-generated]')).toHaveLength(1)
  })

  it.each([
    ['while the glossary is off', { on: false, entries: [] }],
    ['while no entry is shown yet', { on: true, entries: [] }],
  ])('is not found, with noindex, %s', async (_, list) => {
    mockApi.glossary.list.mockResolvedValue(list)
    renderAt('/glossary')
    expect(await screen.findByRole('heading', { level: 1, name: 'Page Not Found' })).toBeInTheDocument()
    await waitFor(() => expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex'))
  })
})
