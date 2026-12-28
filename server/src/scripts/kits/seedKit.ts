/**
 * Writes a starter kit into a database (`kits/README.md`, "Seeding"): its issues upserted by slug
 * (a second run writes the kit's fields over them again, as `db:seed` always has), its feeds created
 * by RSS URL (a feed already there is left as it is, crawl state and on/off switch included), and
 * every missing job row (`jobRows.ts`). Nothing is ever deleted. `seedKit()` does all of it in one
 * transaction; `writeKitIssues()` is also the development seed's (`prisma/seedDatabase.ts`).
 */
import type { Prisma, PrismaClient } from '@prisma/client'
import type { Kit, KitFeed, KitIssue } from './kit.js'
import { planKitSeed, type KitSeedPlan, type SeedSnapshot } from './seedPlan.js'
import { JOB_ROWS, seedJobRows } from '../jobRows.js'

type Db = Prisma.TransactionClient

/** A kit's tens of writes over a remote connection take seconds; Prisma's default allows five. */
const TRANSACTION_TIMEOUT_MS = 120_000

/** Upserts the issues in order (parents first) and returns each slug's id in the database. */
export async function writeKitIssues(db: Db, issues: KitIssue[], onWrite: (issue: KitIssue) => void = () => {}): Promise<Map<string, string>> {
  const ids = new Map<string, string>()
  for (const issue of issues) {
    const { id, slug, parentSlug, minPreRating, ...fields } = issue
    const parentId = parentSlug === null ? null : ids.get(parentSlug)
    if (parentId === undefined) throw new Error(`issue "${slug}" names parent "${parentSlug}", which was not written before it`)
    // minPreRating only when the kit sets one, so a threshold an editor chose survives a kit without one
    const data = { ...fields, parentId, ...(minPreRating !== undefined ? { minPreRating } : {}) }
    const row = await db.issue.upsert({ where: { slug }, update: data, create: { ...(id !== undefined ? { id } : {}), slug, ...data } })
    ids.set(slug, row.id)
    onWrite(issue)
  }
  return ids
}

/** Creates the feeds whose RSS URL no feed has yet; returns how many it created. */
export async function writeKitFeeds(db: Db, feeds: KitFeed[], issueIds: Map<string, string>): Promise<number> {
  const data = feeds.map(({ issue, reason: _reason, ...feed }) => {
    const issueId = issueIds.get(issue)
    if (issueId === undefined) throw new Error(`feed "${feed.title}" names issue "${issue}", which the kit did not write`)
    return { ...feed, issueId }
  })
  const { count } = await db.feed.createMany({ data, skipDuplicates: true })
  return count
}

export async function readSeedSnapshot(db: Db): Promise<SeedSnapshot> {
  const [issues, feeds, jobs, storyCount] = await Promise.all([
    db.issue.findMany({ select: { slug: true } }),
    db.feed.findMany({ select: { rssUrl: true } }),
    db.jobRun.findMany({ select: { jobName: true } }),
    db.story.count(),
  ])
  return { issueSlugs: issues.map(i => i.slug), feedUrls: feeds.map(f => f.rssUrl), jobNames: jobs.map(j => j.jobName), storyCount }
}

export const planFor = (kit: Kit, snapshot: SeedSnapshot): KitSeedPlan =>
  planKitSeed(
    kit,
    snapshot,
    JOB_ROWS.map(row => row.jobName),
  )

/** Seeds the kit in one transaction; a failure writes nothing. */
export async function seedKit(db: PrismaClient, kit: Kit): Promise<{ issues: number; feedsCreated: number; jobRows: number }> {
  return db.$transaction(
    async tx => {
      const issueIds = await writeKitIssues(tx, kit.issues)
      const feedsCreated = await writeKitFeeds(tx, kit.feeds, issueIds)
      const { jobs } = await seedJobRows(tx)
      return { issues: issueIds.size, feedsCreated, jobRows: jobs }
    },
    { timeout: TRANSACTION_TIMEOUT_MS },
  )
}
