/**
 * An ongoing story's activity (`.context/overviews.md`, "Public"): the dates of its shown stories over
 * the last `config.overviews.activityDays`, oldest first, each with whether it is a turning point, and
 * how many came before that window. Every public read that names an overview serves it, so the site's
 * one activity strip has its dots wherever a development is shown; the client cuts its own, shorter
 * windows from it by its own clock. Pure.
 */
import { config } from '../config.js'

const DAY_MS = 86_400_000

/** One shown story of an overview: when it was published, and whether it is a turning point. */
export interface ActivityStory {
  datePublished: Date
  turningPoint: boolean
}

export interface OverviewActivity {
  /** Its shown stories published before the window. */
  earlier: number
  /** Its shown stories of the window, oldest first. */
  stories: ActivityStory[]
}

/** The activity of an overview from its shown stories (in any order), as of `now`. */
export function overviewActivity(entries: readonly ActivityStory[], now: Date, days: number = config.overviews.activityDays): OverviewActivity {
  const from = now.getTime() - days * DAY_MS
  const stories = entries
    .filter(e => e.datePublished.getTime() >= from)
    .sort((a, b) => a.datePublished.getTime() - b.datePublished.getTime())
    .map(e => ({ datePublished: e.datePublished, turningPoint: e.turningPoint }))
  return { earlier: entries.length - stories.length, stories }
}
