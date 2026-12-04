import type { HomepageOngoing, OverviewActivity, PublicOverviewListItem } from '@shared/types'
import type { ServedHomepageOngoing, ServedOverviewListItem } from '../lib/ongoing-served'

const DAY_MS = 24 * 60 * 60 * 1000

/** An ISO date `days` before `now`. */
export const daysBefore = (now: Date, days: number): string => new Date(now.getTime() - days * DAY_MS).toISOString()

/** An activity of stories published these many days before `now` (any order), the ones in `turning` turning points. */
export function activityAt(now: Date, days: number[], { earlier = 0, turning = [] as number[] } = {}): OverviewActivity {
  return {
    earlier,
    stories: [...days].sort((a, b) => b - a).map(d => ({ datePublished: daysBefore(now, d), turningPoint: turning.includes(d) })),
  }
}

/** An open ongoing story as `GET /api/overviews` lists it, in Planet & Climate; override what a test needs. */
export function listItem(slug: string, over: Partial<PublicOverviewListItem> = {}): PublicOverviewListItem {
  return {
    slug,
    title: `Development ${slug}`,
    area: { name: 'Planet & Climate', slug: 'planet-climate' },
    section: { name: 'Planet & Climate', slug: 'planet-climate' },
    status: 'open',
    closedReason: null,
    closedAt: null,
    since: '2026-06-01T08:00:00.000Z',
    lastEntryAt: '2026-11-29T08:00:00.000Z',
    lastChange: '2026-11-29T08:00:00.000Z',
    stories: 4,
    activity: { earlier: 0, stories: [] },
    latestTone: 'calm',
    recent: [{ slug: `${slug}-latest`, title: `Latest of ${slug}`, datePublished: '2026-11-29T08:00:00.000Z', roleKind: null }],
    latestSummary: `What the latest of ${slug} reports.`,
    ...over,
  }
}

/**
 * An open ongoing story as an API from before round 3 lists it (no `section`, `activity`, `latestTone`,
 * `recent` or `latestSummary`), as the browser's cache can still hand the new client during a deploy.
 */
export function oldListItem(slug: string, over: Partial<ServedOverviewListItem> = {}): ServedOverviewListItem {
  return {
    slug,
    title: `Development ${slug}`,
    area: { name: 'Planet & Climate', slug: 'planet-climate' },
    status: 'open',
    closedReason: null,
    closedAt: null,
    since: '2026-06-01T08:00:00.000Z',
    lastEntryAt: '2026-11-29T08:00:00.000Z',
    lastChange: '2026-11-29T08:00:00.000Z',
    stories: 4,
    ...over,
  }
}

/** An open ongoing story as the homepage's `ongoing` named it before round 3 (no `activity` or `latest`). */
export function oldHomepageDev(slug: string, over: Partial<ServedHomepageOngoing> = {}): ServedHomepageOngoing {
  return { slug, title: `Development ${slug}`, section: 'planet-climate', stories: 4, lastEntryAt: '2026-11-29T08:00:00.000Z', latestTone: 'calm', ...over }
}

/** An open ongoing story as the homepage's `ongoing` names it, in Planet & Climate; override what a test needs. */
export function homepageDev(slug: string, over: Partial<HomepageOngoing> = {}): HomepageOngoing {
  return {
    slug,
    title: `Development ${slug}`,
    section: 'planet-climate',
    stories: 4,
    lastEntryAt: '2026-11-29T08:00:00.000Z',
    latestTone: 'calm',
    activity: { earlier: 0, stories: [] },
    latest: { slug: `${slug}-latest`, title: `Latest of ${slug}`, datePublished: '2026-11-29T08:00:00.000Z' },
    ...over,
  }
}
