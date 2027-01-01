import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import type { Newsletter, NewsletterSend, Story } from '@shared/types'
import { ToastProvider } from '../ui/Toast'
import { BRAND } from '../../config'

const mockNewsletters = vi.hoisted(() => ({
  listSends: vi.fn(),
  markSendFailed: vi.fn(),
  assign: vi.fn(),
  select: vi.fn(),
  update: vi.fn(),
  note: vi.fn(),
  attachNote: vi.fn(),
}))
const mockStories = vi.hoisted(() => ({ batch: vi.fn(), newerCoverage: vi.fn(), list: vi.fn() }))
const mockIssues = vi.hoisted(() => ({ list: vi.fn() }))
vi.mock('../../lib/admin-api', async importOriginal => ({
  ...(await importOriginal<typeof import('../../lib/admin-api')>()),
  adminApi: { newsletters: mockNewsletters, stories: mockStories, issues: mockIssues },
}))

import { NewsletterDetail } from './NewsletterDetail'

const HTML = '<p>v1</p>'

const issue = (overrides: Partial<Newsletter> = {}): Newsletter => ({
  id: 'nl-1',
  title: 'Week 8, 2026',
  edition: 'full',
  content: '## A story',
  html: HTML,
  storyIds: [],
  selectedStoryIds: [],
  status: 'draft',
  slug: 'week-8-2026',
  publishedAt: null,
  createdAt: '2026-10-24T00:00:00Z',
  updatedAt: '2026-10-24T00:00:00Z',
  ...overrides,
})

const send = (overrides: Partial<NewsletterSend>): NewsletterSend => ({
  id: 'send-1',
  newsletterId: 'nl-1',
  plunkCampaignId: 'c1',
  isTest: false,
  status: 'sending',
  htmlContent: HTML,
  stats: {},
  errorMessage: null,
  sentAt: null,
  createdAt: '2026-10-24T00:00:00Z',
  updatedAt: '2026-10-24T00:00:00Z',
  ...overrides,
})

/** Render the page; `rerenderWith` gives it the issue as the cache would after a change on the server. */
function renderDetail(newsletter: Newsletter) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const tree = (current: Newsletter) => (
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <ToastProvider>
          <NewsletterDetail newsletter={current} />
        </ToastProvider>
      </QueryClientProvider>
    </MemoryRouter>
  )
  const result = render(tree(newsletter))
  return { ...result, rerenderWith: (current: Newsletter) => result.rerender(tree(current)) }
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const sendLiveButton = async () => {
  await waitFor(() => expect(screen.queryByText(/Loading send history/)).toBeNull())
  return button('Send to Subscribers')
}

beforeEach(() => {
  vi.clearAllMocks()
  mockStories.batch.mockResolvedValue([])
  mockStories.newerCoverage.mockResolvedValue([])
  mockNewsletters.note.mockResolvedValue({ note: null, waiting: [], refusal: null })
  mockIssues.list.mockResolvedValue([])
})

const story = (id: string, title: string) => ({ id, title, sourceTitle: title, dateCrawled: '2026-10-20T00:00:00Z', relevance: 7 }) as Story

