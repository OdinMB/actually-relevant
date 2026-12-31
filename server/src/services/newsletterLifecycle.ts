/**
 * Every move of a newsletter issue: whether and how its state may change (ADR-0048,
 * `.context/newsletter-podcast.md` "Issue lifecycle"). This module is the only code that writes an
 * issue's lifecycle fields (`status`, `published_at`, `content`, `html`, `selected_story_ids`),
 * deletes an issue, writes `newsletter_sends` rows, or links a one-off note to an issue
 * (`one_off_note_placements.newsletter_id`, which the HTML renders), held by
 * `test/newsletterWriters.test.ts`.
 * `newsletter.ts` builds what the moves write (shortlist, markdown, HTML), `upliftingIssue.ts` an
 * Actually Uplifting issue's longlist and shortlist, `storyFreshness.ts` the shortlist's swaps for
 * newer coverage, `newsletterInbox.ts` the email's subject and preview text and `newsletterEdition.ts`
 * what differs per edition (campaign name, audience); none of them writes any of it.
 *
 * - Every write move runs in a transaction that first locks the issue's row
 *   (`SELECT ... FOR UPDATE`), re-checks its rule, then writes, so moves on one issue serialize.
 *   The moves that build outside the lock (select with its model call, generate) check before
 *   building too, so a refused issue spends nothing, and again at the write, so an issue sent
 *   meanwhile is not overwritten.
 * - **Frozen**: an unconfirmed live send exists, or a live non-failed send exists and the issue is
 *   published. A frozen issue refuses every build move and edit; unpublishing a sent issue opens it
 *   again, and it can never be emailed again.
 * - A live send claims its row (`status: draft`) under the lock before Plunk is called, so a second
 *   send is refused however it is started. A failure that proves nothing went out marks the row
 *   `failed`; any other leaves it `draft` ("unconfirmed"), which blocks the issue until an editor
 *   checks Plunk and marks it not sent (`markSendFailed`). Nobody gets the email twice.
 */
import type { ContentStatus, Newsletter, NewsletterSend, Prisma } from '@prisma/client'
import prisma from '../lib/prisma.js'
import { config } from '../config.js'
import { createLogger } from '../lib/logger.js'
import { provedNotSent } from '../lib/retry.js'
import { BadRequestError, ConflictError, NotFoundError, summarizeError } from '../utils/errors.js'
import * as plunk from './plunk.js'
import { ensureNewsletterSlug, newsletterIssueUrl } from './newsletterArchive.js'
import { announcePage } from './indexNow.js'
import { buildContent, pickShortlist, renderHtml, type ShortlistOptions } from './newsletter.js'
import { fullLonglist, type LonglistOptions } from './newsletterLonglist.js'
import { loadInboxPreview } from './newsletterInbox.js'
import { editionAudience, labeledTitle } from './newsletterEdition.js'
import { pickUpliftingShortlist, upliftingLonglist } from './upliftingIssue.js'
import { preferNewerCoverage, type ShortlistReplacement } from './storyFreshness.js'
import { renderNote } from '../lib/noteText.js'
import {
  NEWSLETTER_NOTE_TARGET,
  newsletterNote,
  noteOnPage,
  oldestWaitingPlacement,
  WAITING_PLACEMENT,
  waitingPlacementOf,
  type NoteOnPage,
} from './oneOffNotes.js'

const log = createLogger('newsletter-lifecycle')

type Tx = Prisma.TransactionClient

// ──── Refusals ──────────────────────────────────────────────────────────

/**
 * Which rule refused a move; the weekly publish jobs map them to their notices. `no_audience`: the
 * issue's edition has no audience to send to (`editionAudience`, `newsletterEdition.ts`).
 * `note_locked`: the issue was published or sent live, so the one-off note it carries (or lacks) stays.
 */
export type RefusalCode = 'frozen' | 'already_sent' | 'no_current_test' | 'sent_issue' | 'not_unconfirmed' | 'no_audience' | 'note_locked'

