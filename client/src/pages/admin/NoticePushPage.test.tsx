import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, fireEvent, waitFor, within } from '@testing-library/react'
import { ApiError, type NoticePushKind, type NoticePushSettings } from '../../lib/admin-api'
import { renderAdminRoutes } from '../../test/admin'
import NoticePushPage from './NoticePushPage'

const mockApi = vi.hoisted(() => ({
  noticePush: { get: vi.fn(), updateKind: vi.fn(), test: vi.fn() },
  jobs: { serverTime: vi.fn() },
}))

vi.mock('../../lib/admin-api', async importOriginal => ({
  ...(await importOriginal<typeof import('../../lib/admin-api')>()),
  adminApi: mockApi,
}))

function kind(overrides: Partial<NoticePushKind>): NoticePushKind {
  return {
    kind: 'job_failed',
    group: 'jobs',
    label: 'Job failed',
    description: "A job's run failed.",
    enabled: true,
    priority: 4,
    delivery: 'now',
    maxPriority: 5,
    goodNews: false,
    isDefault: true,
    updatedBy: null,
    updatedAt: null,
    ...overrides,
  }
}

const JOB_FAILED = kind({})
const COMPLAINT = kind({ kind: 'plunk_complaint', group: 'plunk', label: 'Spam complaint', priority: 5 })
const PODCAST_READY = kind({
  kind: 'podcast_ready',
  group: 'podcast',
  label: 'Episode ready',
  enabled: false,
  priority: 2,
  isDefault: false,
  updatedBy: { name: 'Odin' },
  updatedAt: '2026-12-06T09:00:00.000Z',
})
const PUBLISHED = kind({ kind: 'podcast_published', group: 'podcast', label: 'Episode published', priority: 1, delivery: 'bundled' })
const SIGNUP = kind({
  kind: 'newsletter_signup',
  group: 'subscriptions',
  label: 'Newsletter registration',
  description: 'Someone confirmed their newsletter registration.',
  priority: 1,
  delivery: 'bundled',
  maxPriority: 2,
  goodNews: true,
})

function settings(overrides: Partial<NoticePushSettings> = {}): NoticePushSettings {
  return {
    configured: true,
    cap: { sent: 3, limit: 50 },
    lastFailure: null,
    kinds: [JOB_FAILED, PODCAST_READY, PUBLISHED, COMPLAINT, SIGNUP],
    ...overrides,
  }
}

const optionsOf = (select: HTMLElement) =>
  Object.fromEntries(
    within(select)
      .getAllByRole('option')
      .map(o => [o.textContent, (o as HTMLOptionElement).disabled]),
  )

function renderPage() {
  return renderAdminRoutes([{ path: '/admin/notices/push', element: <NoticePushPage /> }], { history: ['/admin/notices/push'] })
}

const rowOf = (label: string) => screen.getByText(label).closest('li') as HTMLElement

