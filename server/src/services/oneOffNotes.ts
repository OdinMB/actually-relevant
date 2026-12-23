/**
 * One-off notes (.context/newsletter-podcast.md, "One-off notes"): a person's short note for the next
 * issue or episode of up to four places. A note is stored as written (line breaks normalized, ends
 * trimmed) and is never sent to a model or rewritten. Each place is a placement row: waiting while
 * it links nothing, taken by the issue or episode it links, used for good once that one is published
 * (`usedAt`).
 *
 * This module writes notes and their waiting placements only. Linking a placement to an issue is
 * `newsletterLifecycle.ts`'s (the issue's HTML depends on it), and to an episode the podcast
 * modules' (`podcastPipeline.ts`, `podcastEditing.ts`, `podcastPublish.ts`), each under its lock.
 */
import type { NewsletterEdition, OneOffNoteTarget, PodcastEdition, Prisma } from '@prisma/client'
import prisma from '../lib/prisma.js'
import { config } from '../config.js'
import { normalizeNoteBody, noteFieldProblem, type StoredNote } from '../lib/noteText.js'
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors.js'

type Tx = Prisma.TransactionClient

export const NOTE_TARGETS = ['newsletter_full', 'newsletter_uplifting', 'podcast_full', 'podcast_uplifting'] as const satisfies readonly OneOffNoteTarget[]

/** The place an edition's issues take notes from */
export const NEWSLETTER_NOTE_TARGET = { full: 'newsletter_full', uplifting: 'newsletter_uplifting' } as const satisfies Record<
  NewsletterEdition,
  OneOffNoteTarget
>

/** The place a show's episodes take notes from */
export const PODCAST_NOTE_TARGET = { full: 'podcast_full', uplifting: 'podcast_uplifting' } as const satisfies Record<PodcastEdition, OneOffNoteTarget>

/** A placement no issue or episode has taken yet */
export const WAITING_PLACEMENT = { newsletterId: null, podcastId: null, usedAt: null } as const satisfies Prisma.OneOffNotePlacementWhereInput

export type PlacementState = 'waiting' | 'taken' | 'used'

export interface NotePlacementView {
  target: OneOffNoteTarget
  state: PlacementState
  usedAt: Date | null
  /** The issue or episode that took it; null while waiting, or once a used one's issue is deleted */
  takenBy: { kind: 'newsletter' | 'podcast'; id: string; title: string } | null
}

export interface NoteView {
  id: string
  body: string
  signedBy: string
  createdAt: Date
  updatedAt: Date
  placements: NotePlacementView[]
  /** Why the note can no longer be edited, or null while every place still waits */
  editRefusal: string | null
}

/** A waiting note as offered for attaching by hand */
export interface WaitingNote {
  id: string
  body: string
  signedBy: string
  createdAt: Date
}

export interface NoteInput {
  body: string
  signedBy: string
  targets: OneOffNoteTarget[]
}

const PLACEMENT_INCLUDE = {
  newsletter: { select: { id: true, title: true } },
  podcast: { select: { id: true, title: true } },
} as const satisfies Prisma.OneOffNotePlacementInclude

type PlacementRow = Prisma.OneOffNotePlacementGetPayload<{ include: typeof PLACEMENT_INCLUDE }>
type NoteRow = Prisma.OneOffNoteGetPayload<{ include: { placements: { include: typeof PLACEMENT_INCLUDE } } }>

const TARGET_ORDER = new Map<OneOffNoteTarget, number>(NOTE_TARGETS.map((target, i) => [target, i]))

export function placementState(placement: { newsletterId: string | null; podcastId: string | null; usedAt: Date | null }): PlacementState {
  if (placement.usedAt) return 'used'
  return placement.newsletterId || placement.podcastId ? 'taken' : 'waiting'
}

function toPlacementView(placement: PlacementRow): NotePlacementView {
  const takenBy = placement.newsletter
    ? { kind: 'newsletter' as const, id: placement.newsletter.id, title: placement.newsletter.title }
    : placement.podcast
      ? { kind: 'podcast' as const, id: placement.podcast.id, title: placement.podcast.title }
      : null
  return { target: placement.target, state: placementState(placement), usedAt: placement.usedAt, takenBy }
}

const EDIT_REFUSAL = 'An issue or episode has taken this note: remove it there first, or write a new note if it has been sent or published'

function toNoteView(note: NoteRow): NoteView {
  const placements = note.placements.map(toPlacementView).sort((a, b) => (TARGET_ORDER.get(a.target) ?? 0) - (TARGET_ORDER.get(b.target) ?? 0))
  return {
    id: note.id,
    body: note.body,
    signedBy: note.signedBy,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
    placements,
    editRefusal: placements.every(p => p.state === 'waiting') ? null : EDIT_REFUSAL,
  }
}

/** The fields as stored, or a 400 naming what breaks the rules */
function storedFields(input: NoteInput): { body: string; signedBy: string; targets: OneOffNoteTarget[] } {
  const body = normalizeNoteBody(input.body)
  const signedBy = input.signedBy.trim()
  const problem = noteFieldProblem(body, signedBy, config.oneOffNotes)
  if (problem) throw new BadRequestError(problem)
  const targets = [...new Set(input.targets)]
  if (targets.length === 0) throw new BadRequestError('Choose at least one place for the note')
  return { body, signedBy, targets }
}

async function readNote(client: Tx, id: string): Promise<NoteView> {
  const note = await client.oneOffNote.findUnique({ where: { id }, include: { placements: { include: PLACEMENT_INCLUDE } } })
  if (!note) throw new NotFoundError('Note not found')
  return toNoteView(note)
}