/** A move the issue's state does not allow (409, `{ error }`). */
export class NewsletterRefusedError extends ConflictError {
  constructor(
    readonly code: RefusalCode,
    message: string,
  ) {
    super(message)
  }
}

/** A test send was refused because no test segment is configured (never falls back to all subscribers). */
export class TestSegmentNotConfiguredError extends ConflictError {
  constructor() {
    super('Test send refused: PLUNK_TEST_SEGMENT_ID is not set, and a test email is never sent to all subscribers')
  }
}

const NO_HTML = 'No HTML content — generate HTML first'
const UNCONFIRMED_REFUSAL = 'A live send of this issue is unconfirmed. Check the campaign in Plunk, then mark the send as not sent if it was not'
/** Stored on a send whose outcome Plunk left unknown. */
const UNCONFIRMED_SEND = 'Plunk may have accepted this send; check the campaign in Plunk, then mark it not sent if it was not'

// ──── The frozen rule ───────────────────────────────────────────────────

/** A live send that counts as sent (or possibly sent): not a test, not failed. */
const LIVE_SEND = { isTest: false, status: { not: 'failed' } } as const satisfies Prisma.NewsletterSendWhereInput

export interface SendState {
  /** A live non-failed send exists (confirmed or not). */
  liveSent: boolean
  /** A live send is unconfirmed: claimed, and Plunk may or may not have sent it. */
  unconfirmed: boolean
}

async function sendState(db: Tx, newsletterId: string): Promise<SendState> {
  const sends = await db.newsletterSend.findMany({ where: { newsletterId, ...LIVE_SEND }, select: { status: true } })
  return { liveSent: sends.length > 0, unconfirmed: sends.some(s => s.status === 'draft') }
}

/** Frozen: an unconfirmed live send exists, or the issue went out and is published. */
export function isFrozen(status: ContentStatus, sends: SendState): boolean {
  return sends.unconfirmed || (sends.liveSent && status === 'published')
}

async function assertNotFrozen(db: Tx, newsletter: Newsletter): Promise<void> {
  const sends = await sendState(db, newsletter.id)
  if (!isFrozen(newsletter.status, sends)) return
  throw new NewsletterRefusedError(
    'frozen',
    sends.unconfirmed ? UNCONFIRMED_REFUSAL : 'This issue was sent to subscribers. Unpublish it to edit it; it cannot be sent again',
  )
}

// ──── Locking ───────────────────────────────────────────────────────────

