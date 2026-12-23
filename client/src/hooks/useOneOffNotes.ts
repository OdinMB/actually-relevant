import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { OneOffNoteInput } from '@shared/types'
import { adminApi } from '../lib/admin-api'

/** Every query that shows notes starts with this key, so one invalidation refreshes them all. */
const NOTES_KEY = ['one-off-notes'] as const

/** What carries a note: a newsletter issue or a podcast episode. */
export type NoteHolder = 'newsletter' | 'podcast'

/** The notes page: the newest notes with where each place stands, and the form's limits. */
export function useOneOffNotes() {
  return useQuery({ queryKey: [...NOTES_KEY, 'list'], queryFn: () => adminApi.notes.list() })
}

/**
 * The note an issue or episode carries and the waiting ones it could take. `version` changes with
 * the issue or episode (its `updatedAt`), so a Generate or a script run that took a note re-reads it.
 */
export function useHeldNote(kind: NoteHolder, id: string, version: string) {
  return useQuery({
    queryKey: [...NOTES_KEY, kind, id, version],
    queryFn: () => (kind === 'newsletter' ? adminApi.newsletters.note(id) : adminApi.podcasts.note(id)),
  })
}

/** Write a new note (`id` null) or change a waiting one. */
export function useSaveNote() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string | null; data: OneOffNoteInput }) => (id ? adminApi.notes.update(id, data) : adminApi.notes.create(data)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: NOTES_KEY }),
  })
}

/** Remove a note's waiting places (the note too, unless an issue or episode took one). */
export function useDeleteNote() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.notes.delete(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: NOTES_KEY }),
  })
}

/** Put the changed issue or episode into its cache, refresh its list and every note query. */
function useStoreHolder(kind: NoteHolder) {
  const queryClient = useQueryClient()
  return (holder: { id: string }) => {
    queryClient.setQueryData([kind, holder.id], holder)
    queryClient.invalidateQueries({ queryKey: [`${kind}s`] })
    queryClient.invalidateQueries({ queryKey: NOTES_KEY })
  }
}

/** Give a draft issue or episode a waiting note by hand. */
export function useAttachNote(kind: NoteHolder) {
  const store = useStoreHolder(kind)
  return useMutation({
    mutationFn: ({ id, noteId }: { id: string; noteId: string }) =>
      kind === 'newsletter' ? adminApi.newsletters.attachNote(id, noteId) : adminApi.podcasts.attachNote(id, noteId),
    onSuccess: store,
  })
}

/** Take the note off a draft issue or episode; it goes back to waiting. */
export function useDetachNote(kind: NoteHolder) {
  const store = useStoreHolder(kind)
  return useMutation({
    mutationFn: (id: string) => (kind === 'newsletter' ? adminApi.newsletters.detachNote(id) : adminApi.podcasts.detachNote(id)),
    onSuccess: store,
  })
}
