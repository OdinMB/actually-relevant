import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axe } from 'vitest-axe'
import type { OneOffNote, OneOffNoteList } from '@shared/types'
import { renderAdminRoutes } from '../../test/admin'
import { BRAND } from '../../config'

const mockNotes = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() }))
vi.mock('../../lib/admin-api', async importOriginal => ({
  ...(await importOriginal<typeof import('../../lib/admin-api')>()),
  adminApi: { notes: mockNotes },
}))

import NotesPage from './NotesPage'

const WAITING_NOTE: OneOffNote = {
  id: 'note-1',
  body: 'Thanks for reading this year.\n\nMore soon: https://example.org/more',
  signedBy: 'The editors',
  createdAt: '2026-12-20T09:00:00Z',
  updatedAt: '2026-12-20T09:00:00Z',
  placements: [
    { target: 'newsletter_full', state: 'waiting', usedAt: null, takenBy: null },
    { target: 'podcast_uplifting', state: 'waiting', usedAt: null, takenBy: null },
  ],
  editRefusal: null,
}

const TAKEN_NOTE: OneOffNote = {
  id: 'note-0',
  body: 'An older note.',
  signedBy: 'The desk',
  createdAt: '2026-12-10T09:00:00Z',
  updatedAt: '2026-12-10T09:00:00Z',
  placements: [
    { target: 'newsletter_full', state: 'used', usedAt: '2026-12-13T05:00:00Z', takenBy: { kind: 'newsletter', id: 'nl-9', title: 'Week 50, 2026' } },
    { target: 'podcast_full', state: 'taken', usedAt: null, takenBy: { kind: 'podcast', id: 'pod-9', title: 'W51: Rivers' } },
  ],
  editRefusal: 'An issue or episode has taken this note: remove it there first, or write a new note if it has been sent or published',
}

const LIST: OneOffNoteList = { notes: [WAITING_NOTE, TAKEN_NOTE], limits: { maxBodyChars: 1000, maxSignedByChars: 60 }, defaultSignedBy: 'The desk' }

function renderPage(path = '/admin/notes') {
  return renderAdminRoutes([{ path: '/admin/notes', element: <NotesPage /> }], { history: [path] })
}

const noteCard = (name: RegExp) => screen.getByRole('article', { name })

beforeEach(() => {
  vi.clearAllMocks()
  mockNotes.list.mockResolvedValue(LIST)
  mockNotes.create.mockResolvedValue(WAITING_NOTE)
  mockNotes.update.mockResolvedValue(WAITING_NOTE)
  mockNotes.delete.mockResolvedValue({ deleted: true })
})

describe('NotesPage', () => {
  it('lists each note with where each place stands and the issue or episode that took it', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { level: 2, name: 'A note from The editors' })).toBeInTheDocument()

    const waiting = noteCard(/The editors/)
    expect(within(waiting).getByText('Newsletter (full edition)')).toBeInTheDocument()
    expect(within(waiting).getByText(`${BRAND.upliftingEdition} podcast`)).toBeInTheDocument()
    expect(within(waiting).getAllByText('Waiting')).toHaveLength(2)
    expect(within(waiting).getByRole('button', { name: 'Edit' })).toBeEnabled()

    const taken = noteCard(/The desk/)
    expect(within(taken).getByText('Used')).toBeInTheDocument()
    expect(within(taken).getByText('Taken by a draft')).toBeInTheDocument()
    expect(within(taken).getByRole('link', { name: 'Week 50, 2026' })).toHaveAttribute('href', '/admin/newsletters/nl-9')
    expect(within(taken).getByRole('link', { name: 'W51: Rivers' })).toHaveAttribute('href', '/admin/podcasts/pod-9')
    expect(within(taken).getByRole('button', { name: 'Edit' })).toBeDisabled()
    expect(within(taken).getByRole('button', { name: 'Delete' })).toBeDisabled()
    expect(within(taken).getByText(/remove it there first/)).toBeInTheDocument()
  })

  it('writes a new note: the sign-off prefilled, a character count, Save only with a place chosen', async () => {
    renderPage('/admin/notes?open=new')
    const body = await screen.findByLabelText('Note')
    expect(screen.getByLabelText('Signed')).toHaveValue('The desk')
    fireEvent.change(body, { target: { value: 'Hello,\n\nreaders.' } })
    expect(screen.getByText('16 / 1,000 characters')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(screen.getByText('Choose at least one place.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('checkbox', { name: 'Podcast (main show)' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Newsletter (full edition)' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(mockNotes.create).toHaveBeenCalledWith({ body: 'Hello,\n\nreaders.', signedBy: 'The desk', targets: ['newsletter_full', 'podcast_full'] })
    expect(await screen.findByText('Note saved; it waits for the next issue or episode')).toBeInTheDocument()
  })

  it('holds a note over the limit, saying so beside the count', async () => {
    renderPage('/admin/notes?open=new')
    fireEvent.change(await screen.findByLabelText('Note'), { target: { value: 'x'.repeat(1001) } })
    await userEvent.click(screen.getByRole('checkbox', { name: 'Newsletter (full edition)' }))
    expect(screen.getByText('1,001 / 1,000 characters')).toBeInTheDocument()
    expect(screen.getByLabelText('Note')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(screen.getByText('Keep the note to 1,000 characters.')).toBeInTheDocument()
  })

  it('edits a waiting note from the address, its fields filled in', async () => {
    renderPage('/admin/notes?open=note-1')
    const body = await screen.findByLabelText('Note')
    expect(body).toHaveValue(WAITING_NOTE.body)
    expect(screen.getByRole('checkbox', { name: `${BRAND.upliftingEdition} podcast` })).toBeChecked()
    await userEvent.click(screen.getByRole('checkbox', { name: `${BRAND.upliftingEdition} podcast` }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(mockNotes.update).toHaveBeenCalledWith('note-1', { body: WAITING_NOTE.body, signedBy: 'The editors', targets: ['newsletter_full'] })
  })

  it('opens no form for a note that can no longer be edited', async () => {
    renderPage('/admin/notes?open=note-0')
    await screen.findByRole('heading', { level: 2, name: 'A note from The desk' })
    expect(screen.queryByLabelText('Note')).toBeNull()
  })

  it('deletes a note after a confirmation', async () => {
    renderPage()
    await screen.findByRole('heading', { level: 2, name: 'A note from The editors' })
    await userEvent.click(within(noteCard(/The editors/)).getByRole('button', { name: 'Delete' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('The note is removed before any issue or episode takes it.')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(mockNotes.delete).toHaveBeenCalledWith('note-1')
    expect(await screen.findByText('Note deleted')).toBeInTheDocument()
  })

  it('says when there are no notes yet', async () => {
    mockNotes.list.mockResolvedValue({ ...LIST, notes: [] })
    renderPage()
    expect(await screen.findByText('No notes yet')).toBeInTheDocument()
  })

  it('has no detectable accessibility violations, with the form open', async () => {
    const { container } = renderPage()
    await screen.findByRole('heading', { level: 2, name: 'A note from The editors' })
    expect(await axe(container)).toHaveNoViolations()
    await userEvent.click(screen.getByRole('button', { name: 'New note' }))
    await screen.findByLabelText('Note')
    expect(await axe(document.body)).toHaveNoViolations()
  })
})
