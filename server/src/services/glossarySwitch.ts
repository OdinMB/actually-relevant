/**
 * The glossary's one switch (`.context/glossary.md`, "The switch"): the `build_glossary` job's enabled
 * flag. While it is off the job writes nothing (a run by hand of the disabled job included) and no
 * reader sees an entry. The flag is kept `stepOnCacheSeconds`, so public reads add no query each, and
 * a change to it from the Jobs page forgets it at once (`updateJob`), emptying the caches that may
 * hold an entry when it goes off.
 */
import { config } from '../config.js'
import prisma from '../lib/prisma.js'
import { clearPublicCaches } from '../lib/publicCaches.js'

export const BUILD_GLOSSARY_JOB = 'build_glossary'

/** The public caches that may hold a glossary entry or its link. */
export const GLOSSARY_CACHES = ['sitemap', 'link-preview-pages', 'glossary-list', 'glossary-page', 'glossary-story'] as const

let on: { on: boolean; until: number } | null = null

export async function glossaryOn(now: number = Date.now()): Promise<boolean> {
  if (on && now < on.until) return on.on
  const job = await prisma.jobRun.findUnique({ where: { jobName: BUILD_GLOSSARY_JOB }, select: { enabled: true } })
  on = { on: job?.enabled === true, until: now + config.glossary.stepOnCacheSeconds * 1000 }
  return on.on
}

/** Forgets the flag (the next read asks the jobs table); switched off, empties the caches that may hold an entry. */
export function forgetGlossarySwitch(off: boolean): void {
  on = null
  if (off) clearPublicCaches(GLOSSARY_CACHES)
}

/** Empties the caches that may hold an entry, after an editor's removal. */
export function forgetGlossaryEntries(): void {
  clearPublicCaches(GLOSSARY_CACHES)
}
