# Mastodon Integration

## Overview

Automated and manual posting of stories to Mastodon via the REST API. Stories can be posted manually from the admin stories page (single or bulk with LLM selection) or automatically via the unified `social_auto_post` cron job. Each post includes LLM-generated text, a metadata line, and a story URL (Mastodon auto-generates link previews from og: tags).

## Authentication

Uses **static access token** authentication (no OAuth flow). Credentials stored in environment variables:

- `MASTODON_URL` — Instance URL (e.g. `https://mastodon.social`)
- `MASTODON_TOKEN` — Access token generated in Mastodon settings (Development > New Application > access token)

The client (`server/src/lib/mastodon.ts`) creates a REST API client using the `masto` npm package. The client is lazily initialized as a singleton.

### How to Set Up

1. Go to your Mastodon instance settings > Development > New Application
2. Name: "Actually Relevant Bot" (or similar)
3. Required scopes: `read:statuses`, `write:statuses`
4. Save, then copy the **access token**
5. Set `MASTODON_URL` and `MASTODON_TOKEN` in your `.env`

## Post Format

Each Mastodon post consists of:

1. **Editorial text** — LLM-generated post that stands on its own (the preview card below it is the source article's, not our summary): what happened, naming the main actor or one key number, then why it matters
2. **Metadata line** — `Issue | Emotion | found on Publisher | AI-generated` (`buildMetaLine()` in `services/socialPostFormat.ts`, shared with Bluesky; the last segment is the AI label)
3. **Source URL** — Original article URL (appears first so Mastodon generates a link preview card from the original article's og: tags, giving readers context)
4. **Story URL** — Link to the Actually Relevant story page (secondary link, no card preview)
5. **Timeline line** (owner's decision 2026-12-02) — for a story in a public ongoing story when the draft is made, "Part of an ongoing story: <timeline url>", left out when it would leave the blurb under `MIN_BLURB_WITH_SOURCES` (150); no AI label of its own (the ongoing story's AI title is not in it)

The metadata line names a researched story's outside sources as Bluesky's does ("found on Publisher + 4 sources", 3+ sources, `fitSources`); the budget below subtracts the timeline line too.

Mastodon posts are limited to 500 characters (configurable via `MASTODON_CHAR_LIMIT`). The LLM text max chars are calculated dynamically as `charLimit - metaLine.length - sourceUrl.length - storyUrl.length - 3` (three newlines). If the LLM overshoots, the text is trimmed with an ellipsis. Unlike Bluesky, URLs are included in the post text (not as an external embed). The source URL appears first so Mastodon's auto-generated link preview card shows the original article's og:image, title, and description. Posts use `unlisted` visibility by default (configurable via `MASTODON_VISIBILITY`). Unlike Bluesky's, a Mastodon post gets no topic hashtag from code, and its visibility stays as it is: mastodon.social's rule 1008 says accounts may not solely post AI-generated content, so the account's reach there is not widened (2026-12-28; `.context/bluesky.md`, "Post Format").

## Author byline

`client/index.html` carries `<meta name="fediverse:creator" content="@actuallyrelevant@mastodon.social" />`, unmarked so Helmet never touches it, and story pages keep it because the backend reuses the same shell (`.context/seo.md`). Mastodon then shows "More from Actually Relevant" with a link to the account under the preview card of any shared site link that has a large preview image. Mastodon ignores the tag unless the account lists `actuallyrelevant.news` under Profile settings > "Author attribution" (an owner step, done once). The handle has to match `MASTODON_PROFILE_URL` in `client/src/config.ts`; `client/src/lib/seo.test.tsx` checks it.

## Shared Social Media Logic

To avoid duplicating story selection and post generation across channels, shared logic lives in `server/src/services/socialMedia.ts`:

- **`findAutoPostCandidates(lookbackHours, channels)`** — Finds published stories with no post, in any status, on at least one **enabled** channel (only the enabled channels' tables are queried). With both enabled, a story posted to Bluesky but not Mastodon is still a candidate; with only Bluesky enabled, it is not. Draft and failed posts count as posted because `generateDraft` refuses any story that already has a post on the channel. A candidate is a story with `status = published`, published within the lookback window, and non-null `title`, `summary` and `slug`.
- **`pickBestStoryForSocial(storyIds, channel?)`** — The one story picker, for both channels' pick-and-draft and the auto-post job; an LLM picker with the Bluesky pick-best prompt (criteria are universal: timeliness, emotional appeal, shareability). With `channel` (pick-and-draft), it first skips stories that already have a post on that channel in any status, since `generateDraft` would refuse them, and throws a 400 "All selected stories already have a <Channel> post" when none is left. Without it (the auto-post job) the candidates are used as given: `findAutoPostCandidates` filtered them across the enabled channels. A lone remaining story is returned without an LLM call; an id the model invents falls back to the first remaining story.

The unified `social_auto_post` job (`server/src/jobs/socialAutoPost.ts`) uses a channel adapter pattern: it finds candidates once, picks a best story once, then iterates over enabled channels to generate and publish posts. Each channel has its own text generation (different constraints) and publishing logic.

A channel counts as enabled only when its `autoPost.enabled` flag is on **and** its credentials are configured (`isBlueskyConfigured()` / `isMastodonConfigured()` in `server/src/lib/`). With no enabled channel the job does nothing. After the single pick, the job drafts and posts only on the enabled channels that have no post for that story in any status. On a channel that already has one, it skips the story instead of failing.

### Metadata Line

`buildMetaLine()` (`services/socialPostFormat.ts`) joins `Issue | Emotion | found on Publisher | AI-generated` with ` | ` and leaves out any segment that is missing. Issue is the story's effective issue (`story.issue ?? story.feed.issue`). Emotion is the capitalized emotion tag. Publisher is the feed title. `AI-generated` is always the last segment. It is the post's own AI label (AI Act Art. 50(4)), because someone reading a single post never sees the account bio.

### Post Lifecycle and Duplicate Prevention

Each post table (`bluesky_posts`, `mastodon_posts`) holds at most one post per story, so a story gets one post per channel. This is enforced by a unique constraint on `storyId`. `generateDraft` checks first and throws "Story already has a {Channel} post", which the routes turn into a friendlier error. Posts go `draft` → `published` (sets `publishedAt`) or `draft` → `failed` (sets `error`). The auto-post job publishes straight after drafting. In the manual flow the admin edits the draft and then publishes it. Editing and publishing are allowed only on a `draft` ("Can only edit/publish draft posts"). Delete works in any status. To retry a failed post, the admin deletes it and generates a new draft.

## Flows

### Manual: Single Story

1. Admin selects one published story on `/admin/stories`
2. Clicks "Post to Mastodon" in the bulk actions bar
3. `POST /api/admin/mastodon/posts/generate` calls LLM to generate draft text
4. `MastodonDraftPanel` side panel opens with editable text, character counter, and posting info
5. Admin can edit the text, then clicks "Post to Mastodon" to publish
6. `POST /api/admin/mastodon/posts/:id/publish` sends to Mastodon API

### Manual: Pick Best from Multiple

1. Admin selects multiple published stories
2. Clicks "Pick Best for Mastodon"
3. `POST /api/admin/mastodon/posts/pick-and-draft` picks with `pickBestStoryForSocial(storyIds, 'mastodon')`, which skips stories that already have a Mastodon post (Bluesky posts do not count), then generates draft text. Before 2026-10-25 it did not skip them, so it could pick an already-posted story and fail in `generateDraft`
4. Same review panel flow as single story, with additional pick reasoning display

### Automated: Unified Social Auto-Post

The weekly posts of newsletter issues and podcast episodes (`bluesky_weekly_post`, `.context/bluesky.md`, "Weekly Posts") go to Bluesky only, for the reason under "Post Format" (mastodon.social's rule 1008).

The `social_auto_post` job replaces per-channel auto-post jobs:

1. Finds stories published in the last N hours (`SOCIAL_LOOKBACK_HOURS`, default 25)
2. Excludes stories posted to ALL enabled channels
3. Uses LLM to pick the best candidate (one pick for all channels)
4. For each enabled channel: generates platform-specific text and publishes
5. Continues to next channel on failure (one channel failing doesn't block others). When every channel it tried failed, the run fails, naming each channel's error, so the scheduler's job-failure alert fires; a run where at least one channel posted succeeds, with the other channels' errors logged. A channel skipped because it already has the story is not counted as a try.

### Metrics Polling

The `mastodon_update_metrics` job runs on schedule:

1. Fetches all published MastodonPosts from the last N days (`MASTODON_METRICS_MAX_AGE_DAYS`, default 30)
2. Polls the Mastodon API for engagement counts (favourites, boosts, replies)
3. Updates the database

Manual refresh is also available via the admin Mastodon page.

### Admin Feed View

The admin Mastodon page (`/admin/mastodon`) shows a merged view of the account's live Mastodon feed plus DB-tracked posts:

1. Fetches the account's statuses from the Mastodon API (ID-based pagination using `maxId`)
2. Cross-references each status ID against `mastodon_posts` to identify tracked posts
3. Shows drafts/failed posts from DB at the top (first page only)
4. Filters: All, Tracked, Untracked, Draft, Failed (client-side filtering)
5. Tracked posts show a green "Tracked" badge and story title; untracked posts show "Untracked"

## Configuration

Story URLs in posts use the top-level `config.siteUrl` (`SITE_URL` env var, defaults to `https://actuallyrelevant.news`).

All settings in `server/src/config.ts`:

### Mastodon-specific (`config.mastodon`)

| Setting | Env Var | Default | Description |
|---------|---------|---------|-------------|
| `instanceUrl` | `MASTODON_URL` | `''` | Mastodon instance URL |
| `accessToken` | `MASTODON_TOKEN` | `''` | Static access token |
| `autoPost.enabled` | `MASTODON_AUTO_POST_ENABLED` | `false` | Enable in unified auto-post job |
| `metrics.maxAgeDays` | `MASTODON_METRICS_MAX_AGE_DAYS` | `30` | Only poll metrics for recent posts |
| `postDelayMs` | `MASTODON_POST_DELAY_MS` | `2000` | Delay between consecutive posts |
| `postModelTier` | — | `medium` | LLM model tier for post text generation |
| `visibility` | `MASTODON_VISIBILITY` | `unlisted` | Post visibility (`public`, `unlisted`, `private`) |
| `charLimit` | `MASTODON_CHAR_LIMIT` | `500` | Character limit per post |

### Shared (`config.socialAutoPost`)

| Setting | Env Var | Default | Description |
|---------|---------|---------|-------------|
| `lookbackHours` | `SOCIAL_LOOKBACK_HOURS` | `25` | Hours to look back for auto-post candidates |
| `pickModelTier` | — | `medium` | LLM model tier for story picking, on both channels (manual and auto-post) |

## API Endpoints

All under `/api/admin/mastodon/` (require auth):

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/feed` | Merged API + DB feed (maxId-based, cross-referenced with DB) |
| `GET` | `/posts` | List posts (paginated, filterable by status) |
| `GET` | `/posts/:id` | Get single post with story details |
| `POST` | `/posts/generate` | Generate draft from a story |
| `POST` | `/posts/pick-and-draft` | Pick best from multiple stories + generate draft |
| `PUT` | `/posts/:id` | Update draft text |
| `POST` | `/posts/:id/publish` | Publish draft to Mastodon |
| `DELETE` | `/posts/:id` | Delete a post (draft or published; published posts are also removed from Mastodon) |
| `POST` | `/metrics/refresh` | Manually trigger metrics update |

## Database

`mastodon_posts` table (Prisma model `MastodonPost`):

- `id` — UUID primary key
- `storyId` — FK to `stories`
- `statusId` — Mastodon status ID (unique, set after publish)
- `statusUrl` — URL to the post on the Mastodon instance
- `status` — `draft` | `published` | `failed`
- `postText` — The generated/edited post text
- `error` — Error message if publishing failed
- `publishedAt` — When posted to Mastodon
- `favouriteCount`, `boostCount`, `replyCount` — Engagement metrics
- `metricsUpdatedAt` — Last metrics poll timestamp

## LLM Prompts

One prompt in `server/src/prompts/mastodon.ts`:

**`buildMastodonPostPrompt`** — Generates a short editorial post for Mastodon. Unlike Bluesky's hook, it must stand on its own, because Mastodon's preview card shows the source article's og: data rather than our summary: it says what happened and who it is about, names the main actor or one key number, and uses only names, numbers and claims from the story (owner's decision, 2026-09-24). It allows hashtags and targets Mastodon's higher character limit. The LLM receives the story title, summary, and relevanceSummary. Max chars are dynamically calculated based on remaining space. Output: `mastodonPostTextSchema` (editorial text).

Story picking uses `pickBestStoryForSocial()` from the shared service, as Bluesky does, which uses the Bluesky pick-best prompt (criteria are universal).

## File Locations

| File | Purpose |
|------|---------|
| `server/src/lib/mastodon.ts` | Mastodon REST API client (status CRUD, metrics) |
| `server/src/services/mastodon.ts` | Service layer (draft generation, publishing, metrics, feed) |
| `server/src/services/socialMedia.ts` | Shared social media logic (candidate finding, story picking) |
| `server/src/services/socialPostFormat.ts` | Shared metadata line (`buildMetaLine`), including the `AI-generated` label |
| `server/src/services/socialBotProfile.ts` | Bot bio and bot-flag updates for both accounts, applied only by `scripts/set-social-bot-profile.ts` (owner-run; see `.context/ai-transparency.md` §7) |
| `server/src/schemas/mastodon.ts` | Zod schemas for LLM output and API validation |
| `server/src/prompts/mastodon.ts` | LLM prompt builder for post text |
| `server/src/routes/admin/mastodon.ts` | Admin API routes: the shared `socialChannelRouter` (`routes/admin/socialChannel.ts`) with Mastodon's service and schemas |
| `server/src/jobs/socialAutoPost.ts` | Unified auto-post cron job handler |
| `server/src/jobs/mastodonUpdateMetrics.ts` | Metrics polling cron job handler |
| `server/src/config.ts` | Configuration (mastodon + socialAutoPost sections) |
| `server/prisma/schema.prisma` | MastodonPost model |
| `client/src/components/admin/MastodonDraftPanel.tsx` | Draft review side panel: Mastodon's limit, character count and posting info on the shared `social/SocialDraftPanel.tsx` |
| `client/src/pages/admin/MastodonPage.tsx` | Admin Mastodon overview page: Mastodon's API calls and item fields on the shared `components/admin/social/SocialChannelPage.tsx` (shared with Bluesky) |
| `client/src/components/admin/BulkActionsBar.tsx` | Mastodon action buttons |
