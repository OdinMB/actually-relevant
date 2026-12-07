# Follow-up: newsletter registration push (2026-12-07)

Task: a push-settings item "Newsletter registration" (kind `newsletter_signup`) raised on every saved newsletter confirmation, and the reader-feedback push cap generalized into per-kind daily caps. No plan file (a task description from the owner).

## Controversial Decisions

- **Per-kind counts live in one JSONB column on the day row** (`notice_push_days.kind_sent`, `{ "<kind>": <count> }`), every kind counted, so one conditional `UPDATE` under the row lock still decides a slot for the day and for the kind at once. Alternative: a `notice_push_kind_days (day, kind, sent)` table, which needs several statements and explicit lock ordering for the same guarantee.
- **`feedback_sent` is kept, unused, rather than dropped.** The brief asked for a non-destructive migration, and the repository's rule for dropping a column is two-phase (`.context/database-migrations.md`). The migration copies each day's `feedback_sent` into `kind_sent.reader_feedback`. During the deploy window the old release still counts feedback in `feedback_sent`, so a day could see a few more feedback pushes than 10 once; harmless.
- **The caps stay in `config.ts`** (`config.notices.push.kindDailyCaps`), replacing `feedbackDailyCap`; each kind's description in `lib/noticeKinds.ts` repeats its number as before. Reading config from the catalog would break the tests that mock `config.js` partially.
- **The ping names the edition only while the editions are open** (`config.newsletter.editionsOpen`), since only then did the reader choose one; while closed, every row is `full` by default and the message is the fixed line "A reader confirmed their newsletter subscription."
- **The ping fires also when Plunk's upsert failed**, beside the existing warning: the confirmation was saved, so a reader registered. It never fires for an already-confirmed row, an expired or invalid link, or a confirmation that did not save. A returning reader's new confirmation pings too.
- **`.context/admin-notices.md` and `.context/subscription.md` were updated although the `ashoka-engineering` skills were not loaded** (see Implementation Issues). The edits correct existing behavior docs in their existing format, as the repository's `CLAUDE.md` requires for a behavior change and as the brief asked; no ADR was written.

## Implementation Issues

- `ashoka-engineering not loaded: plan-decisions, adr, project-context, arch-overview` (cloud session; the plugin is not installed here). No ADR written. ADR-0089 still reads "Reader feedback, the one kind the public can raise, gets at most 10 of the 50": still true for feedback, but newsletter registrations are now a second public-raised kind with its own cap (20). Whether the per-kind caps earn an entry extending ADR-0089 is for a session with `adr` loaded.

## Suggested Follow-Up Work

- **Drop `notice_push_days.feedback_sent`** in a later deploy, once this one is live: remove the field from `server/prisma/schema.prisma`, author the migration with `db:migrate:create` (remove its stray `DROP INDEX "story_embeddings_embedding_idx"`), and mark the `ALTER TABLE … DROP COLUMN` with `-- reviewed-destructive: unused since 20261207003848_notice_push_kind_caps moved its count to kind_sent`.

## DB Migrations

- `server/prisma/migrations/20261207003848_notice_push_kind_caps`: adds `notice_push_days.kind_sent JSONB NOT NULL DEFAULT '{}'` and backfills it from `feedback_sent`; drops nothing. Authored with `db:migrate:create`; its stray `DROP INDEX "story_embeddings_embedding_idx"` removed; `check:migrations` passes. Applied only to the local test database (`actually_relevant_test`), where the backfill was checked on seeded rows. Production applies it on the deploy that follows a merge to `main`.

## Landing Queue

- Repo `OdinMB/actually-relevant`, branch `claude/project-thread-3d9wb1`, base `main`: the commit "Push a ping for each newsletter registration; per-kind push caps". Remote protection: check at landing. Merging deploys both services and applies the migration (`.context/deployment.md`, "CI gate"). Status: done, not pushed.