describe('NewsletterDetail', () => {
  it('locks building and editing of a sent, published issue, but not unpublishing it', async () => {
    mockNewsletters.listSends.mockResolvedValue([send({ status: 'sending' }), send({ id: 'test', isTest: true, status: 'sent' })])
    renderDetail(issue({ status: 'published' }))

    expect(await sendLiveButton()).toBeDisabled()
    for (const name of ['Generate Longlist', 'Select Stories', 'Generate Content', 'Generate HTML', 'Rename']) expect(button(name), name).toBeDisabled()
    for (const edit of screen.getAllByRole('button', { name: 'Edit' })) expect(edit).toBeDisabled()
    expect(button('Unpublish')).toBeEnabled()
    expect(button('Send Test')).toBeEnabled()
  })

  it('leaves a sent issue that is unpublished open for editing, and never sendable again', async () => {
    mockNewsletters.listSends.mockResolvedValue([send({ status: 'sending' }), send({ id: 'test', isTest: true, status: 'sent' })])
    renderDetail(issue())

    expect(await sendLiveButton()).toBeDisabled()
    expect(button('Generate Content')).toBeEnabled()
  })

  it("names an Actually Uplifting issue's audience on its send button and in the confirmation", async () => {
    mockNewsletters.listSends.mockResolvedValue([send({ id: 'test', isTest: true, status: 'sent' })])
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    renderDetail(issue({ edition: 'uplifting' }))

    await waitFor(() => expect(screen.queryByText(/Loading send history/)).toBeNull())
    expect(screen.queryByRole('button', { name: 'Send to Subscribers' })).toBeNull()
    await userEvent.click(button(`Send to ${BRAND.upliftingEdition} subscribers`))
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining(`to all ${BRAND.upliftingEdition} subscribers`))
    confirm.mockRestore()
  })

  it('allows the live send only after a test email of the current HTML', async () => {
    mockNewsletters.listSends.mockResolvedValue([send({ id: 'test', isTest: true, status: 'sent', htmlContent: '<p>older</p>' })])
    const { unmount } = renderDetail(issue())
    expect(await sendLiveButton()).toBeDisabled()
    unmount()

    mockNewsletters.listSends.mockResolvedValue([send({ id: 'test', isTest: true, status: 'sent' })])
    renderDetail(issue())
    expect(await sendLiveButton()).toBeEnabled()
  })

  it('marks an unconfirmed send as not sent after a confirmation', async () => {
    mockNewsletters.listSends.mockResolvedValue([send({ id: 'live', status: 'draft', errorMessage: 'Plunk may have accepted this send' })])
    mockNewsletters.markSendFailed.mockResolvedValue(send({ id: 'live', status: 'failed' }))
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    renderDetail(issue())

    expect(await sendLiveButton()).toBeDisabled()
    expect(button('Generate Content')).toBeDisabled()
    await userEvent.click(button('Mark as not sent'))
    expect(mockNewsletters.markSendFailed).not.toHaveBeenCalled()
    await userEvent.click(button('Mark as not sent'))

    await waitFor(() => expect(mockNewsletters.markSendFailed).toHaveBeenCalledWith('nl-1', 'live'))
    expect(confirm).toHaveBeenCalledTimes(2)
  })

  it('flags a selected story that newer coverage may have overtaken, linking the newer story, and still allows the send', async () => {
    mockNewsletters.listSends.mockResolvedValue([send({ id: 'test', isTest: true, status: 'sent' })])
    mockStories.batch.mockResolvedValue([story('s1', 'US orders total blockade of key oil route'), story('s2', 'Wetlands bill passes')])
    mockStories.newerCoverage.mockResolvedValue([
      {
        storyId: 's1',
        newer: [{ id: 's9', title: 'US orders blockade of Iranian ports', publisher: 'Wire A', reportedAt: '2026-10-29T10:00:00Z', reason: 'same_event' }],
      },
    ])
    renderDetail(issue({ selectedStoryIds: ['s1', 's2'] }))

    const newerLink = await screen.findByRole('link', { name: 'US orders blockade of Iranian ports' })
    expect(newerLink).toHaveAttribute('href', '/admin/stories/s9')
    expect(mockStories.newerCoverage).toHaveBeenCalledWith(['s1', 's2'])
    const flaggedRow = screen.getByRole('link', { name: 'US orders total blockade of key oil route' }).closest('tr')!
    expect(flaggedRow).toContainElement(newerLink)
    const quietRow = screen.getByRole('link', { name: 'Wetlands bill passes' }).closest('tr')!
    expect(quietRow).not.toHaveTextContent('Newer coverage')
    expect(await sendLiveButton()).toBeEnabled()
  })

  it('names each pick the selection replaced with newer coverage', async () => {
    mockNewsletters.listSends.mockResolvedValue([])
    const replaced = {
      replacedId: 's1',
      replacedTitle: 'US orders total blockade of key oil route',
      newerId: 's9',
      newerTitle: 'US orders blockade of Iranian ports',
    }
    mockNewsletters.select
      .mockResolvedValueOnce({ ...issue({ selectedStoryIds: ['s9'] }), replacedWithNewer: [{ ...replaced, reason: 'same_event' }] })
      .mockResolvedValueOnce({ ...issue({ selectedStoryIds: ['s9'] }), replacedWithNewer: [] })
    renderDetail(issue({ storyIds: ['s1', 's9'] }))

    await userEvent.click(button('Select Stories'))
    await userEvent.click(await screen.findByRole('button', { name: 'Select' }))
    expect(await screen.findByText('Stories selected. Replaced with newer coverage: US orders total blockade of key oil route')).toBeInTheDocument()
    // Untouched, the dialog asks for the weekly selection
    expect(mockNewsletters.select).toHaveBeenCalledWith('nl-1', {})

    await userEvent.click(button('Select Stories'))
    await userEvent.click(await screen.findByRole('button', { name: 'Select' }))
    expect(await screen.findByText('Stories selected')).toBeInTheDocument()
  })

  it("sends an editor's total and brief from the Select Stories dialog", async () => {
    mockNewsletters.listSends.mockResolvedValue([])
    mockNewsletters.select.mockResolvedValue({ ...issue(), replacedWithNewer: [] })
    renderDetail(issue({ storyIds: ['s1', 's2'] }))

    await userEvent.click(button('Select Stories'))
    await userEvent.click(await screen.findByRole('radio', { name: 'A number in total' }))
    const select = screen.getByRole('button', { name: 'Select' })
    // A count is needed before it can be sent
    expect(select).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Stories in total'), '12')
    await userEvent.type(screen.getByLabelText('Brief for the AI (optional)'), 'The year in review')
    await userEvent.click(select)

    await waitFor(() => expect(mockNewsletters.select).toHaveBeenCalledWith('nl-1', { total: 12, brief: 'The year in review' }))
  })

  it("generates an editor's longlist and names how many matched when it kept the most relevant", async () => {
    mockNewsletters.listSends.mockResolvedValue([])
    mockNewsletters.assign.mockResolvedValue({ ...issue({ storyIds: ['s1', 's2'] }), matched: 340 })
    renderDetail(issue())

    await userEvent.click(button('Generate Longlist'))
    await userEvent.click(await screen.findByRole('radio', { name: 'Last year' }))
    await userEvent.selectOptions(screen.getByLabelText('Relevance rating'), '7')
    await userEvent.click(screen.getByRole('button', { name: 'Generate' }))

    const year = new Date().getUTCFullYear() - 1
    await waitFor(() =>
      expect(mockNewsletters.assign).toHaveBeenCalledWith('nl-1', {
        crawledAfter: `${year}-01-01T00:00:00.000Z`,
        crawledBefore: `${year}-12-31T23:59:59.999Z`,
        minRelevance: 7,
      }),
    )
    expect(await screen.findByText('Longlist: the 2 most relevant of 340 matching stories')).toBeInTheDocument()
  })

  it('adds a story found by search to the longlist, or to the selection leaving the longlist', async () => {
    mockNewsletters.listSends.mockResolvedValue([])
    mockNewsletters.update.mockImplementation((_id: string, data: Partial<Newsletter>) => Promise.resolve(issue(data)))
    const found = (id: string, title: string) =>
      ({ id, title, sourceTitle: title, relevance: 7, dateCrawled: '2026-03-02T08:00:00Z', issue: null }) as unknown as Story
    mockStories.list.mockResolvedValue({
      data: [found('s7', 'Malaria vaccine reaches 20 countries'), found('s1', 'Already listed')],
      total: 2,
      page: 1,
      pageSize: 10,
      totalPages: 1,
    })
    renderDetail(issue({ storyIds: ['s1'] }))

    await userEvent.type(screen.getByLabelText('Search published stories'), 'malaria')
    await userEvent.click(button('Search'))
    expect(await screen.findByText('Malaria vaccine reaches 20 countries')).toBeInTheDocument()
    expect(mockStories.list).toHaveBeenCalledWith({ status: 'published', search: 'malaria', sort: 'rating_desc', page: 1, pageSize: 10 })
    // A story already on the longlist says so
    expect(button('On longlist')).toBeDisabled()

    await userEvent.click(screen.getAllByRole('button', { name: 'Add to longlist' })[0]!)
    await waitFor(() => expect(mockNewsletters.update).toHaveBeenCalledWith('nl-1', { storyIds: ['s1', 's7'] }))
    await userEvent.click(screen.getAllByRole('button', { name: 'Add to selection' })[1]!)
    await waitFor(() => expect(mockNewsletters.update).toHaveBeenCalledWith('nl-1', { storyIds: [], selectedStoryIds: ['s1'] }))
  })

  it('offers Actually Uplifting no count per topic and no tone filter', async () => {
    mockNewsletters.listSends.mockResolvedValue([])
    renderDetail(issue({ edition: 'uplifting' }))

    await userEvent.click(button('Select Stories'))
    expect(await screen.findByRole('radio', { name: 'A number in total' })).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'A number per topic' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    await userEvent.click(button('Generate Longlist'))
    expect(await screen.findByRole('radio', { name: 'Last year' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Uplifting stories only')).toBeNull()
  })

  it('shows the email a note change rendered on the server, but keeps an HTML edit in progress', async () => {
    mockNewsletters.listSends.mockResolvedValue([])
    const { rerenderWith } = renderDetail(issue())
    expect(screen.getByTitle('Email preview')).toHaveAttribute('srcdoc', HTML)

    rerenderWith(issue({ html: '<p>v2 with a note</p>' }))
    expect(screen.getByTitle('Email preview')).toHaveAttribute('srcdoc', '<p>v2 with a note</p>')

    // The HTML section's Edit (the Content section's comes first)
    await userEvent.click(screen.getAllByRole('button', { name: 'Edit' })[1]!)
    const htmlBox = document.getElementById('nl-html') as HTMLTextAreaElement
    fireEvent.change(htmlBox, { target: { value: '<p>mine</p>' } })
    rerenderWith(issue({ html: '<p>v3</p>' }))
    expect(htmlBox).toHaveValue('<p>mine</p>')
  })

  it("offers the edition's waiting notes, and holds a note change while edits are unsaved", async () => {
    mockNewsletters.listSends.mockResolvedValue([])
    mockNewsletters.note.mockResolvedValue({
      note: null,
      waiting: [{ id: 'note-1', body: 'Thanks for reading this year.', signedBy: 'The editors', createdAt: '2026-12-20T00:00:00Z' }],
      refusal: null,
    })
    renderDetail(issue())

    const menu = await screen.findByLabelText('Attach a waiting note')
    expect(mockNewsletters.note).toHaveBeenCalledWith('nl-1')
    await userEvent.selectOptions(menu, 'note-1')
    expect(button('Attach')).toBeEnabled()

    await userEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]!)
    fireEvent.change(document.getElementById('nl-content')!, { target: { value: 'An edit' } })
    expect(button('Attach')).toBeDisabled()
    expect(screen.getByText('Save or cancel your edits first.')).toBeInTheDocument()
  })
})
