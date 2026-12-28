# Bluesky Integration

## Overview

Automated and manual posting of stories to Bluesky via the AT Protocol API. Stories can be posted manually from the admin stories page (single or bulk with LLM selection) or automatically via a twice-daily cron job. Each post includes LLM-generated text, a link card to the Actually Relevant story page, and an inline link to the original source article.

## Authentication

Uses **app password** authentication (not OAuth). Credentials stored in environment variables:

- `BLUESKY_HANDLE` — Bluesky handle (e.g. `actuallyrelevant.bsky.social`)
- `BLUESKY_APP_PASSWORD` — App-specific password generated in Bluesky settings

The client (`server/src/lib/bluesky.ts`) creates a session on first use, caches it, and re-authenticates on 401. No token refresh logic needed — app passwords generate fresh sessions.

### Domain handle

The account (DID `did:plc:sqk6cmqyunm5pvv3b5ozrmmh`) can carry the handle `actuallyrelevant.news`: the static site serves the DID at `/.well-known/atproto-did` (`client/public/.well-known/atproto-did`, plain text, the DID alone), which is Bluesky's HTTPS handle verification. Some news feeds accept only domain handles. Every profile link the site and the email carry uses the DID (`BLUESKY_PROFILE_URL` in `client/src/config.ts`, `links.blueskyProfile` in `server/src/config.ts`), so links keep working whatever the handle is. Sign-in uses `BLUESKY_HANDLE`, which accepts the DID too: set it to the DID before changing the handle in the Bluesky app, or the next post fails to sign in. Never delete the file while the handle is in use: Bluesky re-checks it and falls back to an invalid handle. Before changing the handle, check that the live site serves the file and not the app: `curl -s https://actuallyrelevant.news/.well-known/atproto-did` must print the DID alone (an HTML answer means the catch-all caught it, and the handle would show as invalid).

## Post Format

Each Bluesky post consists of:

1. **Editorial text** — LLM-generated hook drawing from the relevanceSummary (not a summary of the article) that names the story's main actor or one key number; this is the first thing readers see
2. **Metadata line** — `Issue | Emotion | found on Publisher | AI-generated` where Publisher links to the source article (facet on the last occurrence of the name above the closing hashtag line, so a feed named "Science" links in this line, never inside `#Science`; `publisherNameStart()` in `lib/bluesky.ts`); emotion is capitalized. Built by `buildMetaLine()` in `services/socialPostFormat.ts`, shared with Mastodon; the `AI-generated` segment is the post's AI label (`.context/ai-transparency.md`)
3. **Hashtag line** (since 2026-12-28) — the story's top-level topic's hashtag on a line of its own, from the site profile (each topic's optional `hashtags` in `shared/site-profile.json`, read by `services/socialHashtags.ts`; on this site Planet & Climate `#Climate`, Human Development `#GlobalDevelopment`, Science & Technology `#Science`, Existential Threats `#GlobalRisks`; a subtopic takes its parent's; no topic, or a topic without hashtags, no line). Bluesky's `RichText.detectFacets` turns each `#Tag` into a `app.bsky.richtext.facet#tag` facet at post time, so the post appears in the tag's feed and search. It sits below the metadata line so the AI label stays that line's last segment. Mastodon posts carry none on purpose (2026-12-28): mastodon.social's rule 1008 says accounts may not solely post AI-generated content, so the account's reach there is not widened.
4. **Link card embed** — rich preview of the Actually Relevant story page (`titleLabel: title`, summary)

Every post and reply sets `langs` to the site profile's language, `['en']` on this site (`postLangs()`, `lib/bluesky.ts`; `.context/site-profile.md`, "Language"), which Bluesky's language feeds and filters read.

**Sources in the metadata line** (owner's decision 2026-12-02): a researched story with 3+ sources (at least two outside ones, the cards' count) reads "found on Publisher + 4 sources", only while the blurb budget with it stays at least `MIN_BLURB_WITH_SOURCES` (150) graphemes (`fitSources`, `socialPostFormat.ts`); otherwise the line stays "found on Publisher". The publisher facet still links the name. **Timeline reply** (same decision): after publishing a post whose story is in a public ongoing story (`overviewOfStories`, none while overviews are off), a reply in the post's thread says "Part of an ongoing story. See the timeline: <url>" (`createReply`, `lib/bluesky.ts`; `timelineReplyText`), so the link costs the blurb nothing; no AI label of its own (no AI text: the ongoing story's AI title is left out). A failed reply is logged and never fails the post; the reply is not stored or counted in metrics.

