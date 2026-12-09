---
status: approved
type: feature
complexity: complex
---

# Owner push: catalog templates, priority-based levels, daily bundle and good-news pings

Brings the ntfy owner push (ADR-0089, `.context/admin-notices.md`, "Push") in line with the owner's revised `add-ntfy` skill (`/root/.claude/skills/add-ntfy/SKILL.md`, the spec). Handbook plan header and decision stubs are left out: `ashoka-engineering:plan-decisions` was not loaded when this plan was written. Decisions are recorded in `## Approach`, made by the planner (Claude) and awaiting the owner's review.

## Problem

A push today carries the notice's own title and message: runtime text such as a story title (reader feedback), job error text, an AI-written overview title. The skill now forbids any text that is not a fixed catalog template. Levels follow severity: critical at 5, warning at 4, info off. The skill wants every kind on, most at 1–2, nothing at 5 on a side project, and a daily bundle for routine kinds. Reader feedback and newsletter registrations ping on every event. The skill wants the first 10, then milestones, then the bundle. The cap exempts by severity instead of priority, the pause goes out at 4, and the client retries a 429.

## Approach

The owner approved this plan on 2026-12-09 ("Follow the new skill") with one change: "Weekly digests are enough." Section 6's daily bundle, republished hourly, became a weekly digest: one notification per ended ISO week (UTC, Monday to Sunday) published once by `publish_push_digest` on Monday at 08:00 Berlin time, counted on its own week ledger (`notice_push_weeks`, `services/noticePushWeeks.ts`, `services/noticePushDigest.ts`) rather than on `notice_push_days`. Section 6 below is the plan as approved before that change; `.context/admin-notices.md` ("The weekly digest") and ADR-0090 describe what was built.

### What stays

- `notify()` and its contract stay. So do recording (the stored notice keeps its full title and message, and the in-admin list is unchanged), the webhook, the noise rule (`claimNoticePush`/`releaseNoticePush`), the day ledger with its per-kind caps, the crash deadline, the settings fallback copy, the test push and the env vars.

### 1. Push text only from catalog templates (`lib/noticeKinds.ts`)

- Each catalog entry gains `push`, a function from a typed **fill** to `{ title, message }`. A fill holds only:
  - numbers (counts, thresholds, whole-USD levels);
  - `name`, a member of a code-defined union of literals: `JobName` (new server list, below), `NewsletterEdition`/`PodcastEdition` (Prisma enums), `FeedbackCategory`, and the spend scope's `'all' | 'editor_research'`;
  - for the good-news kinds, `who: 'reader' | 'staff'` (section 5).
- Define the entries through a generic identity helper, `pushTemplate<F extends PushFillShape>(fn: (fill: F) => PushText)`. The constraint (values `number | PushName | undefined`) makes a `string`-typed fill fail the typecheck. That constraint is the skill's "type the push accepts".
- `NoticeInput` becomes a union over kinds. Each member carries `kind: K` and `pushFill: PushFillOf<K>`, or no `pushFill` for kinds whose template takes none. A caller that names a kind must then give that kind's fill, and the typecheck enforces it.
- The push is built only as `NOTICE_KINDS[kind].push(input.pushFill)`. `input.title`/`input.message` never reach `publishNtfy` or the bundle.
- **`name` is the bundle's split key.** Labels for names come from one `pushNameLabel(name)` in the catalog module:
  - jobs: `jobDisplayName`;
  - editions: "Actually Relevant" / "Actually Uplifting";
  - feedback categories: the labels now private in `routes/public/feedback.ts`, moved to `schemas/feedback.ts` as `FEEDBACK_CATEGORY_LABELS` and imported by both;
  - spend scopes: a `spendScopeName` moved from `services/spending.ts` to `jobs/jobDisplayName.ts`.
