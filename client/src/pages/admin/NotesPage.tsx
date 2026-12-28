import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import { adminTitle } from '../../lib/adminTitle'
import type { OneOffNote, OneOffNotePlacement } from '@shared/types'
import { useDeleteNote, useOneOffNotes } from '../../hooks/useOneOffNotes'
import { PageHeader } from '../../components/ui/PageHeader'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { LoadingSpinner } from '../../components/ui/LoadingSpinner'
import { ErrorState } from '../../components/ui/ErrorState'
import { EmptyState } from '../../components/ui/EmptyState'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { useToast } from '../../components/ui/Toast'
import { ApiError } from '../../lib/admin-api'
import { formatDate } from '../../lib/constants'
import { NoteEditPanel } from '../../components/admin/NoteEditPanel'
import { NOTE_TARGET_LABEL } from '../../components/admin/oneOffNotes'

const STATE_BADGE: Record<OneOffNotePlacement['state'], { label: string; variant: 'yellow' | 'blue' | 'green' }> = {
  waiting: { label: 'Waiting', variant: 'yellow' },
  taken: { label: 'Taken by a draft', variant: 'blue' },
  used: { label: 'Used', variant: 'green' },
}

function PlacementRow({ placement }: { placement: OneOffNotePlacement }) {
  const badge = STATE_BADGE[placement.state]
  const takenBy = placement.takenBy
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <span className="font-medium text-neutral-800">{NOTE_TARGET_LABEL[placement.target]}</span>
      <Badge variant={badge.variant}>{badge.label}</Badge>
      {takenBy && (
        <Link
          to={`/admin/${takenBy.kind === 'newsletter' ? 'newsletters' : 'podcasts'}/${takenBy.id}`}
          className="text-brand-700 hover:text-brand-800 underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          {takenBy.title}
        </Link>
      )}
      {placement.state === 'used' && !takenBy && (
        <span className="text-neutral-500">(its {placement.target.startsWith('newsletter') ? 'issue' : 'episode'} was deleted)</span>
      )}
      {placement.usedAt && <span className="text-neutral-500">{formatDate(placement.usedAt)}</span>}
    </li>
  )
}

function NoteCard({ note, onEdit, onDelete }: { note: OneOffNote; onEdit: () => void; onDelete: () => void }) {
  const waiting = note.placements.some(p => p.state === 'waiting')
  return (
    <article aria-label={`Note from ${note.signedBy}, ${formatDate(note.createdAt)}`} className="bg-white rounded-lg border border-neutral-200 p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-neutral-900">A note from {note.signedBy}</h2>
          <p className="text-xs text-neutral-500">Written {formatDate(note.createdAt)}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={onEdit} disabled={!!note.editRefusal} title={note.editRefusal ?? undefined}>
            Edit
          </Button>
          <Button variant="ghost" size="sm" onClick={onDelete} disabled={!waiting} title={waiting ? undefined : 'Nothing of this note is waiting'}>
            Delete
          </Button>
        </div>
      </div>
      <p className="text-sm text-neutral-700 whitespace-pre-wrap">{note.body}</p>
      <ul className="space-y-1" aria-label="Where it goes">
        {note.placements.map(p => (
          <PlacementRow key={p.target} placement={p} />
        ))}
      </ul>
      {note.editRefusal && <p className="text-xs text-neutral-500">{note.editRefusal}.</p>}
    </article>
  )
}

/**
 * One-off notes (`/admin/notes`, linked from the Newsletters and Podcasts headers): a person's
 * note for the next issue or episode of up to four places, and where each place stands. The form
 * opens from the address (`?open=new`, `?open=<id>`).
 */
export default function NotesPage() {
  const notesQuery = useOneOffNotes()
  const deleteNote = useDeleteNote()
  const { toast } = useToast()
  const [params, setParams] = useSearchParams()
  const [deleting, setDeleting] = useState<OneOffNote | null>(null)

  const open = params.get('open')
  const notes = notesQuery.data?.notes ?? []
  const editing = open && open !== 'new' ? (notes.find(n => n.id === open && !n.editRefusal) ?? null) : null
  const panelOpen = open === 'new' || !!editing

  const setOpen = (value: string | null) =>
    setParams(
      prev => {
        const next = new URLSearchParams(prev)
        if (value) next.set('open', value)
        else next.delete('open')
        return next
      },
      { replace: true },
    )

  const handleDelete = async () => {
    if (!deleting) return
    try {
      const { deleted } = await deleteNote.mutateAsync(deleting.id)
      toast('success', deleted ? 'Note deleted' : 'Its waiting places were removed; the issues or episodes that took it keep it')
    } catch (err) {
      toast('error', err instanceof ApiError && err.message ? err.message : 'Failed to delete the note')
    }
    setDeleting(null)
  }

  const deletingKeeps = deleting?.placements.some(p => p.state !== 'waiting') ?? false

  return (
    <>
      <Helmet>
        <title>{adminTitle('Notes')}</title>
      </Helmet>

      <PageHeader
        title="One-off notes"
        description="A short note in your own words for the next newsletter issue or podcast episode, shown apart from the AI-written parts."
        actions={<Button onClick={() => setOpen('new')}>New note</Button>}
      />

      <p className="mb-4 text-sm text-neutral-600">
        The next issue of an edition takes its oldest waiting note when its content is generated; the next weekly episode of a show takes it when its script is
        written (show notes only, never spoken). It is used up once that issue or episode is sent or published. Remove it on a draft&apos;s page and it waits
        again. See the{' '}
        <Link to="/admin/newsletters" className="text-brand-700 hover:text-brand-800 underline">
          newsletters
        </Link>{' '}
        and{' '}
        <Link to="/admin/podcasts" className="text-brand-700 hover:text-brand-800 underline">
          podcasts
        </Link>
        .
      </p>

      {notesQuery.isLoading && (
        <div className="flex justify-center py-12">
          <LoadingSpinner />
        </div>
      )}
      {notesQuery.error && <ErrorState message="Failed to load notes" onRetry={() => notesQuery.refetch()} />}
      {notesQuery.data && notes.length === 0 && <EmptyState title="No notes yet" description="Write a note for the next issue or episode." />}
      {notes.length > 0 && (
        <div className="max-w-3xl space-y-4">
          {notes.map(note => (
            <NoteCard key={note.id} note={note} onEdit={() => setOpen(note.id)} onDelete={() => setDeleting(note)} />
          ))}
        </div>
      )}

      <NoteEditPanel open={panelOpen} note={editing} list={notesQuery.data} onClose={() => setOpen(null)} />

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={handleDelete}
        title="Delete note?"
        description={
          deletingKeeps
            ? 'Its waiting places are removed. The issues or episodes that took it keep it.'
            : 'The note is removed before any issue or episode takes it.'
        }
        variant="danger"
        confirmLabel="Delete"
        loading={deleteNote.isPending}
      />
    </>
  )
}