Bluesky posts are limited to 300 graphemes. The LLM text max chars are calculated dynamically as `300 - metaLine - 1` (newline) `- hashtagLine` (its newline included). If the LLM overshoots, the text is trimmed with an ellipsis. A grapheme count safety check logs a warning if the assembled post exceeds 300. The text is assembled by `assemblePostText()` in the service layer and stored as the full draft text (editable by admin).

### Link Card Thumbnail

Bluesky does **not** auto-fetch og: metadata from URLs. The link card (title, description, thumbnail) is constructed at publish time in `publishPost()` (`server/src/services/bluesky.ts`). The thumbnail image is fetched, uploaded as a blob to Bluesky, and attached to the embed; if the fetch fails, the post goes out without a thumbnail.

**Thumbnail:** the story's own 1200x630 preview image, `GET /api/stories/:slug/og.png` on the API host (`storyOgImageUrl()` in `server/src/lib/storyPreviewUrls.ts`), the same image as the story page's `og:image`. It carries "AI-generated" in its pixels. A story without a slug falls back to the global `/images/og-image.png` (served from `client/public/images/`; `bluesky.test.ts` checks the file exists). See `.context/seo.md`, "Story link previews".

## Flows

### Manual: Single Story

1. Admin selects one published story on `/admin/stories`
2. Clicks "Post to Bluesky" in the bulk actions bar
3. `POST /api/admin/bluesky/posts/generate` calls LLM to generate draft text
4. `BlueskyDraftPanel` side panel opens with editable text, grapheme counter, and link preview
5. Admin can edit the text, then clicks "Post to Bluesky" to publish
6. `POST /api/admin/bluesky/posts/:id/publish` sends to Bluesky API

### Manual: Pick Best from Multiple

1. Admin selects multiple published stories
2. Clicks "Pick Best for Bluesky"
3. `POST /api/admin/bluesky/posts/pick-and-draft` uses the shared picker, `pickBestStoryForSocial(storyIds, 'bluesky')` (`services/socialMedia.ts`, the one Mastodon and the auto-post job use): it skips stories that already have a Bluesky post in any status (a Mastodon post does not count), refuses with 400 "All selected stories already have a Bluesky post" when none is left, takes a lone remaining story without an LLM call, and otherwise lets the LLM pick; then it generates draft text
4. Same review panel flow as single story, with additional "Selected from X stories" reasoning display

### Automated: Cron Job

The unified `social_auto_post` job handles auto-posting for all channels (see `.context/mastodon.md` for the shared flow). For Bluesky specifically:

1. Checks `BLUESKY_AUTO_POST_ENABLED` — skips if disabled
2. Generates Bluesky-specific post text for the picked story
3. Publishes with link card embed

### Weekly Posts: Newsletter Issues and Podcast Episodes

The `bluesky_weekly_post` job (`jobs/blueskyWeeklyPost.ts`, `services/blueskyWeekly.ts`; since 2026-12-28, **seeded disabled**, the owner switches it on in the Jobs page; enabling is refused while `BLUESKY_HANDLE`/`BLUESKY_APP_PASSWORD` are unset) runs Saturdays at 07:30 UTC, after the newsletter chain (04:00 UTC) and the podcast's 07:00 Berlin publish. It posts each newsletter issue (both editions) and each podcast episode published in the last `config.bluesky.weeklyPost.lookbackDays` (9) days, oldest first, issues before episodes; an older item is never posted, so switching it on does not post the archive. The window is two days longer than the weekly interval, so an item published just before a run that came late, was cut off or was skipped is still caught by the next one; the claim rows (below) keep the overlap from posting anything twice. "Run now" posts what is due at once.

- **The kill switch.** While `BLUESKY_AUTO_POST_ENABLED` is not `true`, the same variable that holds back the story posts of `social_auto_post`, a run reads and posts nothing and reports "Nothing posted: BLUESKY_AUTO_POST_ENABLED is off". So one variable stops every automatic Bluesky post; the job's enabled flag still decides whether the weekly posts run at all.

