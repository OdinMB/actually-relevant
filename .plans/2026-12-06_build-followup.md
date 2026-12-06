# Build follow-up: ntfy push notifications (2026-12-06)

Plan: `.plans/completed/2026-12-06_ntfy-push.md`.

## Decisions to Review

- ADR-0089 (`.context/decisions/0089-ntfy-push-per-kind.md`, "Push owner notices through ntfy.sh, configured per kind in the admin", extending ADR-0028) was written after the build from the plan's `## Approach` and the owner's approved brief; the owner's review of its wording is owed.
- ADR-0089, amended by the review fix after 262823e (not yet reviewed by a person; review may be required): critical notices are exempt from the daily cap of 50 (they count, never turned away); reader feedback gets at most 10 pushes a day within the 50; a claim the cap turns away is given back; and a crash's recording and push decision get 500 ms together, after which it publishes by the setting last read, so a crash loop pings once in 24 h while the database answers and at each crash only while it does not. Source: the coordinator's review of 262823e, not the approved plan.

## Controversial Decisions

- **A claim that cannot be made pushes anyway.** The plan did not say what happens when `claimNoticePush` itself throws (the notice was recorded, then the database failed). The push goes out unclaimed, as for a notice whose recording failed; the daily cap (in memory if need be) bounds it. Alternative: skip the push (the notice is on the Notices page). Chose the push because an alert during a database fault is the case push exists for.
- **`truncateNoticeMessage` no longer splits a surrogate pair** (`services/adminNotices.ts`, now exported and shared with the push). A stored notice whose 2,000-character cut fell inside an emoji used to keep half a character; it now ends one code unit earlier. Small behavior change to stored notices.
- **The byte cut ends in "…"** (within the 4,096 bytes), like the character cut; the plan said only "without splitting a character".
- **"Today: N of 50 pushes" counts the day's pushes**, unclamped: a failed publish still took its slot, critical pushes can take the number past 50, and the pause message is not counted.
- **The pause message goes out only once the shared cap is full.** A reader-feedback push turned away by its own cap of 10 sends no pause (nothing else is paused); the first notice turned away once `sent` reaches 50 sends it, once per day (`pause_sent`).
- **One deadline for the whole crash decision, recording included** (`crashDecisionMs` 500, from the start of `notify()`), rather than a separate bound per step: a slow record leaves the later steps no time, so the total never passes 500 ms. Past it, the decision is dropped, not cancelled: a claim or slot already started still lands, so a crash that pushed directly may still be marked and counted.
- **A settings read error now falls back to the setting this process last read**, for every kind, not only the crash: a kind the owner switched off stays off during a database fault once anything has read the settings since the start; before that, the default. `pushSettingFor` now reads every override (a few dozen rows at most) instead of one, to keep that copy whole.
- **A crash push's failed publish is still recorded on the day's row**, unbounded; the 3 s fatal wait bounds it.
- **Kind descriptions now name the limits** owners see on the settings page: `process_crash` "A crash loop pushes once a day while unseen; if the database is too slow to answer, each crash pushes"; `reader_feedback` "at most 10 push a day".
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

## Landing Queue

- Repo `OdinMB/actually-relevant`, branch `claude/project-thread-3d9wb1`, base `main`: pull request "Push owner notices to phone and desktop via ntfy.sh". Remote protection: check at landing. Merging deploys both services to production and applies the migration (`.context/deployment.md`, "CI gate"). Before or with the merge, `NTFY_TOPIC` and `NTFY_TOKEN` must be set on the API service; the owner says they already are. Status: done (commits `262823e`, `7a1f0cf` and the review fix on top of them, which makes critical notices cap-exempt and adds the reader-feedback cap, then the crash deadline on top; none pushed; folder `/home/user/actually-relevant`).
