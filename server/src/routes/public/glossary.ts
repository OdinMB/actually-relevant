import { Router } from 'express'
import { config } from '../../config.js'
import { failsWith } from '../../middleware/routeErrors.js'
import { servedGlossaryList, servedGlossaryPage } from '../../services/glossaryPublic.js'

/*
 * The glossary for readers (.context/glossary.md, "Public"); site routes, not in the OpenAPI contract,
 * as the story's `/context` and `/timeline` are not. The index says whether the glossary is switched
 * on and lists its entries; an entry's page is kept in memory. An entry not shown, or any while the
 * glossary is off, is a 404. The entries beside a story are `GET /api/stories/:slug/glossary`.
 */
const router = Router()

router.get('/', failsWith('Failed to fetch the glossary'), async (_req, res) => {
  res.set('Cache-Control', `public, max-age=${config.glossary.listCacheSeconds}`)
  res.json(await servedGlossaryList())
})

// A 404 is not cached, so an entry shown for the first time is found at once
router.get('/:slug', failsWith('Failed to fetch the glossary entry'), async (req, res) => {
  const page = await servedGlossaryPage(req.params.slug!)
  if (!page) {
    res.set('Cache-Control', 'no-store')
    res.status(404).json({ error: 'Glossary entry not found' })
    return
  }
  res.set('Cache-Control', `public, max-age=${config.glossary.pageCacheSeconds}`)
  res.json(page)
})

export default router
