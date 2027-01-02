import { describe, it, expect, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { renderAdminRoutes } from '../../test/admin'
import ApiUsagePage from './ApiUsagePage'

const mockApiUsage = vi.hoisted(() => vi.fn())
vi.mock('../../lib/admin-api', () => ({ adminApi: { apiUsage: mockApiUsage } }))

const usage = {
  days: [
    { day: '2027-01-02', requests: 1200, limited: 30, widgetViews: 4, addresses: 12, busiest: { requests: 900, program: 'python-requests' } },
    { day: '2027-01-01', requests: 0, limited: 0, widgetViews: 0, addresses: 0, busiest: null },
  ],
  callers: [
    { caller: 'direct', program: 'python-requests', requests: 900, limited: 30 },
    { caller: 'news.example.org', program: 'browser', requests: 300, limited: 0 },
  ],
  routes: [{ route: '/api/stories', requests: 1200 }],
  widgetSites: [],
}

const renderPage = (address = '/admin/api-usage') => renderAdminRoutes([{ path: '/admin/api-usage', element: <ApiUsagePage /> }], { history: [address] })
const rowsOf = (table: HTMLElement) =>
  within(table)
    .getAllByRole('row')
    .slice(1)
    .map(row => row.textContent)

describe('ApiUsagePage', () => {
  it('shows how much of a day one caller made, and who calls with what share', async () => {
    mockApiUsage.mockResolvedValue(usage)
    renderPage()
    expect(rowsOf(await screen.findByRole('table', { name: 'By day' }))).toEqual(['2027-01-021,2003012+900 (75%), python-requests4', '2027-01-0100----0'])
    expect(rowsOf(screen.getByRole('table', { name: 'Who calls' }))).toEqual(['python-requestsnone90075%30', 'browsernews.example.org30025%0'])
    expect(screen.getByText('No widget views in this time.')).toBeInTheDocument()
  })

  it('keeps the chosen range in the address', async () => {
    mockApiUsage.mockResolvedValue(usage)
    const { router } = renderPage('/admin/api-usage?days=7')
    await screen.findByRole('table', { name: 'By day' })
    expect(mockApiUsage).toHaveBeenLastCalledWith(7)
    fireEvent.click(screen.getByRole('button', { name: '90 days' }))
    await waitFor(() => expect(mockApiUsage).toHaveBeenLastCalledWith(90))
    expect(router.state.location.search).toBe('?days=90')
  })
})
