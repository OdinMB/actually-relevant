import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AdminGlossary, AdminGlossaryEntry } from '@shared/types'
import { renderAdminRoutes } from '../../test/admin'

const mockAdmin = vi.hoisted(() => ({ glossary: { get: vi.fn(), matches: vi.fn(), removeEntry: vi.fn(), removeMatch: vi.fn() } }))
vi.mock('../../lib/admin-api', async importOriginal => ({
  ...(await importOriginal<typeof import('../../lib/admin-api')>()),
  adminApi: mockAdmin,
}))

import GlossaryAdminPage from './GlossaryAdminPage'

const entry: AdminGlossaryEntry = {
  id: 'e1',
  slug: 'el-nino',
  headword: 'El Niño',
  aliases: ['El Nino'],
  status: 'active',
  sentences: [{ text: 'Kept one.', sourceIds: ['S1'] }],
  sources: [{ id: 'S1', url: 'https://noaa.example/enso', title: 'What is ENSO?', outlet: 'NOAA', date: null }],
  drafted: [
    { text: 'Kept one.', kept: true, problems: [] },
    { text: 'Dropped one.', kept: false, problems: ['not stated in the source'] },
  ],
  why: null,
  checkedAt: '2026-12-01T00:00:00.000Z',
  costUsd: 0.021,
  writerModel: 'large-model',
  helps: 3,
  judged: 4,
  removedAt: null,
}

const state = (over: Partial<AdminGlossary> = {}): AdminGlossary => ({ on: true, entries: [entry], terms: 12, storiesNamed: 340, ...over })

function renderPage(path = '/admin/glossary') {
  return renderAdminRoutes([{ path: '/admin/glossary', element: <GlossaryAdminPage /> }], { history: [path] })
}

beforeEach(() => {
  vi.clearAllMocks()
  mockAdmin.glossary.matches.mockResolvedValue([
    {
      id: 'm1',
      storyId: 's1',
      storySlug: 'coffee',
      storyTitle: 'Coffee harvest falls',
      verdict: 'helps',
      via: 'text',
      judgedAt: '2026-12-01T00:00:00.000Z',
      removedAt: null,
    },
  ])
  mockAdmin.glossary.removeEntry.mockResolvedValue(undefined)
  mockAdmin.glossary.removeMatch.mockResolvedValue(undefined)
})

describe('GlossaryAdminPage', () => {
  it('lists the entries with how often they help, and says when the glossary is off', async () => {
    mockAdmin.glossary.get.mockResolvedValue(state({ on: false }))
    renderPage()
    expect(await screen.findByRole('button', { name: /El Niño/ })).toHaveTextContent('Helps 3 of 4')
    expect(screen.getByText(/The glossary is switched off/)).toBeInTheDocument()
    expect(screen.getByText('340 stories named · 12 terms waiting for enough stories · 1 entry shown')).toBeInTheDocument()
  })

  it('opens an entry from the address: what the checks dropped, its stories, and the two removals', async () => {
    mockAdmin.glossary.get.mockResolvedValue(state())
    renderPage('/admin/glossary?open=e1')
    expect(await screen.findByText('Dropped one.')).toBeInTheDocument()
    expect(screen.getByText('(not stated in the source)')).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: 'Remove from this story' }))
    expect(mockAdmin.glossary.removeMatch).toHaveBeenCalledWith('m1')

    await userEvent.click(screen.getByRole('button', { name: 'Remove entry' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove' }))
    expect(mockAdmin.glossary.removeEntry).toHaveBeenCalledWith('e1')
  })
})
