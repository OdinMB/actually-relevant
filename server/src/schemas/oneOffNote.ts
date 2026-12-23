import { z } from 'zod'

/** The four places a one-off note can go */
export const noteTargetSchema = z.enum(['newsletter_full', 'newsletter_uplifting', 'podcast_full', 'podcast_uplifting'])

/** A note as the admin form sends it; `services/oneOffNotes.ts` checks the lengths (config.oneOffNotes) */
export const noteSchema = z
  .object({
    body: z.string(),
    signedBy: z.string(),
    targets: z.array(noteTargetSchema).min(1, 'Choose at least one place for the note').max(4),
  })
  .strict()

/** Attach a waiting note to an issue or an episode by hand */
export const attachNoteSchema = z.object({ noteId: z.string().uuid() }).strict()
