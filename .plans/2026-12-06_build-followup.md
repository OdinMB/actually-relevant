# Build follow-up: ntfy push notifications (2026-12-06)

Plan: `.plans/completed/2026-12-06_ntfy-push.md`.

## Decisions to Review

- ADR-0089 (`.context/decisions/0089-ntfy-push-per-kind.md`, "Push owner notices through ntfy.sh, configured per kind in the admin", extending ADR-0028) was written after the build from the plan's `## Approach` and the owner's approved brief; the owner's review of its wording is owed.

## Controversial Decisions

- **A claim that cannot be made pushes anyway.** The plan did not say what happens when `claimNoticePush` itself throws (the notice was recorded, then the database failed). The push goes out unclaimed, as for a notice whose recording failed; the daily cap (in memory if need be) bounds it. Alternative: skip the push (the notice is on the Notices page). Chose the push because an alert during a database fault is the case push exists for.
- **`truncateNoticeMessage` no longer splits a surrogate pair** (`services/adminNotices.ts`, now exported and shared with the push). A stored notice whose 2,000-character cut fell inside an emoji used to keep half a character; it now ends one code unit earlier. Small behavior change to stored notices.
- **The byte cut ends in "…"** (within the 4,096 bytes), like the character cut; the plan said only "without splitting a character".
- **"Today: N of 50 pushes" counts slots taken**, capped at 50 for display: a failed publish still took its slot, and the 51st (the pause message) and later attempts are not shown above 50.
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

## Implementation Issues

- **Cloud container setup.** For `test:db`, coverage and `db:migrate:create`, the local PostgreSQL 16 cluster was started and `postgresql-16-pgvector` installed with apt. The test database is `actually_relevant_test`, on `postgres:postgres@localhost:5432`, as `.context/database-migrations.md` describes for cloud containers.

## Suggested Follow-Up Work

- A Playwright look at `/admin/notices/push` with a real session: not run here (no dev server or admin login in this container). Unit tests cover the page's behavior.

## Landing Queue

- Repo `OdinMB/actually-relevant`, branch `claude/project-thread-3d9wb1`, base `main`: pull request "Push owner notices to phone and desktop via ntfy.sh". Remote protection: check at landing. Merging deploys both services to production and applies the migration (`.context/deployment.md`, "CI gate"). Before or with the merge, `NTFY_TOPIC` and `NTFY_TOKEN` must be set on the API service; the owner says they already are. Status: done (commit `262823e`, not pushed; folder `/home/user/actually-relevant`).