/** Lock the issue's row for the rest of the transaction and read it (404 when there is none). */
async function lockIssue(tx: Tx, id: string): Promise<Newsletter> {
  const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM newsletters WHERE id = ${id} FOR UPDATE`
  if (locked.length === 0) throw new NotFoundError('Newsletter not found')
  return tx.newsletter.findUniqueOrThrow({ where: { id } })
}

/** Run `move` in a transaction holding the issue's row lock. */
function underLock<T>(id: string, move: (tx: Tx, newsletter: Newsletter) => Promise<T>): Promise<T> {
  return prisma.$transaction(async tx => move(tx, await lockIssue(tx, id)), { timeout: config.database.transactionTimeoutMs })
}

/** Read without a lock, for the checks before work done outside a transaction (a model call, a slug). */
async function readIssue(id: string): Promise<Newsletter> {
  const newsletter = await prisma.newsletter.findUnique({ where: { id } })
  if (!newsletter) throw new NotFoundError('Newsletter not found')
  return newsletter
}

// ──── Build moves ───────────────────────────────────────────────────────

/** The assign move's answer: the issue, and how many stories matched before the longlist's cut. */
export type NewsletterLonglist = Newsletter & { matched: number }

/**
 * assign: the longlist, replacing the one the issue had. Without options the stories published in
 * the last `storyAssignmentDays` days; an editor's options set the dates, topic, search, minimum
 * rating or tone (`newsletterLonglist.ts`). For Actually Uplifting, the uplifting ones no other of
 * its issues carries (`upliftingIssue.ts`). At most `maxLonglist` stories, the most relevant.
 */
export async function assignStories(id: string, options: LonglistOptions = {}): Promise<NewsletterLonglist> {
  return underLock(id, async (tx, newsletter) => {
    await assertNotFrozen(tx, newsletter)
    // On the transaction's connection: a second one from the pool could starve a small pool
    const { storyIds, matched } = newsletter.edition === 'uplifting' ? await upliftingLonglist(tx, id, options) : await fullLonglist(tx, options)
    const updated = await tx.newsletter.update({ where: { id }, data: { storyIds } })
    return { ...updated, matched }
  })
}

/** The select move's answer: the issue, and each pick it replaced with newer coverage. */
export type NewsletterSelection = Newsletter & { replacedWithNewer: ShortlistReplacement[] }

/**
 * select: the shortlist, picked by the model from the longlist; for Actually Uplifting, the whole
 * longlist up to its size, the model picking only beyond it (`upliftingIssue.ts`). A pick with a
 * later story of the same event the issue can carry (published, on the longlist, in the pick's
 * section) gives its place to the newest such story before the write, so the content and HTML built
 * from the shortlist carry it (`storyFreshness.ts`). An editor's options set the count (per topic or
 * in total) and give the model a brief; without them the selection is the weekly one.
 */
export async function selectStories(id: string, options: ShortlistOptions = {}): Promise<NewsletterSelection> {
  const newsletter = await readIssue(id)
  await assertNotFrozen(prisma, newsletter)
  if (newsletter.storyIds.length === 0) throw new BadRequestError('No stories in longlist')
  const max = config.newsletter.choice.maxLonglist
  if (newsletter.storyIds.length > max) {
    throw new BadRequestError(
      `The longlist has ${newsletter.storyIds.length} stories; selection reads at most ${max}. Discard some, or generate a narrower longlist.`,
    )
  }
  if (newsletter.edition === 'uplifting' && options.perTopic !== undefined) {
    throw new BadRequestError(`${config.site.upliftingEditionName} issues are selected by a total, not per topic`)
  }
  const picks = newsletter.edition === 'uplifting' ? await pickUpliftingShortlist(newsletter, options) : await pickShortlist(newsletter, options)
  const { storyIds: selectedStoryIds, replaced } = await preferNewerCoverage(picks.storyIds, picks.sections)
  for (const replacement of replaced) log.info({ newsletterId: id, ...replacement }, 'replaced a pick with newer coverage')
  const selected = await underLock(id, async (tx, current) => {
    await assertNotFrozen(tx, current)
    return tx.newsletter.update({ where: { id }, data: { selectedStoryIds } })
  })
  return { ...selected, replacedWithNewer: replaced }
}

/**
 * generate: the issue's markdown from its shortlist (the template alone, no model call). An issue
 * that carries no one-off note and was never published or sent live takes its edition's oldest
 * waiting note here; one that carries a note keeps it. Taking a note renders a built email again
 * from the new content, so the email carries the note and needs a new test before a live send.
 */
export async function generateContent(id: string): Promise<Newsletter> {
  const newsletter = await readIssue(id)
  await assertNotFrozen(prisma, newsletter)
  if (newsletter.selectedStoryIds.length === 0) throw new BadRequestError('No stories selected')
  // Built before the lock: buildContent reads the stories through its own connection
  const content = await buildContent(newsletter)
  return underLock(id, async (tx, current) => {
    await assertNotFrozen(tx, current)
    const updated = await tx.newsletter.update({ where: { id }, data: { content } })
    return (await takeWaitingNote(tx, updated)) ? rerenderBuilt(tx, updated) : updated
  })
}

/** Under the lock: the email from the issue's content, its inbox preview text and its note. */
async function renderLocked(tx: Tx, issue: Newsletter, webUrl: string): Promise<string> {
  // From the content under the lock, on the transaction's connection
  const { preheader } = await loadInboxPreview(issue, tx)
  const note = await newsletterNote(tx, issue.id)
  return renderHtml(issue, webUrl, { preheader, editionsOpen: config.newsletter.editionsOpen, note: note ? renderNote(note) : null })
}

/**
 * html: the email, rendered from the content, with its inbox preview text and the one-off note the
 * issue carries; assigns the slug its "View in browser" link needs.
 */
export async function generateHtml(id: string): Promise<string> {
  const newsletter = await readIssue(id)
  await assertNotFrozen(prisma, newsletter)
  if (!newsletter.content) throw new BadRequestError('No content to convert')
  // Before the lock: ensureNewsletterSlug writes the row through its own connection
  const webUrl = newsletterIssueUrl(await ensureNewsletterSlug(newsletter))
  return underLock(id, async (tx, current) => {
    await assertNotFrozen(tx, current)
    if (!current.content) throw new BadRequestError('No content to convert')
    const html = await renderLocked(tx, current, webUrl)
    await tx.newsletter.update({ where: { id }, data: { html } })
    return html
  })
}

// ──── One-off notes ─────────────────────────────────────────────────────

/** Why the issue's note can no longer change, or null: it was published or sent live. */
async function noteChangeRefusal(db: Tx, newsletter: Newsletter): Promise<string | null> {
  if (newsletter.publishedAt) return 'This issue has been published, so its note stays as it is'
  if ((await sendState(db, newsletter.id)).liveSent) return 'This issue was sent to subscribers (or may have been), so its note stays as it is'
  return null
}

async function refuseNoteChange(tx: Tx, newsletter: Newsletter): Promise<void> {
  const refusal = await noteChangeRefusal(tx, newsletter)
  if (refusal) throw new NewsletterRefusedError('note_locked', refusal)
}

/** At most this many tries to take a waiting note another issue took first. */
const TAKE_ATTEMPTS = 3

/**
 * Under the lock: an issue that may still take a note and carries none takes its edition's oldest
 * waiting one. True when it took one.
 */
async function takeWaitingNote(tx: Tx, newsletter: Newsletter): Promise<boolean> {
  if (await noteChangeRefusal(tx, newsletter)) return false
  if (await tx.oneOffNotePlacement.findUnique({ where: { newsletterId: newsletter.id }, select: { id: true } })) return false
  for (let attempt = 0; attempt < TAKE_ATTEMPTS; attempt++) {
    const oldest = await oldestWaitingPlacement(tx, NEWSLETTER_NOTE_TARGET[newsletter.edition])
    if (!oldest) return false
    const { count } = await tx.oneOffNotePlacement.updateMany({ where: { id: oldest.id, ...WAITING_PLACEMENT }, data: { newsletterId: newsletter.id } })
    if (count === 1) {
      log.info({ newsletterId: newsletter.id, placementId: oldest.id }, 'issue took a one-off note')
      return true
    }
  }
  return false
}

/** After a note change under the lock: a built email is rendered again, so it shows the change. */
async function rerenderBuilt(tx: Tx, newsletter: Newsletter): Promise<Newsletter> {
  if (!newsletter.html || !newsletter.content || !newsletter.slug) return newsletter
  const html = await renderLocked(tx, newsletter, newsletterIssueUrl(newsletter.slug))
  return tx.newsletter.update({ where: { id: newsletter.id }, data: { html } })
}

/** The issue's note for its admin page: the one it carries, the waiting ones it could take, and why it cannot change. */
export async function issueNote(id: string): Promise<NoteOnPage> {
  const newsletter = await readIssue(id)
  return noteOnPage({ newsletterId: id }, NEWSLETTER_NOTE_TARGET[newsletter.edition], await noteChangeRefusal(prisma, newsletter))
}

/**
 * attachNote: a person gives the issue a waiting note of its edition by hand. Refused once the issue
 * was published or sent live, while it carries a note, or when the note does not wait for its
 * edition. A built email is rendered again, so it needs a new test before a live send.
 */
export async function attachNote(id: string, noteId: string): Promise<Newsletter> {
  return underLock(id, async (tx, newsletter) => {
    await refuseNoteChange(tx, newsletter)
    if (await tx.oneOffNotePlacement.findUnique({ where: { newsletterId: id }, select: { id: true } })) {
      throw new ConflictError('This issue already carries a note: remove it first')
    }
    const placement = await waitingPlacementOf(tx, noteId, NEWSLETTER_NOTE_TARGET[newsletter.edition])
    if (
      !placement ||
      (await tx.oneOffNotePlacement.updateMany({ where: { id: placement.id, ...WAITING_PLACEMENT }, data: { newsletterId: id } })).count !== 1
    ) {
      throw new ConflictError('That note is not waiting for this edition')
    }
    log.info({ newsletterId: id, placementId: placement.id }, 'one-off note attached by hand')
    return rerenderBuilt(tx, newsletter)
  })
}

/**
 * detachNote: the issue's note goes back to waiting, for a later issue. Refused once the issue was
 * published or sent live; nothing to remove changes nothing. A built email is rendered again.
 */
export async function detachNote(id: string): Promise<Newsletter> {
  return underLock(id, async (tx, newsletter) => {
    await refuseNoteChange(tx, newsletter)
    const { count } = await tx.oneOffNotePlacement.updateMany({ where: { newsletterId: id }, data: { newsletterId: null } })
    if (count === 0) return newsletter
    log.info({ newsletterId: id }, 'one-off note removed from the issue')
    return rerenderBuilt(tx, newsletter)
  })
}

/** The fields `PUT /:id` edits by hand. */
export interface NewsletterEdit {
  title?: string
  content?: string
  html?: string
  storyIds?: string[]
  selectedStoryIds?: string[]
}

/** edit: a person's changes. An edit with no fields changes nothing and is never refused. */
export async function editNewsletter(id: string, edit: NewsletterEdit): Promise<Newsletter> {
  return underLock(id, async (tx, newsletter) => {
    if (Object.values(edit).every(value => value === undefined)) return newsletter
    await assertNotFrozen(tx, newsletter)
    return tx.newsletter.update({ where: { id }, data: edit })
  })
}

// ──── Publication ───────────────────────────────────────────────────────

/**
 * When an issue first went out: its earliest live (non-test, not failed) send, by `sentAt`, or
 * `createdAt` for a scheduled send, which records no time of its own. Null if it was never sent.
 */
async function firstLiveSendDate(tx: Tx, newsletterId: string): Promise<Date | null> {
  const sends = await tx.newsletterSend.findMany({ where: { newsletterId, ...LIVE_SEND }, select: { sentAt: true, createdAt: true } })
  const dates = sends.map(send => (send.sentAt ?? send.createdAt).getTime())
  return dates.length > 0 ? new Date(Math.min(...dates)) : null
}

/**
 * The publish write, under the issue's lock: `published`, and `publishedAt` the first time, which
 * is the date the issue was first emailed if it was (so an older issue published on the web later
 * keeps its own week), else now. Its slug is assigned before the lock. The one-off note it carries
 * is used for good from here: unpublishing does not return it.
 */
async function publishLocked(tx: Tx, newsletter: Newsletter): Promise<Newsletter> {
  if (newsletter.status === 'published') return newsletter
  const publishedAt = newsletter.publishedAt ?? (await firstLiveSendDate(tx, newsletter.id)) ?? new Date()
  await tx.oneOffNotePlacement.updateMany({ where: { newsletterId: newsletter.id, usedAt: null }, data: { usedAt: new Date() } })
  return tx.newsletter.update({ where: { id: newsletter.id }, data: { status: 'published', publishedAt } })
}

/** publish: the issue goes public on the web (ADR-0041). A no-op when it already is. */
export async function publishNewsletter(id: string): Promise<Newsletter> {
  const newsletter = await readIssue(id)
  if (newsletter.status === 'published') return newsletter
  const slug = await ensureNewsletterSlug(newsletter)
  const published = await underLock(id, publishLocked)
  log.info({ newsletterId: id, slug }, 'newsletter published on the web')
  void announcePage(newsletterIssueUrl(slug))
  return published
}

/** unpublish: off the web; slug, `publishedAt` and sends stay. Opens a sent issue for editing again. */
export async function unpublishNewsletter(id: string): Promise<Newsletter> {
  return underLock(id, async (tx, newsletter) => {
    if (newsletter.status === 'draft') return newsletter
    return tx.newsletter.update({ where: { id }, data: { status: 'draft' } })
  })
}

/** delete: refused once the issue was sent (its sends are the record the weekly guard reads). */
export async function deleteNewsletter(id: string): Promise<void> {
  await underLock(id, async tx => {
    if ((await sendState(tx, id)).liveSent) {
      throw new NewsletterRefusedError('sent_issue', 'This issue was sent to subscribers, so it cannot be deleted. Unpublish it to take it off the website')
    }
    await tx.newsletter.delete({ where: { id } })
  })
}

// ──── Sends ─────────────────────────────────────────────────────────────

/**
 * sendTest: the email to the test segment only, in any state (it changes nothing the public
 * sees). Its row is written after Plunk accepted the send, so a row means the test went out; a
 * `sent` test row whose HTML is the issue's current HTML is what unlocks the live send. Its
 * subject is the live send's, marked `[TEST]`.
 */
export async function sendTest(id: string): Promise<NewsletterSend> {
  const segmentId = config.plunk.testSegmentId
  if (!segmentId) {
    const err = new TestSegmentNotConfiguredError()
    log.error({ newsletterId: id }, err.message)
    throw err
  }

  const newsletter = await readIssue(id)
  if (!newsletter.html) throw new BadRequestError(NO_HTML)
  const html = newsletter.html
  const { subject } = await loadInboxPreview(newsletter)

  log.info({ newsletterId: id }, 'creating test campaign in Plunk')
  const campaign = await plunk.createCampaign({
    name: `[TEST] ${labeledTitle(newsletter.edition, newsletter.title)}`,
    subject: `[TEST] ${subject}`,
    body: html,
    audienceType: 'SEGMENT',
    segmentId,
  })
  await plunk.sendCampaign(campaign.id)

  return prisma.newsletterSend.create({
    data: { newsletterId: id, plunkCampaignId: campaign.id, isTest: true, status: 'sent', htmlContent: html, sentAt: new Date() },
  })
}

/** Under the lock: refuse a second live send or one without a current test, else claim the row. */
async function claimLiveSend(tx: Tx, newsletter: Newsletter): Promise<NewsletterSend> {
  if (!newsletter.html) throw new BadRequestError(NO_HTML)
  const sends = await sendState(tx, newsletter.id)
  if (sends.liveSent) {
    throw new NewsletterRefusedError(
      'already_sent',
      sends.unconfirmed ? UNCONFIRMED_REFUSAL : 'This issue was already sent to subscribers; it cannot be sent again',
    )
  }
  const currentTest = await tx.newsletterSend.findFirst({
    where: { newsletterId: newsletter.id, isTest: true, status: 'sent', htmlContent: newsletter.html },
    select: { id: true },
  })
  if (!currentTest) throw new NewsletterRefusedError('no_current_test', 'Send a test email of the current HTML first')
  return tx.newsletterSend.create({ data: { newsletterId: newsletter.id, isTest: false, status: 'draft', htmlContent: newsletter.html } })
}

/** Record what a failed Plunk call means for the claimed row. A failure to record leaves it unconfirmed (blocked). */
async function recordSendFailure(sendId: string, err: unknown, sentNothing: boolean): Promise<void> {
  const data = sentNothing ? { status: 'failed' as const, errorMessage: summarizeError(err) } : { errorMessage: `${UNCONFIRMED_SEND} (${summarizeError(err)})` }
  await prisma.newsletterSend.update({ where: { id: sendId }, data }).catch(dbErr => log.error({ sendId, err: dbErr }, 'could not record the send failure'))
  if (!sentNothing) log.error({ sendId, err }, 'live send outcome unknown: the send stays unconfirmed until an editor checks Plunk')
}

/**
 * sendLive: the email to the issue's edition's subscribers (`editionAudience`: all of them while the
 * editions are closed), then the issue is published (also for a scheduled send, at once). Refused
 * with a live non-failed send (`already_sent`), without a `sent` test of the current HTML
 * (`no_current_test`), or when its edition has no audience (`no_audience`, before the claim).
 *
 * 1. Claim a `draft` live row under the lock: a second caller waits for the lock, then is refused.
 * 2. Create the campaign and store its id on the row; a failure here sent nothing (`failed`).
 * 3. Send it. A failure that proves nothing went out marks the row `failed`; any other (timeout,
 *    reset, 5xx: Plunk may have accepted it) leaves it `draft`, unconfirmed.
 * 4. Confirm (`sending` with `sentAt`, or `scheduled`) and publish in one transaction. If this
 *    fails, or the process dies after step 1, the row stays `draft`: blocked, never resent.
 */
export async function sendLive(id: string, scheduledFor?: string): Promise<NewsletterSend> {
  const newsletter = await readIssue(id)
  if (!newsletter.html) throw new BadRequestError(NO_HTML)
  // Before the claim (and outside the lock: it writes through its own connection), so publishing
  // after Plunk accepted the send has nothing left that can fail on the slug
  const slug = await ensureNewsletterSlug(newsletter)
  // Before the claim too: a failed read claims nothing, and neither does a refused audience
  const { subject } = await loadInboxPreview(newsletter)
  const audience = await editionAudience(newsletter.edition)
  if ('refused' in audience) throw new NewsletterRefusedError('no_audience', audience.refused)

  const claim = await underLock(id, claimLiveSend)
  log.info({ newsletterId: id, sendId: claim.id, scheduledFor, edition: newsletter.edition }, 'live send claimed, creating campaign in Plunk')

  let campaignId: string
  try {
    const name = labeledTitle(newsletter.edition, newsletter.title)
    campaignId = (await plunk.createCampaign({ name, subject, body: claim.htmlContent, ...audience })).id
  } catch (err) {
    await recordSendFailure(claim.id, err, true)
    throw err
  }
  await prisma.newsletterSend.update({ where: { id: claim.id }, data: { plunkCampaignId: campaignId } })

  try {
    await plunk.sendCampaign(campaignId, scheduledFor)
  } catch (err) {
    await recordSendFailure(claim.id, err, provedNotSent(err))
    throw err
  }

  const confirmed = await underLock(id, async (tx, current) => {
    const send = await tx.newsletterSend.update({
      where: { id: claim.id },
      data: scheduledFor ? { status: 'scheduled' } : { status: 'sending', sentAt: new Date() },
    })
    await publishLocked(tx, current)
    return send
  })
  log.info({ newsletterId: id, sendId: claim.id, audienceType: audience.audienceType }, "newsletter sent to its edition's subscribers and published")
  void announcePage(newsletterIssueUrl(slug))
  return confirmed
}

/**
 * markSendFailed: an editor checked Plunk and found an unconfirmed live send did not go out. The
 * row becomes `failed`, which releases the issue for another send.
 */
export async function markSendFailed(id: string, sendId: string): Promise<NewsletterSend> {
  return underLock(id, async tx => {
    const send = await tx.newsletterSend.findFirst({ where: { id: sendId, newsletterId: id } })
    if (!send) throw new NotFoundError('Send not found')
    if (send.isTest || send.status !== 'draft') {
      throw new NewsletterRefusedError('not_unconfirmed', 'Only an unconfirmed live send can be marked as not sent')
    }
    log.warn({ newsletterId: id, sendId }, 'unconfirmed live send marked as not sent by an editor')
    return tx.newsletterSend.update({ where: { id: sendId }, data: { status: 'failed', errorMessage: 'Marked as not sent by an editor after checking Plunk' } })
  })
}
