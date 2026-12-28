/**
 * What seeding a kit would write to a database, decided from a snapshot of it without writing
 * (`kits/README.md`, "Seeding"): issues are created or updated by slug, feeds created by RSS URL or
 * kept as they are, missing job rows created. Pure, so the dry run and the real run plan alike.
 */
import type { Kit } from './kit.js'

/** What the database holds that the plan depends on. */
export interface SeedSnapshot {
  issueSlugs: string[]
  feedUrls: string[]
  jobNames: string[]
  storyCount: number
}

export interface KitSeedPlan {
  issues: { slug: string; name: string; parentSlug: string | null; action: 'create' | 'update' }[]
  feeds: { title: string; rssUrl: string; issue: string; action: 'create' | 'keep' }[]
  jobsToCreate: string[]
}

export function planKitSeed(kit: Kit, snapshot: SeedSnapshot, jobNames: string[]): KitSeedPlan {
  const slugs = new Set(snapshot.issueSlugs)
  const urls = new Set(snapshot.feedUrls)
  const jobs = new Set(snapshot.jobNames)
  return {
    issues: kit.issues.map(({ slug, name, parentSlug }) => ({ slug, name, parentSlug, action: slugs.has(slug) ? 'update' : 'create' })),
    feeds: kit.feeds.map(({ title, rssUrl, issue }) => ({ title, rssUrl, issue, action: urls.has(rssUrl) ? 'keep' : 'create' })),
    jobsToCreate: jobNames.filter(name => !jobs.has(name)),
  }
}

/**
 * Why the kit may not be seeded without `--force`, or null. A database with stories is a site in
 * use, whose issues an editor may have tuned: seeding writes the kit's names, descriptions and
 * guidelines over every issue the kit names.
 */
export function seedRefusal(snapshot: SeedSnapshot, options: { force: boolean }): string | null {
  if (options.force || snapshot.storyCount === 0) return null
  return (
    `this database already has ${snapshot.storyCount} stories, so it is a site in use: seeding writes the kit's names, descriptions and ` +
    `guidelines over the issues it names. Rerun with --dry-run to see what it would write, or with --force to write it.`
  )
}

export type SeedAction = { kind: 'write' } | { kind: 'refuse'; reason: string } | { kind: 'dry-run'; wouldRefuse: string | null }

/**
 * What the command does once it has printed the plan. A dry run writes nothing, so it runs on a
 * database in use too (the refusal's own hint points there), saying whether the real run would be refused.
 */
export function seedAction(snapshot: SeedSnapshot, options: { dryRun: boolean; force: boolean }): SeedAction {
  const refusal = seedRefusal(snapshot, options)
  if (options.dryRun) return { kind: 'dry-run', wouldRefuse: refusal }
  return refusal === null ? { kind: 'write' } : { kind: 'refuse', reason: refusal }
}

/** The plan as lines for the terminal. */
export function describePlan(plan: KitSeedPlan): string[] {
  const created = plan.issues.filter(i => i.action === 'create').length
  const updated = plan.issues.length - created
  const newFeeds = plan.feeds.filter(f => f.action === 'create').length
  const kept = plan.feeds.length - newFeeds
  const jobs = plan.jobsToCreate
  return [
    `issues: ${created} to create, ${updated} to update (an updated issue's fields are overwritten with the kit's)`,
    ...plan.issues.map(i => `  ${i.action === 'create' ? '+' : '~'} ${i.slug}${i.parentSlug ? ` (under ${i.parentSlug})` : ''}: ${i.name}`),
    `feeds: ${newFeeds} to create, ${kept} already present (left as they are)`,
    ...plan.feeds.map(f => `  ${f.action === 'create' ? '+' : '='} ${f.title} -> ${f.issue}`),
    `job rows: ${jobs.length} to create${jobs.length ? ` (${jobs.join(', ')})` : ''}; existing ones are left as they are`,
  ]
}
