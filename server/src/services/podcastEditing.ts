/**
 * A person's changes to an episode at rest: its stories (at `selected`), its script text and
 * summary (at `scripted`), its title and the "edited by a person" flag (the one change a
 * published episode still allows), and the one-off note its show notes carry. Each change is written
 * under the episode's lease, so it cannot race a run; it ticks `humanEdited` when the stories or
 * the words changed, and rebuilds the show notes whenever their inputs change. A change to the
 * spoken words discards any audio chunks a failed voicing stored, so a resume voices the new text.
 * A saved story or script change also clears the failure a run left (`lastError`, `failedAt`).
 */
import type { Podcast, PodcastStage } from '@prisma/client'
import prisma from '../lib/prisma.js'
import { config } from '../config.js'
import type { PodcastDialogue } from '../schemas/llm.js'
import { applyTurnEdits, assembleSpokenSegments, renderScript, textChanged, validateDialogue, type DialogueTextEdit } from './podcastDialogue.js'
import { buildShowNotes, episodeSnapshots, loadEpisodePool, type EpisodeStory, type PoolEntry } from './podcastScript.js'
import { withEpisodeLease } from './podcastPipeline.js'
import { PodcastRefusedError, editedAiLineRefusal, wasPublished } from './podcastGuards.js'
import { invalidateFeedCache } from './podcastFeed.js'
import { noteOnPage, PODCAST_NOTE_TARGET, podcastNote, WAITING_PLACEMENT, waitingPlacementOf, type NoteOnPage } from './oneOffNotes.js'
import { renderNote, type RenderedNote } from '../lib/noteText.js'
import { NotFoundError, UnprocessableError } from '../utils/errors.js'

/** A person's change whose content breaks a rule (422, with the errors and warnings): nothing was saved. */
export class PodcastEditRejectedError extends UnprocessableError {
  constructor(
    readonly errors: string[],
    readonly warnings: string[] = [],
  ) {
    super(errors.join('; '))
    this.name = 'PodcastEditRejectedError'
  }

  override toBody() {
    return { error: this.message, errors: this.errors, warnings: this.warnings }
  }
}

/** Refuses a legacy or published episode, and (when given) any stage but the one the change belongs to. */
function assertEditable(episode: Podcast, stage?: PodcastStage): void {
  if (episode.stage === 'legacy') throw new PodcastRefusedError('a legacy episode cannot be edited')
  if (wasPublished(episode)) throw new PodcastRefusedError('a published episode cannot be edited')
  if (stage && episode.stage !== stage) throw new PodcastRefusedError(`only an episode at ${stage} can have this changed; this one is at ${episode.stage}`)
}

export interface PoolStoryView extends PoolEntry {
  selected: boolean
}

export interface StoryPool {
  stories: PoolStoryView[]
  minStories: number
  maxStories: number
}

/** The anchor of the pool the model chose from (now, for an episode whose stories are not selected yet). */
const poolAnchor = (episode: Pick<Podcast, 'storiesSelectedAt'>): Date => episode.storiesSelectedAt ?? new Date()

/** The week's pool of the episode's show that the model chose from, marking the episode's current stories. */
export async function getEpisodeStoryPool(episode: Pick<Podcast, 'storiesSelectedAt' | 'storyIds' | 'edition'>): Promise<StoryPool> {
  const chosen = new Set(episode.storyIds)
  const pool = await loadEpisodePool(poolAnchor(episode), episode.edition)
  return {
    stories: pool.map(s => ({ ...s, selected: chosen.has(s.id) })),
    minStories: config.podcast.minStories,
    maxStories: config.podcast.maxStories,
  }
}

/** A chosen story list's count and duplicate errors (the same rule for weekly and standalone). */
export function storyCountErrors(storyIds: string[]): string[] {
  const { minStories, maxStories } = config.podcast
  const errors: string[] = []
  if (new Set(storyIds).size !== storyIds.length) errors.push('a story is chosen twice')
  if (storyIds.length < minStories || storyIds.length > maxStories) {
    errors.push(`an episode has ${minStories} to ${maxStories} stories; ${storyIds.length} chosen`)
  }
  return errors
}

/**
 * A person's saved change answers the failure a run left at this stage (the stories or the text it
 * failed on are now theirs), so the page offers the review action again instead of "Resume".
 */
const FAILURE_CLEARED = { lastError: null, failedAt: null } as const

const sameOrder = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i])

/**
 * Replace the episode's stories (at `selected`) with pool stories, in the given order, refs 1..n.
 * Ticks "edited by a person" when the set or the order changed.
 */