- **A server-side job-name list.** The server does not import `shared/` (`jobs/handlers.ts`, line 93), so new `jobs/jobNames.ts` holds `JOB_NAMES` (`as const`, in pipeline order), `type JobName` and `isJobName`. `JOB_PIPELINE_ORDER` in `handlers.ts` becomes `JOB_NAMES`, so one list keeps serving the catch-up order. The `jobRegistry.test.ts` check that it matches the handlers keeps both honest.
- `jobFailureNotice(jobName: string, …)` fills `name` only when `isJobName(jobName)`. Otherwise the template reads "Job failed" without a name. The scheduler's own notices (`'scheduler'`) use the `scheduler_*` kinds, which take no name; build them without spreading the job fill if the union type objects.
- **An unknown kind** (reachable only through a cast) now pushes nothing, with a warning. Without a template, nothing is safe to send. This replaces "by its severity's default".
- The catalog drops `severity`, `SEVERITY_DEFAULTS` and `severityDefault`. The stored notice keeps its own severity.

### 2. Per-kind defaults: priority, delivery, public, good news

- Each entry carries:
  - `priority` (1–5);
  - `delivery` (`'now' | 'bundled'`);
  - `public?: true`, meaning the public can trigger it;
  - `goodNews?: { earlyPings: 10 }`.
- `enabled` is always true by default. `kindDefault` returns `{ enabled: true, priority, delivery }`.

Defaults (side project, so nothing at 5 or 4). "Bundled at 2" applies the skill's rule that a priority-2 kind which may fire more than a few times a day defaults to the bundle. The push wording below is the proposal; the implementer may polish it, within the fill.

| Kind | P | Delivery | Public | Fill | Push title / message |
|---|---|---|---|---|---|
| `process_crash` | 3 | now | | – | "Server process crashed" / "Render restarts it. Details on the Jobs page." |
| `scheduler_start_failed` | 3 | now | | – | "Scheduler could not start" / "No job runs until it starts; it keeps retrying." |
| `plunk_complaint` | 3 | now | | – | "Spam complaint" / "One more can get the Plunk project disabled." |
| `job_failed` | 2 | now | | `name?: JobName` | "Job failed: {job}" / "Its error is on the admin page." |
| `job_interrupted` | 2 | now | | `name?: JobName` | "Job interrupted: {job}" |
| `step_failing` | 2 | now | | `name: JobName, failed, of` | "Step failing: {job}" / "{failed} of {of} failed in the last run." |
| `spend_warning` | 2 | now | | `name: scope, state: 'pace'\|'passed', levelUsd` | "{scope} passed ${level} this month" / "… on pace to pass …" |
| `chain_review_waiting` | 2 | now | | `name: JobName` (the chain) | "Chain waits for review: {chain}" |
| `overview_frozen` | 2 | now | | – | "Ongoing story frozen" (no title: AI-written text) |
| `research_update_failed` | 2 | bundled | | – | "Research update failed" (one per story; several a run) |
| `newsletter_not_sent` | 2 | now | | `name: edition` | "Issue not sent: {edition}" |
| `newsletter_no_stories` | 2 | now | | – | "No stories for this week's issue" |
| `podcast_ready`, `podcast_waiting`, `podcast_missed_week` | 2 | now | | `name: edition` | "Episode ready / waiting for you / missed week: {show}" |
| `podcast_config_incomplete` | 2 | now | | – | fixed |
| `signup_cap`, `signup_queue_stalled` | 2 | now | yes | count waiting where the caller has it | fixed |
| `signup_queue_expired`, `signup_queue_refused` | 2 | now | | `count` | fixed |
| `signup_returning_check_failed`, `signup_confirm_plunk_failed`, `edition_switch_link_broken` | 2 | now | yes | – | fixed |
| `plunk_bounce` | 2 | bundled | | – | "Permanent bounce" (each is its own insert-only key; a send can bring several) |
| `newsletter_sent`, `newsletter_already_sent` | 1 | bundled | | `name: edition` | fixed |
| `podcast_published` | 1 | bundled | | `name: edition` | fixed |
| `newsletter_uplifting_no_stories`, `podcast_short_week`, `cleanup_result`, `overview_recentered`, `scheduler_recovered` | 1 | bundled | | – | fixed |
| `newsletter_signup` | 1 | bundled | yes | `name: edition, who`; good news, 10 early pings | "Newsletter registration" |
| `reader_feedback` | 1 | bundled | yes | `name: FeedbackCategory, who`; good news, 10 early pings | "Reader feedback: {category}" |

