/**
 * One-off notes against PostgreSQL (.context/newsletter-podcast.md, "One-off notes"): the notes'
 * own writes, an issue taking, keeping, rendering and using up its edition's note, and an episode's
 * note attached, removed and used up. Plunk is the in-memory fake and the model is never called.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { JSDOM } from 'jsdom'
import prisma from '../lib/prisma.js'
import { config } from '../config.js'
import { createFeed, createIssue, createNewsletter, createSend, createStory, describeDb, useTestDatabase } from '../test/db/harness.js'
import { fakePlunk } from '../test/fakePlunk.js'

vi.mock('./llm.js', () => ({
  getLLMByTier: () => ({ withStructuredOutput: () => ({ invoke: vi.fn() }) }),
  rateLimitDelay: () => Promise.resolve(),
}))
vi.mock('./plunk.js', () => import('../test/fakePlunk.js'))

const notes = await import('./oneOffNotes.js')
const lifecycle = await import('./newsletterLifecycle.js')
const { getPublishedIssue } = await import('./newsletterArchive.js')
const { attachEpisodeNote, detachEpisodeNote, episodeNote } = await import('./podcastEditing.js')
const { publishEpisode, unpublishEpisode, getPublishedEpisodes } = await import('./podcastPublish.js')
const { deletePodcast } = await import('./podcast.js')

const placementsOf = (noteId: string) => prisma.oneOffNotePlacement.findMany({ where: { noteId }, orderBy: { target: 'asc' } })
const issueOf = (id: string) => prisma.newsletter.findUniqueOrThrow({ where: { id } })

/** A short pause, so notes written one after another have distinct creation times. */
const tick = () => new Promise(resolve => setTimeout(resolve, 5))

/** The note box of an email, by its heading; undefined when there is none. */
const noteBox = (html: string) =>
  [...new JSDOM(html).window.document.querySelectorAll('table')].find(t => t.querySelector('p')?.textContent?.startsWith('A note from'))

/** A draft issue of the edition with one published story selected, ready to generate. */
async function selectedIssue(edition: 'full' | 'uplifting' = 'full', title = 'Week 9, 2026') {
  const topic = await createIssue()
  const feed = await createFeed(topic.id)
  const story = await createStory({ feedId: feed.id, status: 'published', title: 'Cities cut smog' })
  return createNewsletter({ title, edition, storyIds: [story.id], selectedStoryIds: [story.id] })
}

/** Generate the issue's content and HTML, as the weekly job and the admin's Generate do. */
async function build(id: string) {
  await lifecycle.generateContent(id)
  return lifecycle.generateHtml(id)
}

const snapshot = { ref: 1, id: 's1', title: 'Air data ruling', publisher: 'Nation', sourceUrl: 'https://news.example/1', slug: null, issue: 'Planet' }

/** A scripted (or ready) episode of the show, with written show notes. */
function scriptedEpisode(data: { edition?: 'full' | 'uplifting'; kind?: 'weekly' | 'standalone'; stage?: 'scripted' | 'ready' } = {}) {
  const ready = data.stage === 'ready'
  return prisma.podcast.create({
    data: {
      title: 'W42: Clean air',
      kind: data.kind ?? 'weekly',
      edition: data.edition ?? 'full',
      weekKey: data.kind === 'standalone' ? null : '2026-W42',
      stage: data.stage ?? 'scripted',
      storyIds: ['s1'],
      episodeStories: [snapshot],
      episodeSummary: 'Two stories that matter.',
      showNotes: 'old notes',
      ...(ready ? { audioUrl: 'https://audio.example/e.mp3', audioBytes: 1234, readyAt: new Date() } : {}),
    },
  })
}