- **Bluesky only.** mastodon.social's rule 1008 says accounts may not solely post AI-generated content, and the account posts only AI-written text, so these posts do not go to Mastodon.
- **No model call.** The text is a template (`services/blueskyWeeklyText.ts`): an issue's post reads "This week's Actually Relevant newsletter:" (or "Actually Uplifting") and the headlines of its three most relevant stories as bullets, the same ranking and headlines as the archive's `topHeadlines`; an episode's reads "New episode of <show title>:" and the episode's title. Both end with a line holding the story posts' AI label, `SOCIAL_POST_AI_SEGMENT` ("AI-generated"), since headlines and episode titles are AI-written; an issue with no story headlines lists its title instead and carries no label (no AI text). The post stays within 300 graphemes: trailing headlines are dropped, then a lone one is shortened with an ellipsis; the label always stays.
- **Link card:** an issue's web edition `/newsletter/<slug>` (title: the issue title with its edition label; description: the headlines; thumbnail: `newsletter-issue.png`, the section image with the "AI" badge, or `newsletter.png` with no headlines), an episode's page `/podcast/<id>/transcript` (title, AI summary, `podcast.png`, which always carries the badge). No publisher link facet; `langs` as every post.
- **Once per item:** `bluesky_weekly_posts` (Prisma `BlueskyWeeklyPost`: `kind` newsletter | podcast, `item_id`, `status` draft | published | failed, `post_uri`, `post_cid`, `post_text`, `error`, `published_at`; unique on `kind` + `item_id`, no foreign key). A run claims the item with a `draft` row before it posts, so a second run or another process skips it. The post itself goes through `createPostAtMostOnce` (`lib/bluesky.ts`), which tries again only when the failure shows nothing was made (a 429, or no connection at all), never after a timeout, a reset or a 5xx that may follow an accepted post; the story posts' `createPost` retries those and so could post twice. A failed post is marked `failed` and never tried again (as a story post's); a timeout can mean it went out after all, so check the account before deleting its row (by hand) to let the next run post it again. A post that went out but whose row could not be updated is never marked `failed`: the row stays `draft`, which keeps it from being posted again, the URI and CID go to the error log ("weekly post went out to Bluesky, but its record could not be written") and the run's summary names them ("1 not recorded (…)"). Not resumable after an interruption (`interruptedRuns.test.ts`'s tripwire): a cut-off run leaves a `draft` row, and the item stays unposted until a person deletes that row.
- **The run** fails (job-failure notice) only when every post it tried failed; with at least one out it succeeds, the others logged and named in its summary ("Posted 1 item, 1 failed"; a post without its record counts as posted and is named too). Posts are `postDelayMs` apart. The rows are not shown in the admin's Bluesky page and get no metrics yet; the account's live feed there shows the posts as "Untracked".

### Metrics Polling

The `bluesky_update_metrics` job runs daily (default `0 3 * * *`, disabled by default):

1. Fetches all published BlueskyPosts from the last N days (`BLUESKY_METRICS_MAX_AGE_DAYS`, default 30)
2. Polls the Bluesky API for engagement counts (likes, reposts, replies, quotes)
3. Updates the database

Manual refresh is also available via the admin Bluesky page.

### Admin Feed View

The admin Bluesky page (`/admin/bluesky`) shows a merged view of the account's live Bluesky feed plus DB-tracked posts:

1. Fetches the account's author feed from the Bluesky API (cursor-based pagination)
2. Cross-references each post URI against `bluesky_posts` to identify tracked posts
3. Shows drafts/failed posts from DB at the top (first page only)
4. Filters: All, Tracked, Untracked, Draft, Failed (client-side filtering)
5. Tracked posts show a green "Tracked" badge and story title; untracked posts show "Untracked"

## Rate Limits

Bluesky uses a points-based system: 5,000 points/hour, 35,000 points/day. Posts cost 3 points each. At twice-daily auto-posting plus occasional manual posts, usage is negligible.

## Configuration

Story URLs in posts use the top-level `config.siteUrl` (`SITE_URL` env var, defaults to `https://actuallyrelevant.news`).

Channel-specific settings in `server/src/config.ts` under `config.bluesky`:

| Setting | Env Var | Default | Description |
|---------|---------|---------|-------------|
| `handle` | `BLUESKY_HANDLE` | `''` | Bluesky account handle |
| `appPassword` | `BLUESKY_APP_PASSWORD` | `''` | App-specific password |
| `serviceUrl` | `BLUESKY_SERVICE_URL` | `https://bsky.social` | AT Protocol service URL |
| `autoPost.enabled` | `BLUESKY_AUTO_POST_ENABLED` | `false` | Enable auto-post job; also the kill switch of the weekly posts |
| `metrics.maxAgeDays` | `BLUESKY_METRICS_MAX_AGE_DAYS` | `30` | Only poll metrics for recent posts |
| `postDelayMs` | `BLUESKY_POST_DELAY_MS` | `2000` | Delay between consecutive posts |
| `postModelTier` | — | `medium` | LLM model tier for post text generation |

