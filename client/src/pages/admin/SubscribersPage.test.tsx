import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import SubscribersPage from './SubscribersPage'
import { adminApi } from '../../lib/admin-api'
import { BRAND } from '../../config'

vi.mock('../../lib/admin-api', () => ({
  adminApi: { subscribers: { list: vi.fn() } },
}))

const listMock = vi.mocked(adminApi.subscribers.list)

const baseReconciliation = {
  db: { total: 2, confirmed: 1, pending: 1 },
  plunk: {
    available: true,
    partial: false,
    truncated: false,
    total: 3,
    subscribed: 2,
    subscribedByEdition: { full: 1, uplifting: 1 },
    unsubscribed: 1,
    unsubscribedNotInDb: 1,
    error: null,
  },
  mismatches: 1,
  rows: [
    {
      email: 'alice@example.com',
      dbStatus: 'confirmed' as const,
      dbConfirmedAt: '2026-02-01T00:00:00Z',
      dbCreatedAt: '2026-01-01T00:00:00Z',
      plunkStatus: 'subscribed' as const,
      plunkContactId: 'p1',
      plunkEdition: 'uplifting' as const,
      mismatch: false,
    },
    {
      email: 'bob@example.com',
      dbStatus: 'confirmed' as const,
      dbConfirmedAt: '2026-02-01T00:00:00Z',
      dbCreatedAt: '2026-01-01T00:00:00Z',
      plunkStatus: null,
      plunkContactId: null,
      plunkEdition: null,
      mismatch: true,
    },
  ],
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <HelmetProvider>
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <SubscribersPage />
        </QueryClientProvider>
      </MemoryRouter>
    </HelmetProvider>,
  )
}

describe('SubscribersPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders the reconciliation rows and flags a mismatch', async () => {
    listMock.mockResolvedValue(baseReconciliation)
    renderPage()

    expect(await screen.findByText('alice@example.com')).toBeInTheDocument()
    expect(screen.getByText('bob@example.com')).toBeInTheDocument()
    expect(screen.getByText('drift')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /export csv/i })).toBeInTheDocument()
  })

  it("shows each contact's edition and the subscribed count per edition, for the check against Plunk's segments", async () => {
    listMock.mockResolvedValue(baseReconciliation)
    renderPage()

    const alice = (await screen.findByText('alice@example.com')).closest('tr')!
    expect(within(alice).getAllByText('uplifting').length).toBeGreaterThan(0)
    expect(screen.getByRole('columnheader', { name: 'Edition' })).toBeInTheDocument()
    expect(screen.getByText('Subscribed by edition')).toBeInTheDocument()
    expect(screen.getByText('1 / 1')).toBeInTheDocument()
    expect(screen.getByText(`full / ${BRAND.upliftingEdition}`)).toBeInTheDocument()
  })

  it('shows a "Plunk unavailable" notice when Plunk could not be read', async () => {
    listMock.mockResolvedValue({
      ...baseReconciliation,
      plunk: {
        available: false,
        partial: false,
        truncated: false,
        total: null,
        subscribed: null,
        subscribedByEdition: null,
        unsubscribed: null,
        unsubscribedNotInDb: null,
        error: 'PROJECT_DISABLED',
      },
      mismatches: 0,
      rows: [
        {
          email: 'alice@example.com',
          dbStatus: 'confirmed' as const,
          dbConfirmedAt: null,
          dbCreatedAt: '2026-01-01T00:00:00Z',
          plunkStatus: null,
          plunkContactId: null,
          plunkEdition: null,
          mismatch: false,
        },
      ],
    })
    renderPage()

    expect(await screen.findByText(/Plunk is unavailable/i)).toBeInTheDocument()
  })

  it('shows an empty state when there are no rows', async () => {
    listMock.mockResolvedValue({
      db: { total: 0, confirmed: 0, pending: 0 },
      plunk: {
        available: true,
        partial: false,
        truncated: false,
        total: 0,
        subscribed: 0,
        subscribedByEdition: { full: 0, uplifting: 0 },
        unsubscribed: 0,
        unsubscribedNotInDb: 0,
        error: null,
      },
      mismatches: 0,
      rows: [],
    })
    renderPage()

    expect(await screen.findByText('No subscribers yet')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /export csv/i })).not.toBeInTheDocument()
  })
})
