import { Router } from 'express'
import { requireAuth, requireRole } from '../../middleware/auth.js'
import issueRouter from './issues.js'
import feedRouter from './feeds.js'
import storyRouter from './stories.js'
import jobRouter from './jobs.js'
import newsletterRouter from './newsletters.js'
import subscriberRouter from './subscribers.js'
import podcastRouter from './podcasts.js'
import userRouter from './users.js'
import clusterRouter from './clusters.js'
import blueskyRouter from './bluesky.js'
import mastodonRouter from './mastodon.js'
import feedbackRouter from './feedback.js'
import noticeRouter from './notices.js'
import noticePushRouter from './noticePush.js'
import cacheRouter from './cache.js'
import researchRouter from './research.js'
import researchPassRouter from './researchPass.js'
import spendingRouter from './spending.js'
import apiUsageRouter from './apiUsage.js'
import storyContextRouter from './storyContext.js'
import overviewRouter from './overviews.js'
import glossaryRouter from './glossary.js'
import oneOffNoteRouter from './oneOffNotes.js'

const router = Router()

// All admin routes require authentication + admin or editor role
router.use(requireAuth, requireRole('admin', 'editor'))

router.use('/issues', issueRouter)
router.use('/feeds', feedRouter)
router.use('/stories', storyRouter)
// A story's context cards: /stories/:id/context (.context/story-context.md, "Admin")
router.use('/stories', storyContextRouter)
router.use('/jobs', jobRouter)
router.use('/newsletters', newsletterRouter)
// A person's one-off notes for the next issue or episode (.context/newsletter-podcast.md, "One-off notes")
router.use('/notes', oneOffNoteRouter)
router.use('/subscribers', subscriberRouter)
router.use('/podcasts', podcastRouter)
router.use('/users', userRouter)
router.use('/clusters', clusterRouter)
router.use('/bluesky', blueskyRouter)
router.use('/mastodon', mastodonRouter)
router.use('/feedback', feedbackRouter)
router.use('/notices', noticeRouter)
// Push notifications to the owner's devices: status, per-kind settings, a test push; admins only (.context/admin-notices.md, "Push")
router.use('/notice-push', noticePushRouter)
router.use('/cache', cacheRouter)
router.use('/research', researchRouter)
// Research passes, research's and context's successor (.context/research-passes.md, "Admin routes")
router.use('/research-passes', researchPassRouter)
// Ongoing-story overviews: the list, one overview, a story's block, editor actions and undo (.context/overviews.md, "Admin")
router.use('/overviews', overviewRouter)
router.use('/spending', spendingRouter)
router.use('/api-usage', apiUsageRouter)
// The automatic glossary: entries, their stories, an editor's removals (.context/glossary.md, "Admin")
router.use('/glossary', glossaryRouter)

export default router