Story picking has one tier for both channels, `config.socialAutoPost.pickModelTier` (`medium`). The auto-post lookback window is shared with Mastodon too: `config.socialAutoPost.lookbackHours` (`SOCIAL_LOOKBACK_HOURS`, falling back to `BLUESKY_LOOKBACK_HOURS`, default `25`; `.context/mastodon.md`).

## API Endpoints

All under `/api/admin/bluesky/` (require auth):

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/feed` | Merged API + DB feed (cursor-based, cross-referenced with DB) |
| `GET` | `/posts` | List posts (paginated, filterable by status) |
| `GET` | `/posts/:id` | Get single post with story details |
| `POST` | `/posts/generate` | Generate draft from a story |
| `POST` | `/posts/pick-and-draft` | Pick best from multiple stories + generate draft |
| `PUT` | `/posts/:id` | Update draft text |
| `POST` | `/posts/:id/publish` | Publish draft to Bluesky |
| `DELETE` | `/posts/:id` | Delete a post (draft or published; published posts are also removed from Bluesky) |
| `POST` | `/metrics/refresh` | Manually trigger metrics update |

## Database

`bluesky_weekly_posts` holds the weekly posts of issues and episodes ("Weekly Posts" above). `bluesky_posts` table (Prisma model `BlueskyPost`):

- `id` — UUID primary key
- `storyId` — FK to `stories`
- `postUri` — AT Protocol URI (unique, set after publish)
- `postCid` — Content hash from Bluesky
- `status` — `draft` | `published` | `failed`
- `postText` — The generated/edited post text
- `error` — Error message if publishing failed
- `publishedAt` — When posted to Bluesky
- `likeCount`, `repostCount`, `replyCount`, `quoteCount` — Engagement metrics
- `metricsUpdatedAt` — Last metrics poll timestamp

## LLM Prompts

Two prompts in `server/src/prompts/bluesky.ts`:

1. **`buildBlueskyPostPrompt`** — Generates a short editorial hook (not a summary). The LLM receives the story title, summary, and relevanceSummary as context, with instructions to write a "why you should care" angle that names the story's main actor (organization, country, person) or one key number, using only names, numbers and claims from the story (owner's decision, 2026-09-24: gpt-6-luna's hooks were often generic). Max chars are dynamically calculated based on remaining space after title and metadata lines. Output: `blueskyPostTextSchema` (editorial text). `eval:recalibrate --steps social-post` checks both platforms' drafts (`.context/model-eval.md`).

2. **`buildBlueskyPickBestPrompt`** — Picks the most engagement-worthy story from a set. Receives each candidate's summary and relevanceSummary (as "Why it matters") alongside metadata. Considers timeliness, emotional appeal, broad relevance, shareability, and uniqueness. Output: `blueskyPickBestSchema` (storyId + reasoning).

Both use the `medium` model tier (`config.bluesky.postModelTier` for the text; the shared picker's `config.socialAutoPost.pickModelTier` for the pick). The pick prompt serves both channels (`.context/mastodon.md`).

## File Locations

| File | Purpose |
|------|---------|
| `server/src/lib/bluesky.ts` | AT Protocol API client (auth, post creation, metrics) |
| `server/src/services/bluesky.ts` | Service layer (draft generation, publishing, metrics) |
| `server/src/schemas/bluesky.ts` | Zod schemas for LLM output and API validation |
| `server/src/prompts/bluesky.ts` | LLM prompt builders |
| `server/src/routes/admin/bluesky.ts` | Admin API routes: the shared `socialChannelRouter` (`routes/admin/socialChannel.ts`) with Bluesky's service and schemas |
| `server/src/jobs/socialAutoPost.ts` | Unified auto-post cron job for all channels |
| `server/src/jobs/blueskyUpdateMetrics.ts` | Metrics polling cron job handler |
| `server/src/jobs/blueskyWeeklyPost.ts`, `services/blueskyWeekly.ts`, `services/blueskyWeeklyText.ts` | The weekly posts of issues and episodes: the job, what is due and posting it once, the template text |
| `server/src/config.ts` | Configuration (bluesky section) |
| `server/prisma/schema.prisma` | BlueskyPost model |
| `client/src/components/admin/BlueskyDraftPanel.tsx` | Draft review side panel: Bluesky's limit, grapheme count and link preview on the shared `social/SocialDraftPanel.tsx` |
| `client/src/pages/admin/BlueskyPage.tsx` | Admin Bluesky overview page: Bluesky's API calls and item fields on the shared `components/admin/social/SocialChannelPage.tsx` (shared with Mastodon) |
| `client/src/components/admin/BulkActionsBar.tsx` | Bluesky action buttons |
