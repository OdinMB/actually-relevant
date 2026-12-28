/**
 * Seed a starter kit's issues, feeds and job rows into the database DATABASE_URL names
 * (`kits/README.md`, "Seeding"):
 *
 *   npm run db:seed:kit --prefix server -- <kit-name> [--dry-run] [--force]
 *   npm run db:seed:kit --prefix server -- --dir <path to a kit folder> [--dry-run] [--force]
 *   npm run db:seed:kit --prefix server -- --list
 *
 * It prints what it will write before writing, writes it in one transaction, and never deletes.
 * A database that already has stories is refused without --force (`seedRefusal()`). Like `db:seed`,
 * it has no local-only guard: it writes to whatever DATABASE_URL names, a Render database included.
 */
import 'dotenv/config'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { PrismaClient } from '@prisma/client'
import { parseSeedKitArgs } from './args.js'
import { kitDir, KitError, listKitNames, loadKit } from './kit.js'
import { describePlan, seedRefusal } from './seedPlan.js'
import { planFor, readSeedSnapshot, seedKit } from './seedKit.js'

const say = (message: string) => console.log(`[kit] ${message}`)
const fail = (message: string) => console.error(`[kit] ${message}`)

/** The database's host and name, never its credentials. */
function describeDatabase(url: string | undefined): string {
  if (!url) return '(DATABASE_URL is not set)'
  try {
    const parsed = new URL(url)
    return `${parsed.host}${parsed.pathname}`
  } catch {
    return '(DATABASE_URL is not a URL)'
  }
}

async function main(): Promise<void> {
  const args = parseSeedKitArgs(process.argv.slice(2))
  if (args.command === 'error') {
    fail(args.message)
    process.exitCode = 1
    return
  }
  if (args.command === 'list') {
    say(`kits: ${listKitNames().join(', ')}`)
    say('seed one with: npm run db:seed:kit --prefix server -- <kit-name> [--dry-run]')
    return
  }

  if ('name' in args.kit && !listKitNames().includes(args.kit.name)) {
    fail(`no kit named "${args.kit.name}"; the kits are: ${listKitNames().join(', ')} (or pass --dir <folder>)`)
    process.exitCode = 1
    return
  }
  const dir = 'name' in args.kit ? kitDir(args.kit.name) : path.resolve(args.kit.dir)
  const kit = loadKit(dir)
  say(`kit "${kit.name}" (${dir}) into ${describeDatabase(process.env.DATABASE_URL)}`)

  const db = new PrismaClient()
  try {
    const snapshot = await readSeedSnapshot(db)
    for (const line of describePlan(planFor(kit, snapshot))) say(line)
    const refusal = seedRefusal(snapshot, { force: args.force })
    if (refusal) {
      fail(`refused: ${refusal}`)
      process.exitCode = 1
      return
    }
    if (args.dryRun) {
      say('dry run: nothing written')
      return
    }
    const result = await seedKit(db, kit)
    say(`done: ${result.issues} issues written, ${result.feedsCreated} feeds created, ${result.jobRows} job rows present`)
    say('next: on the admin\'s Feeds page, "Fetch All Favicons"; then switch the jobs on in pipeline order (README, "Fresh Install")')
  } finally {
    await db.$disconnect()
  }
}

// Only run when executed directly (so importing the file has no side effects).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err: unknown) => {
    if (err instanceof KitError) fail(err.message)
    else {
      fail(err instanceof Error ? err.message : String(err))
      // P2021: a table is missing, so the migrations were never applied to this database
      if ((err as { code?: string }).code === 'P2021')
        fail('apply the migrations first (npm run db:prepare --prefix server, or db:migrate:deploy on a remote database)')
    }
    process.exitCode = 1
  })
}