describe('NoticePushPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockApi.noticePush.get.mockResolvedValue(settings())
    mockApi.noticePush.updateKind.mockImplementation(async (k: string, data: object) => ({ ...JOB_FAILED, kind: k, ...data, isDefault: false }))
    mockApi.jobs.serverTime.mockResolvedValue({ time: '2026-12-06T12:00:00Z', timezone: 'UTC' })
  })

  it('shows one section per source, in the sources order, each with its kinds', async () => {
    renderPage()
    await screen.findByText('Job failed')
    const headings = screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent)
    expect(headings).toEqual(['Jobs', 'Podcast', 'Subscriptions', 'Plunk'])
    const plunk = screen.getByRole('region', { name: 'Plunk' })
    expect(within(plunk).getByText('Spam complaint')).toBeInTheDocument()
    expect(within(plunk).queryByText('Job failed')).not.toBeInTheDocument()
  })

  it('marks the kinds still on their default and names who changed the others', async () => {
    renderPage()
    await screen.findByText('Job failed')
    expect(within(rowOf('Job failed')).getByText('default')).toBeInTheDocument()
    expect(within(rowOf('Episode ready')).queryByText('default')).not.toBeInTheDocument()
    expect(within(rowOf('Episode ready')).getByText(/Odin/)).toBeInTheDocument()
  })

  it('switches a kind off with its priority and delivery kept', async () => {
    renderPage()
    await screen.findByText('Job failed')
    fireEvent.click(within(rowOf('Job failed')).getByRole('switch'))
    await waitFor(() => expect(mockApi.noticePush.updateKind).toHaveBeenCalledWith('job_failed', { enabled: false, priority: 4, delivery: 'now' }))
  })

  it("changes a kind's priority with its on/off and delivery kept", async () => {
    renderPage()
    await screen.findByText('Episode ready')
    fireEvent.change(screen.getByRole('combobox', { name: 'Priority for Episode ready' }), { target: { value: '5' } })
    await waitFor(() => expect(mockApi.noticePush.updateKind).toHaveBeenCalledWith('podcast_ready', { enabled: false, priority: 5, delivery: 'now' }))
  })

  it('moves a kind into the weekly digest with its on/off and priority kept', async () => {
    renderPage()
    await screen.findByText('Episode ready')
    fireEvent.change(screen.getByRole('combobox', { name: 'Delivery for Episode ready' }), { target: { value: 'bundled' } })
    await waitFor(() => expect(mockApi.noticePush.updateKind).toHaveBeenCalledWith('podcast_ready', { enabled: false, priority: 2, delivery: 'bundled' }))
  })

  it('offers the weekly digest only at priority 2 and below', async () => {
    renderPage()
    await screen.findByText('Job failed')
    expect(optionsOf(screen.getByRole('combobox', { name: 'Delivery for Job failed' }))).toEqual({ Now: false, 'Weekly digest': true })
    expect(optionsOf(screen.getByRole('combobox', { name: 'Delivery for Episode ready' }))).toEqual({ Now: false, 'Weekly digest': false })
  })

  it('offers no priority above 2 while a kind is bundled', async () => {
    renderPage()
    await screen.findByText('Episode published')
    expect(optionsOf(screen.getByRole('combobox', { name: 'Priority for Episode published' }))).toEqual({
      '1 min': false,
      '2 low': false,
      '3 default': true,
      '4 high': true,
      '5 urgent': true,
    })
    expect(optionsOf(screen.getByRole('combobox', { name: 'Priority for Job failed' }))).toEqual({
      '1 min': false,
      '2 low': false,
      '3 default': false,
      '4 high': false,
      '5 urgent': false,
    })
  })

  it('offers no priority above the highest the server accepts for a kind the public can raise', async () => {
    mockApi.noticePush.get.mockResolvedValue(settings({ kinds: [{ ...SIGNUP, delivery: 'now' }] }))
    renderPage()
    await screen.findByText('Newsletter registration')
    expect(optionsOf(screen.getByRole('combobox', { name: 'Priority for Newsletter registration' }))).toEqual({
      '1 min': false,
      '2 low': false,
      '3 default': true,
      '4 high': true,
      '5 urgent': true,
    })
  })

  it("says that a good-news kind's first ones and milestones push at priority 2", async () => {
    renderPage()
    await screen.findByText('Newsletter registration')
    expect(within(rowOf('Newsletter registration')).getByText(/first 10 .* milestone.*priority 2/i)).toBeInTheDocument()
    expect(within(rowOf('Job failed')).queryByText(/milestone/i)).not.toBeInTheDocument()
  })

  it('tells when a change could not be saved', async () => {
    mockApi.noticePush.updateKind.mockRejectedValue(new ApiError(500, 'Failed to save the push setting'))
    renderPage()
    await screen.findByText('Job failed')
    fireEvent.click(within(rowOf('Job failed')).getByRole('switch'))
    expect(await screen.findByText(/could not be saved/i)).toBeInTheDocument()
  })

  it("shows a failed test push's reason", async () => {
    mockApi.noticePush.test.mockResolvedValue({ ok: false, reason: 'HTTP 401' })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Send test notification' }))
    expect(await screen.findByText(/HTTP 401/)).toBeInTheDocument()
  })

  it("shows today's count and the last failure", async () => {
    mockApi.noticePush.get.mockResolvedValue(settings({ lastFailure: { at: '2026-12-06T09:00:00.000Z', reason: 'timed out' } }))
    renderPage()
    expect(await screen.findByText(/3 of 50/)).toBeInTheDocument()
    expect(screen.getByText(/timed out/)).toBeInTheDocument()
  })

  it('disables the test while push is not configured, and says what to set', async () => {
    mockApi.noticePush.get.mockResolvedValue(settings({ configured: false }))
    renderPage()
    expect(await screen.findByRole('button', { name: 'Send test notification' })).toBeDisabled()
    expect(screen.getByText(/NTFY_TOPIC/)).toBeInTheDocument()
  })

  it('tells an editor the page is for admins only', async () => {
    mockApi.noticePush.get.mockRejectedValue(new ApiError(403, 'Insufficient permissions'))
    renderPage()
    expect(await screen.findByText('Push settings are for admins only.')).toBeInTheDocument()
    expect(mockApi.noticePush.get).toHaveBeenCalledOnce()
  })
})
