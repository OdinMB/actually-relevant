import { Router } from 'express'
import * as notes from '../../services/oneOffNotes.js'
import { validateBody } from '../../middleware/validate.js'
import { failsWith } from '../../middleware/routeErrors.js'
import { noteSchema } from '../../schemas/oneOffNote.js'

// One-off notes (.context/newsletter-podcast.md, "One-off notes"): a person's note for the next issue
// or episode of up to four places. Which issue or episode carries one is changed on its own routes
// (`/newsletters/:id/note`, `/podcasts/:id/note`). Refusals are ServiceErrors the global handler answers.
const router = Router()
const noteNotFound = { notFound: 'Note not found' }

router.get('/', failsWith('Failed to fetch notes'), async (_req, res) => {
  res.json(await notes.listNotes())
})

router.post('/', failsWith('Failed to create note'), validateBody(noteSchema), async (req, res) => {
  res.status(201).json(await notes.createNote(req.body))
})

router.put('/:id', failsWith('Failed to update note', noteNotFound), validateBody(noteSchema), async (req, res) => {
  res.json(await notes.updateNote(req.params.id!, req.body))
})

router.delete('/:id', failsWith('Failed to delete note', noteNotFound), async (req, res) => {
  res.json(await notes.deleteNote(req.params.id!))
})

export default router
