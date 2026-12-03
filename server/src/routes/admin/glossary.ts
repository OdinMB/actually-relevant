import { Router, type Request } from 'express'
import { failsWith } from '../../middleware/routeErrors.js'
import { adminGlossary, adminGlossaryMatches, removeGlossaryEntry, removeGlossaryMatch } from '../../services/glossaryAdmin.js'

/** The glossary for editors (.context/glossary.md, "Admin"): the entries, one entry's stories, and the two removals. */
const router = Router()
const editor = (req: Request) => req.user!.userId

router.get('/', failsWith('Failed to load the glossary'), async (_req, res) => {
  res.json(await adminGlossary())
})

router.get('/:id/matches', failsWith('Failed to load the entry'), async (req, res) => {
  res.json(await adminGlossaryMatches(req.params.id!))
})

router.post('/matches/:id/remove', failsWith('Failed to remove the match'), async (req, res) => {
  await removeGlossaryMatch(req.params.id!, editor(req))
  res.status(204).end()
})

router.post('/:id/remove', failsWith('Failed to remove the entry'), async (req, res) => {
  await removeGlossaryEntry(req.params.id!, editor(req))
  res.status(204).end()
})

export default router
