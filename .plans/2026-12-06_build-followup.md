# Build follow-up: ntfy push notifications (2026-12-06)

Plan: `.plans/completed/2026-12-06_ntfy-push.md`.

## Decisions to Review

- ADR-0089 (`.context/decisions/0089-ntfy-push-per-kind.md`, "Push owner notices through ntfy.sh, configured per kind in the admin", extending ADR-0028) was written after the build from the plan's `## Approach` and the owner's approved brief; the owner's review of its wording is owed.
- ADR-0089, amended by the review fix after 262823e (not yet reviewed by a person; review may be required): critical notices are exempt from the daily cap of 50 (they count, never turned away); reader feedback gets at most 10 pushes a day within the 50; a claim the cap turns away is given back; and a crash's push goes out at once without the database, so each crash pings (no 24-hour rule, no cap). Source: the coordinator's review of 262823e, not the approved plan.

## Controversial Decisions

- **A claim that cannot be made pushes anyway.** The plan did not say what happens when `claimNoticePush` itself throws (the notice was recorded, then the database failed). The push goes out unclaimed, as for a notice whose recording failed; the daily cap (in memory if need be) bounds it. Alternative: skip the push (the notice is on the Notices page). Chose the push because an alert during a database fault is the case push exists for.
- **`truncateNoticeMessage` no longer splits a surrogate pair** (`services/adminNotices.ts`, now exported and shared with the push). A stored notice whose 2,000-character cut fell inside an emoji used to keep half a character; it now ends one code unit earlier. Small behavior change to stored notices.
- **The byte cut ends in "…"** (within the 4,096 bytes), like the character cut; the plan said only "without splitting a character".
- **"Today: N of 50 pushes" counts the day's pushes**, unclamped: a failed publish still took its slot, critical pushes can take the number past 50, and the pause message and crash pushes are not counted.
- **The crash push skips the noise rule and the cap entirely** (the review fix asked for it, so a hanging database cannot use up the 3 s before exit). Consequence: a crash loop pings once per restart, bounded only by ntfy's rate limit. Alternative not taken: try the normal path for a few hundred milliseconds and publish directly only when the database does not answer, which keeps the 24-hour rule while the database is healthy.
- **The pause message goes out only once the shared cap is full.** A reader-feedback push turned away by its own cap of 10 sends no pause (nothing else is paused); the first notice turned away once `sent` reaches 50 sends it, once per day (`pause_sent`).
- **A failed crash push is logged only**, not written to the day's row, so the crash path never touches the database.
- **The crash push's setting is the one this process last read** (`cachedPushSettingFor`): every settings read, the settings page and a change refresh it, so a `process_crash` switched off in the admin is honored once anything has read the settings since the start; before that, the default (on at 5). `pushSettingFor` now reads every override (a few dozen rows at most) instead of one.
- **Kind descriptions now name the limits** owners see on the settings page: `process_crash` "Pushed at once, past the daily limit and the 24-hour rule, so each crash pushes"; `reader_feedback` "at most 10 push a day".
- **The reader-feedback ping still goes out with "No story"** when the ongoing story's title cannot be read (database error on that one lookup), rather than not at all.
- **The `Switch` component moved** from `client/src/components/admin/jobControls.tsx` (private) to `client/src/components/ui/Switch.tsx`, shared by the Jobs page and the push settings page. No visual change.
- **Kind labels and descriptions are my wording** (`server/src/lib/noticeKinds.ts`), shown on the settings page; the owner may want to edit them. `step_failing` stays one kind for the six failure-share notices (the plan's default).
- **Admin-only routes check the role in the router** (`requireRole('admin')`, as `users.ts`); the client only hides the link for editors and shows "Push settings are for admins only." on a 403.

## Records to Refresh

None of the plugin's records exist in this repository (no personal-data note, data inventory, model cards or `.context/dpia-lite.md`), so none was made untrue. For whoever keeps records later: the change adds an outbound host and third-party service, `ntfy.sh` (POST, owner alerts: notice titles and messages, which by rule carry no personal data; the reader-feedback ping carries the category and the story's title only). ntfy keeps messages 12 h and routes Android delivery through Firebase.

## User Input Needed

- `reader_feedback` defaults **on** at priority 3 (the planner's call for the owner's confirmation, plan "Decisions made in planning"). Alternative: off like the other info kinds.

## DB Migrations

- `server/prisma/migrations/20261206205756_notice_push` (`admin_notices.pushed_at`, tables `notice_push_settings` with a 1–5 priority CHECK and `notice_push_days`). Authored with `db:migrate:create` against the local test database; its stray `DROP INDEX "story_embeddings_embedding_idx"` removed; `check:migrations` passes. Applied only to the local test database (`actually_relevant_test`). Production applies it automatically on the deploy that follows a merge to `main`.
- The review fix edited that same migration in place (it has never landed anywhere but the local test database): `notice_push_days` gained `feedback_sent INTEGER NOT NULL DEFAULT 0` and `pause_sent BOOLEAN NOT NULL DEFAULT false`. The local test database was dropped and recreated to apply it. Anyone who applied the earlier version locally must recreate their database or add the two columns by hand.

## Implementation Issues

- **Cloud container setup.** For `test:db`, coverage and `db:migrate:create`, the local PostgreSQL 16 cluster was started and `postgresql-16-pgvector` installed with apt. The test database is `actually_relevant_test`, on `postgres:postgres@localhost:5432`, as `.context/database-migrations.md` describes for cloud containers.

## Suggested Follow-Up Work

- A Playwright look at `/admin/notices/push` with a real session: not run here (no dev server or admin login in this container). Unit tests cover the page's behavior.
- If crash-loop pings prove noisy: give the crash push a bounded try of the normal path (`services/noticePush.ts`, `pushNotice`; claim and slot under a timeout of a few hundred milliseconds, falling back to the direct publish), so the 24-hour rule holds while the database answers.

## Landing Queue

- Repo `OdinMB/actually-relevant`, branch `claude/project-thread-3d9wb1`, base `main`: pull request "Push owner notices to phone and desktop via ntfy.sh". Remote protection: check at landing. Merging deploys both services to production and applies the migration (`.context/deployment.md`, "CI gate"). Before or with the merge, `NTFY_TOPIC` and `NTFY_TOKEN` must be set on the API service; the owner says they already are. Status: done (commits `262823e`, `7a1f0cf` and the review fix on top of them, which makes critical notices cap-exempt, adds the reader-feedback cap and sends crash pushes without the database; none pushed; folder `/home/user/actually-relevant`).