/** Lock a note's placements against a concurrent take for the rest of the transaction */
async function lockPlacements(tx: Tx, noteId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM one_off_note_placements WHERE note_id = ${noteId} FOR UPDATE`
}

/** The admin list: the newest notes with where each place stands, and the form's limits */
export async function listNotes() {
  const notes = await prisma.oneOffNote.findMany({
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: config.oneOffNotes.listLimit,
    include: { placements: { include: PLACEMENT_INCLUDE } },
  })
  const { maxBodyChars, maxSignedByChars, defaultSignedBy } = config.oneOffNotes
  return { notes: notes.map(toNoteView), limits: { maxBodyChars, maxSignedByChars }, defaultSignedBy }
}

export async function createNote(input: NoteInput): Promise<NoteView> {
  const { body, signedBy, targets } = storedFields(input)
  const note = await prisma.oneOffNote.create({
    data: { body, signedBy, placements: { create: targets.map(target => ({ target })) } },
    include: { placements: { include: PLACEMENT_INCLUDE } },
  })
  return toNoteView(note)
}

/** Change a note's text, sign-off and places: only while no issue or episode has taken it */
export async function updateNote(id: string, input: NoteInput): Promise<NoteView> {
  const { body, signedBy, targets } = storedFields(input)
  return prisma.$transaction(async tx => {
    await lockPlacements(tx, id)
    const current = await readNote(tx, id)
    if (current.editRefusal) throw new ConflictError(current.editRefusal)
    const had = new Set(current.placements.map(p => p.target))
    const dropped = current.placements.map(p => p.target).filter(target => !targets.includes(target))
    if (dropped.length > 0) await tx.oneOffNotePlacement.deleteMany({ where: { noteId: id, target: { in: dropped }, ...WAITING_PLACEMENT } })
    const added = targets.filter(target => !had.has(target))
    if (added.length > 0) await tx.oneOffNotePlacement.createMany({ data: added.map(target => ({ noteId: id, target })) })
    await tx.oneOffNote.update({ where: { id }, data: { body, signedBy } })
    return readNote(tx, id)
  })
}

/**
 * Delete a note's waiting places. The note goes with them unless an issue or episode has taken or
 * used one of its places, which keep showing it. Refused when nothing of the note still waits.
 */
export async function deleteNote(id: string): Promise<{ deleted: boolean }> {
  return prisma.$transaction(async tx => {
    await lockPlacements(tx, id)
    const current = await readNote(tx, id)
    const waiting = current.placements.filter(p => p.state === 'waiting')
    if (waiting.length === 0)
      throw new ConflictError('Nothing of this note is waiting: remove it from the draft that took it first; a sent or published note stays')
    await tx.oneOffNotePlacement.deleteMany({ where: { noteId: id, ...WAITING_PLACEMENT } })
    if (waiting.length < current.placements.length) return { deleted: false }
    await tx.oneOffNote.delete({ where: { id } })
    return { deleted: true }
  })
}

/** The waiting notes of a place, oldest first: the ones an issue or episode could take */
export async function waitingNotes(target: OneOffNoteTarget, client: Tx = prisma): Promise<WaitingNote[]> {
  const placements = await client.oneOffNotePlacement.findMany({
    where: { target, ...WAITING_PLACEMENT },
    orderBy: [{ note: { createdAt: 'asc' } }, { id: 'asc' }],
    select: { note: { select: { id: true, body: true, signedBy: true, createdAt: true } } },
  })
  return placements.map(p => p.note)
}

/** The oldest waiting placement of a place: the one the next issue or episode takes */
export async function oldestWaitingPlacement(client: Tx, target: OneOffNoteTarget): Promise<{ id: string } | null> {
  return client.oneOffNotePlacement.findFirst({
    where: { target, ...WAITING_PLACEMENT },
    orderBy: [{ note: { createdAt: 'asc' } }, { id: 'asc' }],
    select: { id: true },
  })
}

/** The waiting placement of a note for a place, or null when the note does not wait there */
export async function waitingPlacementOf(client: Tx, noteId: string, target: OneOffNoteTarget): Promise<{ id: string } | null> {
  return client.oneOffNotePlacement.findFirst({ where: { noteId, target, ...WAITING_PLACEMENT }, select: { id: true } })
}

const STORED_NOTE = { select: { note: { select: { body: true, signedBy: true } } } } as const

/** The note an issue carries, or null */
export async function newsletterNote(client: Tx, newsletterId: string): Promise<StoredNote | null> {
  const placement = await client.oneOffNotePlacement.findUnique({ where: { newsletterId }, ...STORED_NOTE })
  return placement?.note ?? null
}

/** The note an episode carries, or null */
export async function podcastNote(client: Tx, podcastId: string): Promise<StoredNote | null> {
  const placement = await client.oneOffNotePlacement.findUnique({ where: { podcastId }, ...STORED_NOTE })
  return placement?.note ?? null
}

/** An issue's or episode's note for its admin page: the note it carries, and the ones it could take */
export interface NoteOnPage {
  note: (WaitingNote & { state: PlacementState }) | null
  waiting: WaitingNote[]
  /** Why the note cannot be changed here, or null */
  refusal: string | null
}

export async function noteOnPage(
  where: { newsletterId: string } | { podcastId: string },
  target: OneOffNoteTarget,
  refusal: string | null,
): Promise<NoteOnPage> {
  const [placement, waiting] = await Promise.all([
    prisma.oneOffNotePlacement.findUnique({
      where,
      select: { newsletterId: true, podcastId: true, usedAt: true, note: { select: { id: true, body: true, signedBy: true, createdAt: true } } },
    }),
    waitingNotes(target),
  ])
  return { note: placement ? { ...placement.note, state: placementState(placement) } : null, waiting, refusal }
}