- **Public set** (a decision; the caller named only the last two). The skill says "Kinds the public can trigger stay at 2 or lower", and these are raised by a public request: a signup, a confirm, a footer link, the feedback form. The four signup kinds and the edition link carry dedupe keys, so the noise rule already bounds them. They get no kind cap of their own. `kindDailyCaps` stays `reader_feedback` 10, `newsletter_signup` 20.
- **Bundled at 2** for `research_update_failed` and `plunk_bounce`, departing from the caller's "now". Both are keyed per story or per bounce, so neither is bounded by one key's noise rule, and both can come several to a run. The owner can switch either to "now".

### 3. Settings: delivery switch and two refusals (`services/noticePushSettings.ts`, route, page)

- **`PushSetting` gains `delivery`.** New nullable column `notice_push_settings.delivery` (CHECK `now`/`bundled`), where null means the kind's default.
- **Existing override rows are kept, the owner's choices.** Two clamps apply when a row merges, in `overrideSetting`:
  - a public kind's priority is capped at 2;
  - a priority above 2 forces delivery `now`.
- Alternative rejected: deleting the rows in the migration, which would throw away settings the owner made.
- **`updatePushSetting` refuses, with `BadRequestError` (400):**
  - a priority above 2 for a public kind;
  - `bundled` with a priority above 2.
- The route's zod schema adds `delivery`.
- `KindPushSetting` drops `severity` and adds:
  - `delivery`;
  - `maxPriority` (2 for public kinds, else 5);
  - `goodNews` (boolean).
- **The page** gets a third control per kind, a "Now / Daily bundle" select:
  - priority options above `maxPriority` are disabled;
  - "Daily bundle" is disabled while the priority is above 2, and priorities above 2 are disabled while bundled.
  - The server stays the guard. A 400 shows the existing error toast.
  - A good-news kind's description says its first 10 and milestones push at 2 whatever the picker says.

### 4. The decision (`services/noticePush.ts`, `decide`)

```
setting = settingFor(kind)                       // unknown kind → null, nothing
if good news and who === 'staff' → nothing (no ping, no bundle count)
if good news: reached = claimGoodNews(kind, now)  // runs while the kind is off too (section 5)
if !setting.enabled → nothing
if reached:                                       // early ping or milestone, always now at 2
  slot = takePushSlot(now, { exempt: false, kind })   // counts toward the kind's own cap
  slot → publish the ping (tag tada); else addToBundle(kind, name, setting.priority) and the pause rule
if setting.delivery === 'bundled' → addToBundle(kind, name, setting.priority); nothing now
claim (noise rule), as today
slot = takePushSlot(now, { exempt: setting.priority >= 3, kind })
refused → release the claim; claimPushPause → PAUSED (priority 2); else nothing
```

- **Bundled items skip the claim.** The bundle counts occurrences, and the noise rule exists for one-by-one pushes.
- **The cap exemption moves to `exempt` (priority ≥ 3).** It replaces `critical` in `SlotRequest`, the SQL and the memory fallback. An exempt push still counts toward `sent`, and as now it never reaches the pause path.
- **The pause message** goes out at priority 2. Its text: "…those at priority 3 and above still push…". A push turned away by its kind's cap alone still sends no pause (`claimPushPause` already checks `sent >= dailyCap`).
- **The crash fallback (`pushWithoutDatabase`)** returns null for a kind whose last-read delivery is `bundled`. Good-news thresholds cannot be claimed while the database is down, so a good-news kind follows its setting, which is bundled by default and so publishes nothing.
- A failed publish still releases nothing and records the failure, and is never retried. That covers a lost milestone.

### 5. Good news (new `services/noticeGoodNews.ts`)

- New table `notice_push_milestones (kind TEXT, reached INT, reached_at TIMESTAMP(3) DEFAULT now(), PRIMARY KEY (kind, reached))`.
- **The real total, per kind**, comes from the data, not from a counter:
  - `newsletter_signup`: confirmed `pending_subscriptions`, distinct `lower(email)`, excluding addresses that match a `users.email` (case-insensitive);
  - `reader_feedback`: `feedback` rows, excluding those whose `email` matches a `users.email`.
