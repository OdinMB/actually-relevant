import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axe } from 'vitest-axe'
import type { NoteOnPage } from '@shared/types'
import { renderAdminRoutes } from '../../test/admin'

const mockNewsletters = vi.hoisted(() => ({ note: vi.fn(), attachNote: vi.fn(), detachNote: vi.fn() }))
const mockPodcasts = vi.hoisted(() => ({ note: vi.fn(), attachNote: vi.fn(), detachNote: vi.fn() }))
vi.mock('../../lib/admin-api', async importOriginal => ({
  ...(await importOriginal<typeof import('../../lib/admin-api')>()),
  adminApi: { newsletters: mockNewsletters, podcasts: mockPodcasts },
}))

import { ApiError } from '../../lib/admin-api'
import { HeldNoteCard } from './HeldNoteCard'

const WAITING = { id: 'note-2', body: 'A second note,\n\nwith two paragraphs.', signedBy: 'The editors', createdAt: '2026-12-20T00:00:00Z' }
const CARRIED = { id: 'note-1', body: 'Thanks for reading this year.', signedBy: 'The editors', createdAt: '2026-12-19T00:00:00Z' }

function renderCard(props: Partial<Parameters<typeof HeldNoteCard>[0]> = {}) {
  return renderAdminRoutes(
    [
      {
        path: '/admin/podcasts/:id',
        element: (
          <HeldNoteCard
            kind="podcast"
            id="pod-1"
            version="v1"
            heading="h2"
            takesHint="Writing the script takes the oldest note waiting for this show."
            changeHint="Written show notes are rebuilt."
            {...props}
          />
        ),
      },
    ],
    { history: ['/admin/podcasts/pod-1'] },
  )
}

const onPage = (over: Partial<NoteOnPage> = {}): NoteOnPage => ({ note: null, waiting: [], refusal: null, ...over })

beforeEach(() => {
  vi.clearAllMocks()
  mockPodcasts.attachNote.mockResolvedValue({ id: 'pod-1' })
  mockPodcasts.detachNote.mockResolvedValue({ id: 'pod-1' })
})

describe('HeldNoteCard', () => {
  it('shows the note a draft carries, and removing it puts it back to waiting', async () => {
    mockPodcasts.note.mockResolvedValueOnce(onPage({ note: { ...CARRIED, state: 'taken' } })).mockResolvedValue(onPage({ waiting: [CARRIED] }))
    renderCard()

    expect(await screen.findByText('A note from The editors')).toBeInTheDocument()
    expect(screen.getByText('Thanks for reading this year.')).toBeInTheDocument()
    expect(screen.getByText('Taken')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Remove note' }))

    expect(mockPodcasts.detachNote).toHaveBeenCalledWith('pod-1')
    expect(await screen.findByText('Note removed; it is waiting again')).toBeInTheDocument()
    // The note queries are read again: the note now waits and can be attached by hand
    expect(await screen.findByLabelText('Attach a waiting note')).toBeInTheDocument()
  })

  it('attaches a waiting note chosen by hand', async () => {
    mockPodcasts.note.mockResolvedValue(onPage({ waiting: [CARRIED, WAITING] }))
    renderCard()

    const menu = await screen.findByLabelText('Attach a waiting note')
    expect(screen.getByText('No note. Writing the script takes the oldest note waiting for this show.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Attach' })).toBeDisabled()
    expect(screen.getByRole('option', { name: 'A second note, with two paragraphs. (The editors)' })).toBeInTheDocument()
    await userEvent.selectOptions(menu, 'note-2')
    await userEvent.click(screen.getByRole('button', { name: 'Attach' }))

    expect(mockPodcasts.attachNote).toHaveBeenCalledWith('pod-1', 'note-2')
    expect(await screen.findByText('Note attached to this episode')).toBeInTheDocument()
  })

  it("says the server's refusal when an attach fails", async () => {
    mockPodcasts.note.mockResolvedValue(onPage({ waiting: [WAITING] }))
    mockPodcasts.attachNote.mockRejectedValue(new ApiError(409, 'that note is not waiting for this show'))
    renderCard()

    await userEvent.selectOptions(await screen.findByLabelText('Attach a waiting note'), 'note-2')
    await userEvent.click(screen.getByRole('button', { name: 'Attach' }))
    expect(await screen.findByText('that note is not waiting for this show')).toBeInTheDocument()
  })

  it('shows a used note with the reason it stays, and no buttons', async () => {
    mockPodcasts.note.mockResolvedValue(onPage({ note: { ...CARRIED, state: 'used' }, refusal: 'a published episode keeps its note as it is' }))
    renderCard()

    expect(await screen.findByText('Used')).toBeInTheDocument()
    expect(screen.getByText('A published episode keeps its note as it is.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove note' })).toBeNull()
    expect(screen.queryByLabelText('Attach a waiting note')).toBeNull()
  })

  it('points to the notes page when nothing waits for the show', async () => {
    mockPodcasts.note.mockResolvedValue(onPage())
    renderCard()

    expect(await screen.findByText(/No note is waiting for this show/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Write one' })).toHaveAttribute('href', '/admin/notes')
  })

  it('holds a change while the page is busy, and says why', async () => {
    mockPodcasts.note.mockResolvedValue(onPage({ note: { ...CARRIED, state: 'taken' } }))
    renderCard({ busy: 'A run is working on this episode; wait until it ends.' })

    expect(await screen.findByRole('button', { name: 'Remove note' })).toBeDisabled()
    expect(screen.getByText('A run is working on this episode; wait until it ends.')).toBeInTheDocument()
  })

  it("reads a newsletter issue's note through the newsletter routes", async () => {
    mockNewsletters.note.mockResolvedValue(onPage({ waiting: [WAITING] }))
    renderAdminRoutes(
      [
        {
          path: '/admin/newsletters/:id',
          element: <HeldNoteCard kind="newsletter" id="nl-1" version="v1" heading="h3" takesHint="Generate Content takes it." changeHint="Rendered again." />,
        },
      ],
      { history: ['/admin/newsletters/nl-1'] },
    )
    await waitFor(() => expect(mockNewsletters.note).toHaveBeenCalledWith('nl-1'))
    expect(mockPodcasts.note).not.toHaveBeenCalled()
    expect(await screen.findByRole('heading', { level: 3, name: 'One-off note' })).toBeInTheDocument()
  })

  it('has no detectable accessibility violations', async () => {
    mockPodcasts.note.mockResolvedValue(onPage({ waiting: [WAITING] }))
    const { container } = renderCard()
    await screen.findByLabelText('Attach a waiting note')
    expect(await axe(container)).toHaveNoViolations()
  })
})
