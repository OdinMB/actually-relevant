import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Select } from '../ui/Select'
import { useToast } from '../ui/Toast'
import { ApiError } from '../../lib/admin-api'
import { useAttachNote, useDetachNote, useHeldNote, type NoteHolder } from '../../hooks/useOneOffNotes'
import { asSentence, notePreview } from './oneOffNotes'

interface HeldNoteCardProps {
  kind: NoteHolder
  id: string
  /** Changes whenever the issue or episode does, so a note it took by itself shows up here. */
  version: string
  /** The heading level that fits the page's other sections. */
  heading: 'h2' | 'h3'
  /** Why nothing can change right now on this page (a run in progress), or null. */
  busy?: string | null
  /** How the issue or episode takes a note by itself, said while it carries none. */
  takesHint: string
  /** What a change here redoes, said beside the buttons. */
  changeHint: string
}

const NOUN: Record<NoteHolder, string> = { newsletter: 'issue', podcast: 'episode' }

function errorText(err: unknown, fallback: string): string {
  return err instanceof ApiError && err.message ? err.message : fallback
}

/**
 * The one-off note an issue or episode carries: the note in its own words, Remove while it is a
 * draft's (the note waits again), or a menu of the waiting notes to attach one by hand. Once the
 * issue or episode was sent or published, the server's reason replaces the buttons.
 */
export function HeldNoteCard({ kind, id, version, heading: Heading, busy = null, takesHint, changeHint }: HeldNoteCardProps) {
  const headingId = useId()
  const selectId = useId()
  const { data, isLoading, error, refetch } = useHeldNote(kind, id, version)
  const attach = useAttachNote(kind)
  const detach = useDetachNote(kind)
  const [choice, setChoice] = useState('')
  const { toast } = useToast()
  const noun = NOUN[kind]
  const changeable = !!data && !data.refusal

  const handleAttach = () => {
    if (!choice) return
    attach.mutate(
      { id, noteId: choice },
      {
        onSuccess: () => {
          setChoice('')
          toast('success', `Note attached to this ${noun}`)
        },
        onError: err => toast('error', errorText(err, 'Failed to attach the note')),
      },
    )
  }

  const handleDetach = () => {
    detach.mutate(id, {
      onSuccess: () => toast('success', 'Note removed; it is waiting again'),
      onError: err => toast('error', errorText(err, 'Failed to remove the note')),
    })
  }

  return (
    <section aria-labelledby={headingId} className="bg-white rounded-lg border border-neutral-200 p-4">
      <div className="flex items-center justify-between gap-3 mb-3">
        <Heading id={headingId} className="text-sm font-semibold text-neutral-900">
          One-off note
        </Heading>
        <Link
          to="/admin/notes"
          className="text-xs font-medium text-brand-700 hover:text-brand-800 underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          All notes
        </Link>
      </div>

      {isLoading && <p className="text-sm text-neutral-500">Loading the note…</p>}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          Failed to load the note.{' '}
          <button
            type="button"
            onClick={() => refetch()}
            className="underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            Try again
          </button>
        </p>
      )}

      {data?.note && (
        <div className="space-y-2">
          <div className="rounded-md border border-pink-100 bg-pink-50 p-3">
            <p className="text-sm font-semibold text-neutral-900">A note from {data.note.signedBy}</p>
            <p className="mt-1 text-sm text-neutral-700 whitespace-pre-wrap">{data.note.body}</p>
          </div>
          <p className="flex flex-wrap items-center gap-2 text-xs text-neutral-600">
            <Badge variant={data.note.state === 'used' ? 'green' : 'blue'}>{data.note.state === 'used' ? 'Used' : 'Taken'}</Badge>
            {data.note.state === 'used'
              ? `Sent or published with this ${noun}; it stays with it.`
              : `This ${noun} carries it. Readers see it once it is sent or published.`}
          </p>
          {changeable && (
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" size="sm" onClick={handleDetach} loading={detach.isPending} disabled={!!busy}>
                Remove note
              </Button>
              <span className="text-xs text-neutral-500">{changeHint}</span>
            </div>
          )}
        </div>
      )}

      {data && !data.note && (
        <div className="space-y-3">
          <p className="text-sm text-neutral-600">No note.{changeable ? ` ${takesHint}` : ''}</p>
          {changeable && data.waiting.length > 0 && (
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1">
                <Select
                  id={selectId}
                  label="Attach a waiting note"
                  placeholder="Choose a note"
                  options={data.waiting.map(n => ({ value: n.id, label: `${notePreview(n.body, 70)} (${n.signedBy})` }))}
                  value={choice}
                  onChange={e => setChoice(e.target.value)}
                />
              </div>
              <Button variant="secondary" size="sm" onClick={handleAttach} loading={attach.isPending} disabled={!choice || !!busy}>
                Attach
              </Button>
            </div>
          )}
          {changeable && data.waiting.length > 0 && <p className="text-xs text-neutral-500">{changeHint}</p>}
          {changeable && data.waiting.length === 0 && (
            <p className="text-xs text-neutral-500">
              No note is waiting for this {kind === 'newsletter' ? 'edition' : 'show'}.{' '}
              <Link to="/admin/notes" className="text-brand-700 hover:text-brand-800 underline">
                Write one
              </Link>
              .
            </p>
          )}
        </div>
      )}

      {data?.refusal && <p className="mt-2 text-xs text-neutral-500">{asSentence(data.refusal)}</p>}
      {changeable && busy && <p className="mt-2 text-xs text-neutral-500">{busy}</p>}
    </section>
  )
}