- **What "real users only" can cover.** Accounts in `users` (the owner's admin account, editors, viewers) are the only test identities the app can recognize. Anonymous feedback from the owner, or a signup from an address with no account, cannot be told apart, and the ADR and docs say so.
- **The event's own `who`.** The caller (`feedback.ts`, `subscribe.ts`) sets `who` through `isStaffEmail(email)`, exported here. A staff event is not counted in the bundle either.
- **Thresholds:** `1..earlyPings` together with 25, 50, 100, 250, 500, 1,000, 2,500, 5,000, … (the 1-2.5-5 ladder ×10, generated).
- **`claimGoodNews(kind, now)`** runs in one transaction:
  1. **Lazy baseline:** when the kind has no rows yet, insert every threshold below the current total `T`. The first event after this deploy therefore never fires a milestone crossed long ago, such as "100 registrations" at 140, and a new site still pings #1.
  2. **Claim:** `INSERT … SELECT unnest(thresholds ≤ T) ON CONFLICT DO NOTHING RETURNING reached`.
  3. The largest value returned is the result. If it is no more than `earlyPings`, the push is an early ping ("Newsletter registration #3"); otherwise a milestone ("100 newsletter registrations").
- **Once only.** The unique key makes two processes crossing a threshold together fire it once. A threshold skipped in a race (two events both counting 4) is claimed with the next one, and only the largest pings. The skill accepts that loss, as it accepts a lost milestone.
- **"Same transaction as the push decision."** The insert … RETURNING is the decision: whoever inserts the row pushes. The slot is taken after it, and a refused slot sends the event to the bundle. This plan does not wrap the slot in the same transaction, because the ledger's slot is already one atomic statement and a refused milestone must still stay recorded.
- **The repeat key.** The skill's "repeat key kind+number" is met by these unique rows. The good-news notices have no dedupe key, so each is a new row and the noise rule can never hold one back.
- **Claimed while the kind is off.** Re-enabling a kind later must not fire a stale milestone. Each event costs one count query and one insert, which is fine at this volume.
- Exports: `claimGoodNews`, `isStaffEmail`, `GOOD_NEWS_THRESHOLDS` (for tests).

### 6. The daily bundle (`noticePushDays.ts` ledger columns, new `services/noticePushBundle.ts`, new job)

- **Storage, on the day ledger.** New columns on `notice_push_days`:
  - `bundle` JSONB `{ "<kind>": { "<name or ''>": count } }`;
  - `bundle_priority` INT default 0;
  - `bundle_changed_at` and `bundle_published_at` (TIMESTAMP(3), null).
- It reuses the row creation and the 30-day prune. Alternative rejected: counting `admin_notices` rows, which do not store the kind and fold repeats into one row.
- **`noticePushDays.ts`** (same table, same responsibility) gains three functions:
  - `addToBundle(now, kind, name, priority)`: one upsert-and-update that raises the count, sets `GREATEST` priority and stamps `changed_at` on the database clock. It never throws, so an item added while the database is down is lost, as the skill allows.
  - `claimBundlePublish(day)`: one conditional `UPDATE … SET bundle_published_at = now WHERE changed_at > COALESCE(published_at, '-infinity')`, returning the bundle, the priority and the claimed and previous marks (the self-join pattern of `claimNoticePush`).
  - `releaseBundlePublish(claim)`: puts the old mark back only while the row still holds the claimed one.
- **`noticePushBundle.ts`**, responsibility: compose and publish the day's bundle. Export: `publishPushBundle(now)`.
  - It runs for today and yesterday, so items from the last hour of a UTC day still go out after midnight under their own date.
  - Per day with a pending claim, it takes a slot (`takePushSlot(now, { exempt: false, kind: 'bundle' })`), so each republish counts toward the cap.
  - Refused: release the claim, then the pause rule. Otherwise publish:
    - title "Today's notices (UTC <date>)";
    - one line per kind, "<catalog label>: N", plus "(<name label> n, …)" where the kind has names, in catalog order;
    - priority = `bundle_priority`;
    - click `/admin/notices`;
    - `sequence_id` `actually-relevant-<YYYY-MM-DD>`.
  - It does nothing without a topic, and reports its result with `reportRunResult`.
- **The scheduler job** `publish_push_bundle`, `50 * * * *`, seeded **enabled**, does the hourly tick:
  - migration row `ON CONFLICT DO NOTHING`;
  - `seed-jobs.ts`;
  - `JOB_HANDLERS` as `() => publishPushBundle().then(() => {})`;
  - `JOB_NAMES`, the shared `JobName`, and the client's `JOB_DISPLAY_NAMES` and `JOB_PIPELINE_ORDER`;
  - a note in `jobNotes.ts`.
- With the hour field `*`, the job is never overdue at boot. It is not resumable, so a cut-off run alerts as `job_interrupted` at 2, which is acceptable for an hourly job.
- Alternatives rejected: a bare `setInterval`, which runs once per process with no lease; riding on `poll_plunk_activity`, which couples two concerns.

### 7. ntfy client (`lib/ntfy.ts`)

- **`NtfyPush`:** `{ title, message, priority, link?, goodNews?, sequenceId? }`, with severity dropped.
- **Tags by priority:** `rotating_light` at 4–5, `warning` at 3, `information_source` at 1–2, and `tada` when `goodNews`.
- **Byte limits:** title cut to 1,024 bytes (`cutToBytes`), message to 4,096 bytes.
- **`sequence_id`** is sent only when given, which is only by the bundle.
- **Retry once** only on a timeout, a dropped connection or a 5xx: `withRetry(…, { retries: 1, retryOn: err => responseStatus(err) === undefined ? isRetryableError(err) : responseStatus(err)! >= 500 })`. A 429 or any other 4xx is never retried.

### Behavior changes to flag to the owner

- **Push text.** Every push now says only its catalog template: no story or overview titles, job errors or notice messages. The admin list keeps the full text.
- **Every kind is on.** Info kinds now push in the daily bundle at 1, nothing pushes at 4 or 5, and only a crash, a scheduler that cannot start and a spam complaint make a sound (3).
- **Reader feedback and newsletter registrations no longer ping each event.** That reverses the #110 request. The first 10 ping, then milestones, then the bundle.
- **The pause message** is silent (2). The cap exempts priority ≥ 3 instead of critical.
- **A 429 is no longer retried.**
- **Kept overrides** are clamped for the public kinds and for bundled delivery.
- **New hourly job** `publish_push_bundle`, on at deploy.

### Docs

- **`.context/admin-notices.md`.** Rewrite "Push":
  - configuration: the Supporter account until 2027-12-12, with an unreserved, unguessable topic;
  - order of a push;
  - payload: templates, tags, sequence id, no 429 retry;
  - the kind catalog and defaults table: priority, delivery, public;
  - settings and refusals;
  - the cap and pause;
  - good news;
  - the bundle;
  - no personal data: by construction now;
  - troubleshooting "No push";
  - key files.

  Also correct the table rows that describe what the feedback and registration pushes carry.
- **`.context/subscription.md`** line 98: the registration ping's new pattern.
- **`.context/scheduler.md`:** Registered Jobs row for `publish_push_bundle`.
- **`.context/deployment.md`** "Owner push (ntfy)" and its variable table: Supporter account, unreserved topic.
- **`server/env.example`, `render.yaml` comment, `config.ts` comment:** "free plan" becomes Supporter, topic still unguessable.
- **New `.context/decisions/0090-ntfy-push-templates-bundle-good-news.md`** in the repository's ADR format (the `adr` skill is not loaded; ADR-0089's frontmatter as the model). It amends ADR-0089 on:
  - content by template;
  - defaults by priority;
  - exemption at ≥ 3;
  - the pause at 2;
  - the bundle;
  - good news;
  - the public set;
  - the clamps;
  - the Supporter account;
  - the outage ceiling (workers × cap).

  Add its index line in `.context/decisions.md`, and append " — amended 2026-12-09 by ADR-0090: …" to ADR-0089's index line; ADR-0089's file stays unchanged.
