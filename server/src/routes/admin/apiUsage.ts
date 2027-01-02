/** The admin's "API usage" page (`.context/public-website.md`, "Usage counting"): who calls the public API, and how much. */
import { Router } from 'express'
import { validateQuery } from '../../middleware/validate.js'
import { failsWith } from '../../middleware/routeErrors.js'
import { apiUsageQuerySchema } from '../../schemas/apiUsage.js'
import { getApiUsage } from '../../services/apiUsage.js'

const router = Router()

router.get('/', failsWith('Failed to fetch API usage'), validateQuery(apiUsageQuerySchema), async (req, res) => {
  const { days } = req.parsedQuery as { days: number }
  res.json(await getApiUsage(days))
})

export default router
