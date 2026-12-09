/**
 * Admin HTTP API for the owner's push notifications (`.context/admin-notices.md`, "Push"): the
 * status and per-kind settings, one kind's override, and a test push. Admins only: editors see the
 * Notices page but not these settings. The topic and token are never returned.
 */
import { Router } from 'express'
import { z } from 'zod'
import { requireRole } from '../../middleware/auth.js'
import { failsWith } from '../../middleware/routeErrors.js'
import { validateBody } from '../../middleware/validate.js'
import { PUSH_DELIVERIES } from '../../lib/noticeKinds.js'
import { pushStatus, sendTestPush } from '../../services/noticePush.js'
import { listPushSettings, updatePushSetting } from '../../services/noticePushSettings.js'

const router = Router()

router.use(requireRole('admin'))

router.get('/', failsWith('Failed to load push settings'), async (_req, res) => {
  const [status, kinds] = await Promise.all([pushStatus(), listPushSettings()])
  res.json({ ...status, kinds })
})

const kindSettingSchema = z.object({
  enabled: z.boolean(),
  priority: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  // Optional, so a page from before the delivery switch still saves; the service refuses what breaks the rules
  delivery: z.enum(PUSH_DELIVERIES).optional(),
})

router.put('/kinds/:kind', failsWith('Failed to save the push setting'), validateBody(kindSettingSchema), async (req, res) => {
  const { enabled, priority, delivery } = req.body as z.infer<typeof kindSettingSchema>
  res.json(await updatePushSetting(req.params.kind!, { enabled, priority, delivery }, req.user!.userId))
})

router.post('/test', failsWith('Failed to send the test notification'), async (_req, res) => {
  res.json(await sendTestPush())
})

export default router