describeDb('one-off notes (PostgreSQL)', () => {
  useTestDatabase()

  const originalSegment = config.plunk.testSegmentId
  beforeEach(() => {
    fakePlunk.reset()
    config.plunk.testSegmentId = 'seg-test'
  })
  afterEach(() => {
    config.plunk.testSegmentId = originalSegment
  })

  // ──── The notes ────

  describe('the notes', () => {
    it('stores the text as written, line breaks normalized, with one waiting place per target', async () => {
      const note = await notes.createNote({
        body: '  Hello.\r\n\r\nSecond.  ',
        signedBy: ' Ana ',
        targets: ['newsletter_full', 'podcast_full', 'newsletter_full'],
      })
      expect(note).toMatchObject({ body: 'Hello.\n\nSecond.', signedBy: 'Ana', editRefusal: null })
      expect(note.placements.map(p => [p.target, p.state, p.takenBy])).toEqual([
        ['newsletter_full', 'waiting', null],
        ['podcast_full', 'waiting', null],
      ])

      const list = await notes.listNotes()
      expect(list.notes.map(n => n.id)).toEqual([note.id])
      expect(list.limits).toEqual({ maxBodyChars: config.oneOffNotes.maxBodyChars, maxSignedByChars: config.oneOffNotes.maxSignedByChars })
      expect(list.defaultSignedBy).toBe(config.oneOffNotes.defaultSignedBy)
    })

    it('refuses an empty or too long text, a missing sign-off and no place, storing nothing', async () => {
      const refused = [
        { body: '   ', signedBy: 'Ana', targets: ['newsletter_full' as const] },
        { body: 'x'.repeat(config.oneOffNotes.maxBodyChars + 1), signedBy: 'Ana', targets: ['newsletter_full' as const] },
        { body: 'Hello.', signedBy: ' ', targets: ['newsletter_full' as const] },
        { body: 'Hello.', signedBy: 'Ana', targets: [] },
      ]
      for (const input of refused) await expect(notes.createNote(input)).rejects.toMatchObject({ status: 400 })
      expect(await prisma.oneOffNote.count()).toBe(0)
    })

    it('edits the text and the places while every place waits', async () => {
      const note = await notes.createNote({ body: 'Draft.', signedBy: 'Ana', targets: ['newsletter_full', 'podcast_full'] })
      const edited = await notes.updateNote(note.id, { body: 'Final.', signedBy: 'Bo', targets: ['podcast_full', 'podcast_uplifting'] })
      expect(edited).toMatchObject({ body: 'Final.', signedBy: 'Bo' })
      expect(edited.placements.map(p => p.target)).toEqual(['podcast_full', 'podcast_uplifting'])
      await expect(notes.updateNote('00000000-0000-4000-8000-000000000000', { body: 'x', signedBy: 'y', targets: ['podcast_full'] })).rejects.toMatchObject({
        status: 404,
      })
    })

    it('refuses an edit once an issue took the note, and a delete removes only the places still waiting', async () => {
      const note = await notes.createNote({ body: 'Hello.', signedBy: 'Ana', targets: ['newsletter_full', 'podcast_full'] })
      const issue = await selectedIssue()
      await build(issue.id)

      await expect(notes.updateNote(note.id, { body: 'Changed.', signedBy: 'Ana', targets: ['newsletter_full'] })).rejects.toMatchObject({ status: 409 })
      expect((await notes.listNotes()).notes[0]!.editRefusal).not.toBeNull()

      expect(await notes.deleteNote(note.id)).toEqual({ deleted: false })
      expect((await placementsOf(note.id)).map(p => p.target)).toEqual(['newsletter_full'])
      await expect(notes.deleteNote(note.id)).rejects.toMatchObject({ status: 409 })
      expect(noteBox((await issueOf(issue.id)).html)).toBeDefined()
    })

    it('deletes a note that is only waiting', async () => {
      const note = await notes.createNote({ body: 'Hello.', signedBy: 'Ana', targets: ['newsletter_full'] })
      expect(await notes.deleteNote(note.id)).toEqual({ deleted: true })
      expect(await prisma.oneOffNote.count()).toBe(0)
    })
  })

  // ──── Newsletter issues ────

  describe('an issue', () => {
    it("takes its edition's oldest waiting note when its content is built, and shows it in the email after the AI label", async () => {
      const older = await notes.createNote({ body: 'First paragraph.\n\nRead https://example.org/report.', signedBy: 'Ana', targets: ['newsletter_full'] })
      await tick()
      const newer = await notes.createNote({ body: 'Second note.', signedBy: 'Bo', targets: ['newsletter_full'] })
      await notes.createNote({ body: 'For the other edition.', signedBy: 'Cy', targets: ['newsletter_uplifting', 'podcast_full'] })

      const issue = await selectedIssue()
      const html = await build(issue.id)

      const box = noteBox(html)!
      expect([...box.querySelectorAll('p')].map(p => p.textContent)).toEqual(['A note from Ana', 'First paragraph.', 'Read https://example.org/report.'])
      expect(box.querySelector('a')?.getAttribute('href')).toBe('https://example.org/report')
      expect((await placementsOf(older.id))[0]).toMatchObject({ newsletterId: issue.id, usedAt: null })
      expect((await placementsOf(newer.id))[0]).toMatchObject({ newsletterId: null })

      // The next issue of the edition takes the next note
      const next = await selectedIssue('full', 'Week 10, 2026')
      expect(noteBox(await build(next.id))!.textContent).toContain('Second note.')
    })

    it('keeps its note when built again, and an issue with none waiting renders without one', async () => {
      await notes.createNote({ body: 'Kept.', signedBy: 'Ana', targets: ['newsletter_full'] })
      const issue = await selectedIssue()
      await build(issue.id)
      await notes.createNote({ body: 'Not taken.', signedBy: 'Bo', targets: ['newsletter_full'] })
      const rebuilt = await build(issue.id)
      expect(noteBox(rebuilt)!.textContent).toContain('Kept.')
      expect(rebuilt).not.toContain('Not taken.')

      const uplifting = await selectedIssue('uplifting', 'Week 9, 2026 uplifting')
      expect(noteBox(await build(uplifting.id))).toBeUndefined()
    })

    it('renders a built and tested email again when building the content takes a note, so the live send waits for a new test', async () => {
      const issue = await selectedIssue()
      const builtHtml = await build(issue.id)
      await lifecycle.sendTest(issue.id)
      // Nothing waiting: the email stays as it was tested
      expect((await lifecycle.generateContent(issue.id)).html).toBe(builtHtml)

      await notes.createNote({ body: 'Taken after the test.', signedBy: 'Ana', targets: ['newsletter_full'] })
      const generated = await lifecycle.generateContent(issue.id)
      expect(noteBox(generated.html)!.textContent).toContain('Taken after the test.')
      expect((await issueOf(issue.id)).html).toBe(generated.html)

      await expect(lifecycle.sendLive(issue.id)).rejects.toMatchObject({ code: 'no_current_test' })
      expect(fakePlunk.liveSends()).toEqual([])

      await lifecycle.sendTest(issue.id)
      await lifecycle.sendLive(issue.id)
      const [live] = fakePlunk.liveSends()
      expect(fakePlunk.campaigns.find(c => c.id === live!.campaignId)!.body).toContain('Taken after the test.')
    })

    it('returns its note to waiting when the draft is deleted', async () => {
      const note = await notes.createNote({ body: 'Hello.', signedBy: 'Ana', targets: ['newsletter_full'] })
      const issue = await selectedIssue()
      await build(issue.id)
      await lifecycle.deleteNewsletter(issue.id)
      expect((await placementsOf(note.id))[0]).toMatchObject({ newsletterId: null, usedAt: null })
      expect((await notes.listNotes()).notes[0]!.placements[0]!.state).toBe('waiting')
    })

    it('uses its note up for good once sent live, shows it on the web edition, and refuses to change it', async () => {
      const note = await notes.createNote({ body: 'Hello <readers>.', signedBy: 'Ana', targets: ['newsletter_full'] })
      const issue = await selectedIssue()
      await build(issue.id)
      await lifecycle.sendTest(issue.id)
      await lifecycle.sendLive(issue.id)

      const [live] = fakePlunk.liveSends()
      expect(fakePlunk.campaigns.find(c => c.id === live!.campaignId)!.body).toContain('Hello &lt;readers&gt;.')
      const [placement] = await placementsOf(note.id)
      expect(placement!.usedAt).not.toBeNull()
      const published = await issueOf(issue.id)
      expect((await getPublishedIssue(published.slug!))!.note).toEqual({ signedBy: 'Ana', paragraphs: [[{ text: 'Hello <readers>.' }]] })

      await expect(lifecycle.detachNote(issue.id)).rejects.toMatchObject({ status: 409, code: 'note_locked' })
      expect((await lifecycle.issueNote(issue.id)).refusal).toMatch(/published/)

      // Unpublished, it stays used: no later issue takes it
      await lifecycle.unpublishNewsletter(issue.id)
      const later = await selectedIssue('full', 'Week 10, 2026')
      expect(noteBox(await build(later.id))).toBeUndefined()
    })

    it('uses its note up when published on the web without a send', async () => {
      const note = await notes.createNote({ body: 'Hello.', signedBy: 'Ana', targets: ['newsletter_full'] })
      const issue = await selectedIssue()
      await build(issue.id)
      await lifecycle.publishNewsletter(issue.id)
      expect((await placementsOf(note.id))[0]!.usedAt).not.toBeNull()
      expect((await notes.listNotes()).notes[0]!.placements[0]).toMatchObject({ state: 'used', takenBy: { kind: 'newsletter', id: issue.id } })
    })

    it('takes no note once it was published or sent, even when built again', async () => {
      const issue = await selectedIssue()
      await build(issue.id)
      await lifecycle.publishNewsletter(issue.id)
      await lifecycle.unpublishNewsletter(issue.id)
      await notes.createNote({ body: 'Late.', signedBy: 'Ana', targets: ['newsletter_full'] })
      expect(noteBox(await build(issue.id))).toBeUndefined()

      const sent = await selectedIssue('full', 'Week 10, 2026')
      await createSend({ newsletterId: sent.id, isTest: false, status: 'failed' })
      expect(noteBox(await build(sent.id))!.textContent).toContain('Late.')
    })

    it('lets a person remove the note of a draft and attach a waiting one, rendering the built email again', async () => {
      const first = await notes.createNote({ body: 'First.', signedBy: 'Ana', targets: ['newsletter_full'] })
      await tick()
      const second = await notes.createNote({ body: 'Second.', signedBy: 'Bo', targets: ['newsletter_full'] })
      const other = await notes.createNote({ body: 'Other edition.', signedBy: 'Cy', targets: ['newsletter_uplifting'] })
      const issue = await selectedIssue()
      await build(issue.id)

      const view = await lifecycle.issueNote(issue.id)
      expect(view.note).toMatchObject({ id: first.id, state: 'taken' })
      expect(view.waiting.map(n => n.id)).toEqual([second.id])
      expect(view.refusal).toBeNull()

      await expect(lifecycle.attachNote(issue.id, second.id)).rejects.toMatchObject({ status: 409 })
      const removed = await lifecycle.detachNote(issue.id)
      expect(noteBox(removed.html)).toBeUndefined()
      expect((await placementsOf(first.id))[0]!.newsletterId).toBeNull()

      await expect(lifecycle.attachNote(issue.id, other.id)).rejects.toMatchObject({ status: 409 })
      const attached = await lifecycle.attachNote(issue.id, second.id)
      expect(noteBox(attached.html)!.textContent).toContain('Second.')
      expect((await issueOf(issue.id)).html).toBe(attached.html)

      // Removing again changes nothing more; an unbuilt issue keeps its empty HTML
      await lifecycle.detachNote(issue.id)
      expect(await lifecycle.detachNote(issue.id)).toMatchObject({ id: issue.id })
      const unbuilt = await createNewsletter({ title: 'Unbuilt' })
      expect((await lifecycle.attachNote(unbuilt.id, first.id)).html).toBe('')
    })
  })

  // ──── Podcast episodes ────

  describe('an episode', () => {
    it('is given a waiting note of its show by hand, which its show notes show; removing it returns it and rebuilds them', async () => {
      const note = await notes.createNote({ body: 'A word from the desk.', signedBy: 'Ana', targets: ['podcast_full'] })
      const wrongShow = await notes.createNote({ body: 'Uplifting only.', signedBy: 'Bo', targets: ['podcast_uplifting'] })
      const episode = await scriptedEpisode()

      expect((await episodeNote(episode.id)).waiting.map(n => n.id)).toEqual([note.id])
      await expect(attachEpisodeNote(episode.id, wrongShow.id)).rejects.toMatchObject({ status: 409 })
      await attachEpisodeNote(episode.id, note.id)
      const withNote = await prisma.podcast.findUniqueOrThrow({ where: { id: episode.id } })
      expect(withNote.showNotes).toContain('Two stories that matter.\n\nA note from Ana:\nA word from the desk.\n\nStories in this episode:')
      expect(withNote.script).not.toContain('A word from the desk.')
      expect((await episodeNote(episode.id)).note).toMatchObject({ id: note.id, state: 'taken' })
      await expect(attachEpisodeNote(episode.id, note.id)).rejects.toMatchObject({ status: 409 })

      await detachEpisodeNote(episode.id)
      expect((await prisma.podcast.findUniqueOrThrow({ where: { id: episode.id } })).showNotes).not.toContain('A note from')
      expect((await placementsOf(note.id))[0]!.podcastId).toBeNull()
    })

    it('uses its note up when published, shows it in the public episode, and keeps it through an unpublish', async () => {
      const note = await notes.createNote({ body: 'Listen https://example.org.', signedBy: 'Ana', targets: ['podcast_full'] })
      const episode = await scriptedEpisode({ stage: 'ready' })
      await attachEpisodeNote(episode.id, note.id)
      await publishEpisode(episode.id)

      expect((await placementsOf(note.id))[0]!.usedAt).not.toBeNull()
      const [listed] = await getPublishedEpisodes('full')
      expect(listed!.note).toEqual({
        signedBy: 'Ana',
        paragraphs: [[{ text: 'Listen ' }, { text: 'https://example.org', href: 'https://example.org' }, { text: '.' }]],
      })
      await expect(detachEpisodeNote(episode.id)).rejects.toMatchObject({ status: 409 })
      expect((await episodeNote(episode.id)).refusal).toMatch(/published/)

      await unpublishEpisode(episode.id)
      expect((await placementsOf(note.id))[0]).toMatchObject({ podcastId: episode.id, usedAt: expect.any(Date) })
    })

    it('returns its note to waiting when a never-published episode is deleted', async () => {
      const note = await notes.createNote({ body: 'Hello.', signedBy: 'Ana', targets: ['podcast_full'] })
      const episode = await scriptedEpisode()
      await attachEpisodeNote(episode.id, note.id)
      await deletePodcast(episode.id)
      expect((await placementsOf(note.id))[0]).toMatchObject({ podcastId: null, usedAt: null })
    })

    it('lets a standalone episode carry a note attached by hand', async () => {
      const note = await notes.createNote({ body: 'Special.', signedBy: 'Ana', targets: ['podcast_full'] })
      const episode = await scriptedEpisode({ kind: 'standalone' })
      await attachEpisodeNote(episode.id, note.id)
      expect((await prisma.podcast.findUniqueOrThrow({ where: { id: episode.id } })).showNotes).toContain('A note from Ana:\nSpecial.')
    })

    it('keeps a newsletter place off an episode and a podcast place off an issue (the CHECK)', async () => {
      const note = await notes.createNote({ body: 'Hello.', signedBy: 'Ana', targets: ['newsletter_full', 'podcast_full'] })
      const episode = await scriptedEpisode()
      const issue = await createNewsletter({ title: 'Week 9, 2026' })
      const [newsletterPlace, podcastPlace] = await placementsOf(note.id)
      await expect(prisma.oneOffNotePlacement.update({ where: { id: newsletterPlace!.id }, data: { podcastId: episode.id } })).rejects.toThrow()
      await expect(prisma.oneOffNotePlacement.update({ where: { id: podcastPlace!.id }, data: { newsletterId: issue.id } })).rejects.toThrow()
    })
  })
})