export async function replaceEpisodeStories(id: string, storyIds: string[]): Promise<void> {
  const countErrors = storyCountErrors(storyIds)
  if (countErrors.length > 0) throw new PodcastEditRejectedError(countErrors)
  await withEpisodeLease(
    id,
    async ({ episode, update }) => {
      assertEditable(episode, 'selected')
      const pool = new Map((await loadEpisodePool(poolAnchor(episode), episode.edition)).map(s => [s.id, s]))
      const outside = storyIds.filter(storyId => !pool.has(storyId))
      if (outside.length > 0) throw new PodcastEditRejectedError([`not in this week's pool: ${outside.join(', ')}`])
      const snapshots: EpisodeStory[] = storyIds.map((storyId, i) => {
        const s = pool.get(storyId)!
        return { ref: i + 1, id: s.id, title: s.title, publisher: s.publisher, sourceUrl: s.sourceUrl, slug: s.slug, issue: s.issue }
      })
      const changed = !sameOrder(storyIds, episode.storyIds)
      await update({ episodeStories: snapshots, storyIds, humanEdited: episode.humanEdited || changed, ...FAILURE_CLEARED })
    },
    'edited',
  )
}

export interface ScriptSaveResult {
  /** The style rules (segues, the outro's no-sign-off rule) a person's text breaks: shown, not blocking. */
  warnings: string[]
}

/**
 * Save a person's edit of the script's turn text and summary (at `scripted`). The structure must
 * match the stored dialogue; the merged dialogue is validated as a person's text (style rules are
 * warnings, every other rule an error, `PodcastEditRejectedError` with nothing saved). Ticks
 * "edited by a person" when any text changed; rewrites the rendered script and the show notes.
 */
export async function saveEpisodeScript(id: string, edit: DialogueTextEdit): Promise<ScriptSaveResult> {
  return withEpisodeLease(
    id,
    async ({ episode, update }) => {
      assertEditable(episode, 'scripted')
      const stored = episode.dialogue as unknown as PodcastDialogue | null
      if (!stored) throw new PodcastRefusedError('the episode has no script to edit')
      const applied = applyTurnEdits(stored, edit)
      if (!applied.dialogue) throw new PodcastEditRejectedError(['the script changed since it was opened; reload it', ...applied.mismatches])

      const snapshots = episodeSnapshots(episode)
      const refs = snapshots.map(s => ({ ref: s.ref, title: s.title, publisher: s.publisher }))
      const validation = validateDialogue(applied.dialogue, refs, { kind: episode.kind, authoredBy: 'person' })
      if (!validation.valid) throw new PodcastEditRejectedError(validation.errors, validation.warnings)

      const humanEdited = episode.humanEdited || textChanged(stored, applied.dialogue)
      const script = renderScript(assembleSpokenSegments(applied.dialogue, episode.kind))
      await update({
        dialogue: applied.dialogue,
        episodeSummary: applied.dialogue.episodeSummary,
        script,
        showNotes: buildShowNotes(applied.dialogue.episodeSummary, snapshots, humanEdited, episode.kind, episode.edition, await carriedNote(id)),
        humanEdited,
        ...FAILURE_CLEARED,
      })
      // A failed voicing leaves its chunks stored, and a resume skips every stored index: once the
      // spoken words change, those chunks voice the old text, so they go.
      if (script !== renderScript(assembleSpokenSegments(stored, episode.kind))) {
        await prisma.podcastAudioChunk.deleteMany({ where: { podcastId: id } })
      }
      return { warnings: validation.warnings }
    },
    'edited',
  )
}

export interface EpisodeMetaEdit {
  title?: string
  humanEdited?: boolean
}

/**
 * Change the title (once there is a script, before publication) or the "edited by a person" flag
 * (at any stage, also after publication: it only picks the AI line of the show notes and the feed
 * description, never the audio or the GUID; ticking it on a listed episode is refused only while the
 * edited AI line is unconfirmed, `editedAiLineRefusal`; it was confirmed on 2026-10-06). A title change never ticks the flag. The show notes
 * follow the flag, and an episode that was ever published has its feed rebuilt.
 */