- **`.context/ai-transparency.md`** is unaffected: no AI feature changes.

## Changes

| File | Change |
|------|--------|
| `server/src/jobs/jobNames.ts` (new) | `JOB_NAMES` (pipeline order, `as const`), `JobName`, `isJobName` |
| `server/src/jobs/handlers.ts` | `JOB_PIPELINE_ORDER = JOB_NAMES`; add `publish_push_bundle` handler |
| `server/src/jobs/jobDisplayName.ts` | Add `spendScopeName` (moved from `spending.ts`) |
| `server/src/schemas/feedback.ts` | Add `FEEDBACK_CATEGORY_LABELS` (moved from `routes/public/feedback.ts`) |
| `server/src/lib/noticeKinds.ts` | Entries: drop `severity`, add `push` template, `priority`, `delivery`, `public`, `goodNews`; `pushTemplate`, `PushName`, `pushNameLabel`, `PushFillOf`; `kindDefault` from the entry; remove severity defaults |
| `server/src/services/adminNotices.ts` | `NoticeInput` becomes the per-kind union with `pushFill` (type only; recording unchanged) |
| `server/src/lib/notify.ts` | `jobFailureNotice` fills `name` via `isJobName` |
| every `notify()` caller (the ~30 sites listed in `admin-notices.md`'s table) | Pass the kind's `pushFill` (name/counts they already hold); `feedback.ts` and `subscribe.ts` also `who` via `isStaffEmail` |
| `server/src/routes/public/feedback.ts` | Use the moved labels; fill `{ name: category, who }` |
| `server/src/services/subscribe.ts` | `newSubscriberNotice(edition, who)` with fill |
| `server/src/services/spending.ts` | Fill `{ name, state, levelUsd }`; use `spendScopeName` |
| `server/src/services/noticePush.ts` | `decide` as in Approach 4: templates, unknown kind = nothing, good-news branch, bundled branch, `exempt` by priority, pause at 2, bundled kinds excluded from the deadline fallback |
| `server/src/services/noticePushDays.ts` | `SlotRequest.exempt` replaces `critical` (SQL and memory); `addToBundle`, `claimBundlePublish`, `releaseBundlePublish` |
| `server/src/services/noticePushSettings.ts` | `delivery` in reads, writes, cache and merge; clamps; refusals in `updatePushSetting`; `maxPriority`, `goodNews` in `KindPushSetting` |
| `server/src/services/noticeGoodNews.ts` (new) | *Responsibility:* real-user totals of good-news kinds and their once-only threshold claims. *Exports:* `claimGoodNews`, `isStaffEmail`, `GOOD_NEWS_THRESHOLDS` |
| `server/src/services/noticePushBundle.ts` (new) | *Responsibility:* compose and publish the day's bundle on the hourly tick. *Exports:* `publishPushBundle` |
| `server/src/lib/ntfy.ts` | `NtfyPush` without severity; tags by priority / `tada`; title cut 1 KB; `sequence_id`; retry only timeout/network/5xx |
| `server/src/routes/admin/noticePush.ts` | `delivery` in the PUT schema |
| `server/src/config.ts` | `maxTitleBytes: 1024`; comments (Supporter, exemption by priority) |
| `server/prisma/schema.prisma` + one migration (`db:migrate:create`, stray `DROP INDEX` removed) | `notice_push_settings.delivery`; `notice_push_days.bundle*` columns; `notice_push_milestones`; `job_runs` row `publish_push_bundle` `50 * * * *` enabled `ON CONFLICT DO NOTHING`. Nothing destructive |
| `server/src/scripts/seed-jobs.ts`, `server/src/jobs/jobNotes.ts` | The new job's row and note |
| `shared/types/index.ts` | `JobName` gains `publish_push_bundle` |
| `client/src/lib/constants.ts` | `JOB_DISPLAY_NAMES`, `JOB_PIPELINE_ORDER` |
| `client/src/lib/admin-api.ts`, `client/src/hooks/useNoticePush.ts` | `delivery`, `maxPriority`, `goodNews` on `NoticePushKind`; PUT body |
| `client/src/pages/admin/NoticePushPage.tsx` | Delivery select; disabled options per the refusals |
| `.context/admin-notices.md`, `subscription.md`, `scheduler.md`, `deployment.md`, `decisions.md`, `decisions/0090-….md`; `server/env.example`; `render.yaml` (comment only) | As in Docs |

`noticePush.ts` grows by the good-news and bundle branches of the one decision it already owns. That fits its responsibility. Composing the bundle text and the job tick is a separate reason to change, so it gets its own module, as do the good-news totals, which read subscriber and feedback tables the push code has never touched.

## Tests

Each test of the skill's step 7 must be shown to fail with its guard removed (break it once, see red, restore).

- **Every non-admin role is refused** on every settings route (`routes/admin/noticePush.test.ts`). Extend "refuses editors on every route" to viewers and no session, and add the PUT with `delivery`.
- **Topic and token never appear in a response or a log line.** Keep the GET test. In `noticePush.test.ts`, on a failed publish, add an assertion that no logger call's arguments contain the topic or the token.
- **Template only** (`noticePush.test.ts`, new). Raise `reader_feedback` and `job_failed` notices whose title and message hold submitted text, an email address, a client IP and a log line. Assert none reaches the `publishNtfy` argument. Then repeat for a bundled kind through `addToBundle` and `publishPushBundle` (`noticePushBundle.test.ts`) and assert none reaches the bundle's title or message.
- **Priority ≥ 3 pushes past the cap.** Adapt "asks the cap for a critical slot" and `noticePushDays` "grants a critical push at slot 60" (unit and db) to `exempt` by priority. Add the case that a critical-severity notice of a kind set to 2 is not exempt.
- **A bundled kind never publishes on its own:** on the normal path it calls `addToBundle` and not `publishNtfy`, and past the deadline (database down) it publishes nothing (`noticePush.test.ts`, both paths).
- **A public kind refuses priority > 2:** `updatePushSetting` throws `BadRequestError`, and the route answers 400 (`noticePushSettings.test.ts`, `noticePush.test.ts` route). Also refuse `bundled` with priority > 2, and clamp a stored public row at 3 to 2 on read.
- **A milestone fires once under concurrency** (`noticeGoodNews.db.test.ts`, new). Two `claimGoodNews` at the same crossing total resolve to one result. Also cover:
  - the lazy baseline: the first claim at total 140 returns nothing and records the lower thresholds;
  - early pings 1..10;
  - a race gap: the larger threshold returned, the smaller recorded;
  - staff addresses left out of the total.
- **Good-news decision** (`noticePush.test.ts`):
  - an early ping publishes at 2 with `tada` even when the kind's picker says 1;
  - it takes the kind's own cap;
  - a ping refused by the cap goes to the bundle;
  - a `who: 'staff'` event neither pings nor bundles;
  - a disabled kind still claims (so no stale milestone later) but publishes nothing.
- **Bundle** (`noticePushBundle.test.ts` unit, `noticePushDays.db.test.ts` for the SQL):
  - it republishes only when `changed_at` is after `published_at`;
  - each republish takes a slot;
  - a refused slot releases the claim and sends the pause once;
  - it publishes for yesterday's row after midnight with yesterday's `sequence_id`;
  - priority is the highest added;
  - lines are split by name;
  - nothing happens without a topic;
  - `addToBundle` resolves when the database fails.
- **Pause at priority 2** (`noticePush.test.ts`): adapt the existing pause test.
- **ntfy client** (`ntfy.test.ts`):
  - change "retries a 5xx once and a 4xx not at all" so a 429 is not retried;
  - tags by priority and `tada`;
  - title cut at 1,024 bytes;
  - `sequence_id` only when given.
- **Settings** (`noticePushSettings.test.ts`): `delivery` null reads as the kind's default, and a bundled row whose priority is above 2 reads as `now`.
- **Catalog invariants** (`noticeKinds.test.ts`): replace the severity-default tests with three checks over every kind:
  - default on;
  - `bundled` only at priority ≤ 2;
  - public kinds at ≤ 2.

  Keep the caller scan, and add `services/noticeGoodNews.ts` to its skip set if that file names kinds as quoted literals.
- **Callers.** In `feedback.test.ts` and `subscribe.test.ts`, assert the fill (category or edition, `who`) instead of the push message. The subscribe test that no address reaches `notify` stays.
- **Client** (`NoticePushPage.test.tsx`): the delivery select saves `{ enabled, priority, delivery }`; options above `maxPriority` are disabled; "Daily bundle" is disabled at priority 3.
- **Registry.** `jobRegistry.test.ts` and `jobNotes.test.ts` cover the new job once it is in the lists.

## Out of Scope

- Dropping the unused `notice_push_days.feedback_sent` column (its own two-phase follow-up).
- Changing stored notice titles and messages, the Notices list or the webhook payload.
- Reserving the ntfy topic (an unguessable unreserved topic stays; reserved slots are for projects others rely on).
- Usage-over-time good news (for example, active readers per week). The skill's example has no counterpart the owner asked for here.
- Showing the bundle's last publish on the settings page.
- Typing `JOB_HANDLERS` as `Record<JobName, …>` (the registry test already holds it).
