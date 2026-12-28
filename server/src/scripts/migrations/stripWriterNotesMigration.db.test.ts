/**
 * The one-off migration that takes the writer's notes out of eleven published stories
 * (`prisma/migrations/20261228060000_strip_writer_notes`), run again over seeded rows: it changes
 * only the named stories, only the notes, and leaves every other field, story and bracket as it was.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { beforeEach, expect, it } from 'vitest'
import prisma from '../../lib/prisma.js'
import { createFeed, createIssue, createStory, describeDb, useTestDatabase } from '../../test/db/harness.js'

const MIGRATION = fileURLToPath(new URL('../../../prisma/migrations/20261228060000_strip_writer_notes/migration.sql', import.meta.url))

/** Its statements, one by one, on one connection: the helper function lives in that session alone. */
async function runMigration() {
  const statements = readFileSync(MIGRATION, 'utf8')
    .split(/;\s*\n/)
    .filter(s => s.split('\n').some(line => line.trim() !== '' && !line.trim().startsWith('--')))
  await prisma.$transaction(async tx => {
    for (const s of statements) await tx.$executeRawUnsafe(s)
  })
}

const BROWNFIELD = '11ef2de4-0876-49ca-9b50-c2aae1e50b33'
const KOREAN = '437e7b4d-4e75-4201-92b0-e18a65d8b27b'

const QUOTED = '“[The PFAS figures are] particularly concerning,” says Kees Baldé.'
const research = (paragraphs: string[]) => ({
  paragraphs: paragraphs.map(text => ({ sentences: [{ text, citations: [{ sourceId: 'S0', sentence: QUOTED }] }] })),
  whyThisMatters: [{ text: 'It matters [for now].', citations: [] }],
  caveats: [],
  quoteSourceId: 'S0',
  sources: [],
})

const NOTED = [
  'The decision could be unlawful. [Actually no IDs in prose—remove]',
  'Sites under 0.2 hectares were already exempt. [No inline ids]',
  'No impact statement yet. [No inline IDs]',
]
const CLEAN = ['The decision could be unlawful.', 'Sites under 0.2 hectares were already exempt.', 'No impact statement yet.']

let feedId: string

async function storyWith(id: string | null, doc: object) {
  const s = await createStory({ feedId, status: 'published', title: 'A title [kept]', summary: 'A summary [kept]' })
  const row = id ? await prisma.story.update({ where: { id: s.id }, data: { id } }) : s
  return prisma.story.update({ where: { id: row.id }, data: { research: doc, quote: '[The] administration was absent' } })
}

const storyRow = (id: string) => prisma.story.findUniqueOrThrow({ where: { id } })
const versionRows = (storyId: string) => prisma.articleVersion.findMany({ where: { storyId }, orderBy: { number: 'asc' } })

describeDb('the migration taking the writer’s notes out of eleven stories (PostgreSQL)', () => {
  useTestDatabase()
  beforeEach(async () => {
    feedId = (await createFeed((await createIssue()).id)).id
  })

  it('takes the notes out of a named story’s research and its versions, and changes nothing else of it', async () => {
    await storyWith(BROWNFIELD, research(NOTED))
    await prisma.articleVersion.createMany({
      data: [
        {
          storyId: BROWNFIELD,
          number: 1,
          kind: 'first',
          status: 'superseded',
          research: research(NOTED),
          draft: { story: NOTED.map(text => ({ text, factIds: ['S0F1'] })) },
        },
        { storyId: BROWNFIELD, number: 2, kind: 'update', research: research(NOTED) },
      ],
    })
    const before = await storyRow(BROWNFIELD)

    await runMigration()

    const after = await storyRow(BROWNFIELD)
    expect(after.research).toEqual(research(CLEAN))
    expect({ ...after, research: null }).toEqual({ ...before, research: null })
    const versions = await versionRows(BROWNFIELD)
    expect(versions.map(v => v.research)).toEqual([research(CLEAN), research(CLEAN)])
    expect(versions[0]!.draft).toEqual({ story: CLEAN.map(text => ({ text, factIds: ['S0F1'] })) })
    expect(versions[1]!.draft).toBeNull()
  })

  it('takes the words a note ran on with out at the end of a paragraph', async () => {
    await storyWith(KOREAN, research(['Samsung Bioepis is pursuing partnerships. [No bracket text] Actually plain. ']))
    await runMigration()
    expect((await storyRow(KOREAN)).research).toEqual(research(['Samsung Bioepis is pursuing partnerships.']))
  })

  it('leaves a story it does not name alone, notes and all, with its versions', async () => {
    const other = await storyWith(null, research(NOTED))
    await prisma.articleVersion.create({ data: { storyId: other.id, number: 1, kind: 'first', research: research(NOTED) } })
    const before = await storyRow(other.id)
    const versionsBefore = await versionRows(other.id)

    await runMigration()

    expect(await storyRow(other.id)).toEqual(before)
    expect(await versionRows(other.id)).toEqual(versionsBefore)
  })

  it('leaves a named story without notes exactly as it was, and runs twice to the same result', async () => {
    await storyWith(BROWNFIELD, research(CLEAN))
    const before = await storyRow(BROWNFIELD)
    await runMigration()
    await runMigration()
    expect(await storyRow(BROWNFIELD)).toEqual(before)
  })
})
