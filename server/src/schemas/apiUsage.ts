import { z } from 'zod'

/** How many UTC days back, today included. */
export const apiUsageQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(366).default(30),
})