export async function updateEpisodeMeta(id: string, edit: EpisodeMetaEdit): Promise<void> {
  let published = false
  await withEpisodeLease(
    id,
    async ({ episode, update }) => {
      if (episode.stage === 'legacy') throw new PodcastRefusedError('a legacy episode cannot be edited')
      published = wasPublished(episode)
      if (edit.title !== undefined) {
        if (published) throw new PodcastRefusedError('a published episode cannot have its title changed')
        if (episode.stage === 'created' || episode.stage === 'selected') {
          throw new PodcastRefusedError('the title can be changed once the script is written')
        }
      }
      const flagChanged = edit.humanEdited !== undefined && edit.humanEdited !== episode.humanEdited
      if (flagChanged && episode.status === 'published') {
        const refusal = editedAiLineRefusal(edit.humanEdited!)
        if (refusal) throw new PodcastRefusedError(refusal)
      }
      const notes =
        flagChanged && episode.showNotes !== ''
          ? {
              showNotes: buildShowNotes(
                episode.episodeSummary,
                episodeSnapshots(episode),
                edit.humanEdited!,
                episode.kind,
                episode.edition,
                await carriedNote(id),
              ),
            }
          : {}
      await update({
        ...(edit.title !== undefined ? { title: edit.title } : {}),
        ...(edit.humanEdited !== undefined ? { humanEdited: edit.humanEdited } : {}),
        ...notes,
      })
    },
    'edited',
  )
  if (published) invalidateFeedCache()
}

// ---------------------------------------------------------------------------
// One-off notes (.context/podcast.md, "One-off notes")
// ---------------------------------------------------------------------------

/** The one-off note the episode carries, as its show notes render it, or null. */
async function carriedNote(id: string): Promise<RenderedNote | null> {
  const note = await podcastNote(prisma, id)
  return note && renderNote(note)
}

/** Why the episode's note cannot change, or null: a legacy or an ever-published episode keeps it as it is. */
function noteChangeRefusal(episode: Pick<Podcast, 'stage' | 'status' | 'publishedAt'>): string | null {
  if (episode.stage === 'legacy') return 'a legacy episode cannot carry a note'
  if (wasPublished(episode)) return 'a published episode keeps its note as it is'
  return null
}

/** Rebuild written show notes so they show the note change; an episode without a script has none yet. */
async function rebuildShowNotes(episode: Podcast, update: (data: { showNotes: string }) => Promise<void>): Promise<void> {
  if (episode.showNotes === '') return
  await update({
    showNotes: buildShowNotes(
      episode.episodeSummary,
      episodeSnapshots(episode),
      episode.humanEdited,
      episode.kind,
      episode.edition,
      await carriedNote(episode.id),
    ),
  })
}

/** The episode's note for its admin page: the one it carries, the waiting ones of its show, and why it cannot change. */
export async function episodeNote(id: string): Promise<NoteOnPage> {
  const episode = await prisma.podcast.findUnique({ where: { id }, select: { stage: true, status: true, publishedAt: true, edition: true } })
  if (!episode) throw new NotFoundError('Podcast not found')
  return noteOnPage({ podcastId: id }, PODCAST_NOTE_TARGET[episode.edition], noteChangeRefusal(episode))
}

/**
 * A person gives the episode a waiting note of its show, under the episode's lease. A standalone
 * episode takes one only this way. Refused for a legacy or ever-published episode, while it carries a
 * note, or when the note does not wait for its show. Written show notes are rebuilt.
 */
export async function attachEpisodeNote(id: string, noteId: string): Promise<void> {
  await withEpisodeLease(
    id,
    async ({ episode, update }) => {
      const refusal = noteChangeRefusal(episode)
      if (refusal) throw new PodcastRefusedError(refusal)
      if (await podcastNote(prisma, id)) throw new PodcastRefusedError('the episode already carries a note; remove it first')
      const placement = await waitingPlacementOf(prisma, noteId, PODCAST_NOTE_TARGET[episode.edition])
      if (
        !placement ||
        (await prisma.oneOffNotePlacement.updateMany({ where: { id: placement.id, ...WAITING_PLACEMENT }, data: { podcastId: id } })).count !== 1
      ) {
        throw new PodcastRefusedError('that note is not waiting for this show')
      }
      await rebuildShowNotes(episode, update)
    },
    'edited',
  )
}

/**
 * The episode's note goes back to waiting, for a later episode, under the episode's lease. Refused
 * for a legacy or ever-published episode; nothing to remove changes nothing. Written show notes are
 * rebuilt. A weekly episode whose script is written again takes its show's oldest waiting note, which
 * may be this one.
 */
export async function detachEpisodeNote(id: string): Promise<void> {
  await withEpisodeLease(
    id,
    async ({ episode, update }) => {
      const refusal = noteChangeRefusal(episode)
      if (refusal) throw new PodcastRefusedError(refusal)
      const { count } = await prisma.oneOffNotePlacement.updateMany({ where: { podcastId: id }, data: { podcastId: null } })
      if (count > 0) await rebuildShowNotes(episode, update)
    },
    'edited',
  )
}
