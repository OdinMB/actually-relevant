import { useState, type FormEvent } from 'react'
import type { OneOffNote, OneOffNoteList, OneOffNoteTarget } from '@shared/types'
import { Input } from '../ui/Input'
import { Textarea } from '../ui/Textarea'
import { useToast } from '../ui/Toast'
import { ApiError } from '../../lib/admin-api'
import { useSaveNote } from '../../hooks/useOneOffNotes'
import { EditPanel, PANEL_BODY } from './EditPanel'
import { PanelFooter } from './PanelFooter'
import { NOTE_TARGETS, noteFormProblem, noteLength } from './oneOffNotes'

interface NoteFormProps {
  /** The note to change, or null for a new one */
  note: OneOffNote | null
  limits: OneOffNoteList['limits']
  defaultSignedBy: string
  onClose: () => void
}

function NoteForm({ note, limits, defaultSignedBy, onClose }: NoteFormProps) {
  const initial = {
    body: note?.body ?? '',
    signedBy: note?.signedBy ?? defaultSignedBy,
    targets: note ? note.placements.map(p => p.target) : ([] as OneOffNoteTarget[]),
  }
  const [form, setForm] = useState(initial)
  const save = useSaveNote()
  const { toast } = useToast()

  const length = noteLength(form.body)
  const over = length > limits.maxBodyChars
  const problem = noteFormProblem(form, limits)
  const isDirty = JSON.stringify(form) !== JSON.stringify(initial)

  const toggleTarget = (target: OneOffNoteTarget, checked: boolean) =>
    setForm(f => ({
      ...f,
      targets: checked ? NOTE_TARGETS.map(t => t.value).filter(t => t === target || f.targets.includes(t)) : f.targets.filter(t => t !== target),
    }))

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (problem) return
    try {
      await save.mutateAsync({ id: note?.id ?? null, data: form })
      toast('success', note ? 'Note updated' : 'Note saved; it waits for the next issue or episode')
      onClose()
    } catch (err) {
      toast('error', err instanceof ApiError && err.message ? err.message : 'Failed to save the note')
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col flex-1 overflow-hidden">
      <div className={PANEL_BODY}>
        <p className="text-sm text-neutral-600">
          Your own words, shown as written: never sent to a model, never rewritten, and never spoken in the podcast. Each place takes it once, in its next issue
          or episode.
        </p>
        <div>
          <Textarea
            id="note-body"
            label="Note"
            rows={9}
            value={form.body}
            onChange={e => setForm(f => ({ ...f, body: e.target.value }))}
            aria-describedby="note-body-help note-body-count"
            aria-invalid={over ? 'true' : undefined}
          />
          <div className="mt-1 flex items-start justify-between gap-3 text-xs">
            <p id="note-body-help" className="text-neutral-500">
              Plain text. A blank line starts a new paragraph; https links become clickable where the medium allows.
            </p>
            <p id="note-body-count" className={`shrink-0 tabular-nums ${over ? 'font-semibold text-red-700' : 'text-neutral-500'}`}>
              {length.toLocaleString('en-US')} / {limits.maxBodyChars.toLocaleString('en-US')} characters
            </p>
          </div>
        </div>
        <Input
          id="note-signed"
          label="Signed"
          value={form.signedBy}
          onChange={e => setForm(f => ({ ...f, signedBy: e.target.value }))}
          maxLength={limits.maxSignedByChars}
          autoComplete="off"
        />
        <fieldset>
          <legend className="block text-sm font-medium text-neutral-700 mb-1">Where it goes</legend>
          <p id="note-targets-help" className="text-xs text-neutral-500 mb-2">
            A closed edition or show keeps the note waiting until it runs.
          </p>
          <div className="space-y-2">
            {NOTE_TARGETS.map(target => (
              <label key={target.value} className="flex items-center gap-2 text-sm text-neutral-800">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-neutral-300 text-brand-600 focus-visible:ring-2 focus-visible:ring-brand-500"
                  checked={form.targets.includes(target.value)}
                  onChange={e => toggleTarget(target.value, e.target.checked)}
                  aria-describedby="note-targets-help"
                />
                {target.label}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <PanelFooter isPending={save.isPending} isDirty={isDirty && !problem} onCancel={onClose} hint={isDirty ? problem : null} />
    </form>
  )
}

interface NoteEditPanelProps {
  open: boolean
  /** The note to change, or null for a new one */
  note: OneOffNote | null
  list: OneOffNoteList | undefined
  onClose: () => void
}

/** The note form in a side panel: write a new note, or change one that still waits everywhere. */
export function NoteEditPanel({ open, note, list, onClose }: NoteEditPanelProps) {
  return (
    <EditPanel open={open} onClose={onClose} title={note ? 'Edit note' : 'New note'} loading={!list}>
      {list && <NoteForm key={note?.id ?? 'new'} note={note} limits={list.limits} defaultSignedBy={list.defaultSignedBy} onClose={onClose} />}
    </EditPanel>
  )
}
