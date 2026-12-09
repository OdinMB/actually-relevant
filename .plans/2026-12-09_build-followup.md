# Build follow-up: 2026-12-09 ntfy push alignment

Plan: `.plans/completed/2026-12-09_ntfy-push-skill-alignment.md` (`status: approved`; the owner approved it on 2026-12-09 and changed the daily bundle to a weekly digest)

Commits on `claude/project-thread-a549sd` (base `main` at `12aa13f5`), not pushed: `15271f8` (code), `54e5c9d` (docs, ADR-0090), `760b208` (old page's priorities reset), and the weekly-digest commit after them.

## Decisions to Review

- ADR-0090 (`.context/decisions/0090-ntfy-push-templates-bundle-good-news.md`) is `status: accepted`: it records the owner's approval and his choice of a weekly digest over the skill's daily bundle. Written in the repository's ADR format from ADR-0089 (`ashoka-engineering not loaded: adr`).
- **The weekly digest's shape** (choices made in building the owner's change): a table of its own, `notice_push_weeks` (one row per ISO week, keyed by its Monday), rather than the day ledger's columns summed over a week, so the once-only claim stays one conditional update; Monday 08:00 Europe/Berlin through `jobs/jobTimeZones.ts` (`config.notices.push.digestTimeZone`); title "Notices of the week of <Monday>" without "(UTC)"; 8 weeks kept, so after a long outage or the job switched off for weeks, at most the 7 ended weeks still kept go out, one notification each; a digest the cap turns away waits for the next run, normally a week later; the job is renamed `publish_push_digest`; the delivery value stays `bundled` in the database and the API (only the words the owner sees changed).

## Controversial Decisions

- **Job-name fills are optional.** `jobNameFill()` names the job only when it is in `JOB_NAMES`; a chain or a name the catalog does not know pushes the bare template ("Job failed") instead of failing the typecheck or the push. A digest name the code does not know prints as "other" (`pushNameLabel`), a second guard beside the typed fill.
- **`delivery` is optional in the PUT body.** An admin page loaded before the deploy still saves; an omitted delivery keeps the stored one. The new page always sends it.
- **Click links keep record ids** (`/admin/stories/<id>`, podcast and overview links). The skill's "template only" rule covers title and message; the link is not shown as text, so I kept the plan's links. Settled by the coordinating session (no personal data, not shown as text) and recorded in ADR-0090.
- **The retry stays on `withRetry()`.** Its debug log of the failed attempt relies on `serializeError` stripping the axios config (token in the header, topic in the body); the ntfy log test proves it (shown red with the stripping removed).
- **Confirming a subscription waits for one staff-check query** (`isStaffEmail`) before the ping; a failed check counts the address as a reader's. Feedback runs the check beside the category lookup.
- **`claimGoodNews(kind)`** takes no `now` (the plan wrote `claimGoodNews(kind, now)`): the claim reads totals from the data and stamps `reached_at` by the database. It returns the largest threshold reached, or null.
- **Thresholds are a function** (`goodNewsThresholds(total, earlyPings)`: 1..10, then 25, 50, 100, 250, …) rather than a stored list, so a kind with another number of early pings needs no new table.
- **Template wording** (titles and messages of every kind, the good-news pings, the digest lines, the pause and the good-news note on the settings page) is mine where the plan gave none.
- **`spendScopeName` and the spend scope constants moved to `jobs/jobDisplayName.ts`** (`services/spending.ts` re-exports them), and `JOB_NAMES` to a new `jobs/jobNames.ts`, so `lib/noticeKinds.ts` types its fills without importing a service or the handlers.
- **A good-news ping the cap turns away joins the weekly digest and may send the pause**; a ping that goes out is not also counted in the digest.
- **Two test placements differ from the plan.** The digest's template-only test is a PostgreSQL test (`noticePushDigest.db.test.ts`), since `addToDigest` and `publishPushDigest` meet only in SQL. And beside "five claims at once", `noticeGoodNews.db.test.ts` has a deterministic case (another process's uncommitted claim): the five-at-once test stayed green with the unique-key guard replaced by check-then-insert, because new pool connections open too slowly for the claims to overlap, so it alone does not prove the guard.

## Implementation Issues

- **The docs landed in a second commit, not in `15271f8`** (`ashoka-engineering not loaded: plan-decisions, adr, project-context, arch-overview`; written in the repository's own conventions): `.context/admin-notices.md` ("Push" rewritten, the feedback and registration rows, troubleshooting, key files), `subscription.md`, `scheduler.md`, `deployment.md`, ADR-0090 with its index lines, and the `CLAUDE.md` row. Land all the commits together.
  - The plan's section 6 (the daily bundle) is superseded by the weekly digest, as its Approach now says.
- **Guard tests, each shown red with its guard removed and green again after restoring it:**
  - non-admin refused: inner `requireRole('admin')` removed, so "refuses an editor on every route" went red (viewers and no session are also refused by the outer admin router, so those cases stay green by design);
  - topic and token never in a response or log: token added to the GET body, topic added to the "push failed" log, `serializeError`'s axios stripping removed (3 tests red);
  - template only: stored title and message pushed instead of the template; the bundle's name key fed the stored title and unknown names printed raw (unit and DB tests red; these tests now live in `noticePushDigest.test.ts` and `noticePushDigest.db.test.ts`);
  - priority 3 and above past the cap: exemption off in the decision, the SQL and the in-memory fallback (unit and DB red); the old severity rule put back, so "critical at 2 is held" went red (unit and DB);
  - a bundled kind never publishes on its own: the bundled check removed from the decision and from the deadline fallback, each alone red;
  - public kinds refuse a priority above 2: both refusals removed (service and route tests red), and the clamp on read removed (red);
  - a milestone fires once: unique-key claim replaced by check-then-insert, so the new uncommitted-claim test went red;
  - a week's digest goes out once and only after the week has ended: the claim's `published_at IS NULL` and `week <` conditions removed, so 6 tests of `noticePushWeeks.db.test.ts` and `noticePushDigest.db.test.ts` went red.
- An earlier no-op background shell command was started by mistake; it did nothing and was stopped at its time limit.

## DB Migrations

- `server/prisma/migrations/20261209120000_notice_push_bundle_good_news/migration.sql` (hand-written, nothing destructive): `notice_push_settings.delivery` with a CHECK, the `notice_push_weeks` table (the weekly digest's ledger), the `notice_push_milestones` table, and the `job_runs` row `publish_push_digest` (`0 8 * * 1`, Monday 08:00 on Berlin's clock, enabled, `ON CONFLICT DO NOTHING`). Edited in place for the weekly digest, since it was never applied in production; the earlier version added bundle columns to `notice_push_days` and the hourly `publish_push_bundle` row.
- Applied here only to local test databases (by the db tests' global setup). A local database that had the earlier version applied (`ar_test` was dropped and recreated here for that reason) must be recreated, or it lacks `notice_push_weeks` and keeps the old job row. `check:migrations` passes.
- Locally: the dev database migrates on the next `npm run dev --prefix server` (`predev`), and `npm run db:generate --prefix server` needs the dev server stopped. If the dev database already applied the earlier version, Prisma reports a modified migration: reset that local database.
- In production it applies on the deploy that follows a push to `main`; the digest job then runs from that deploy, first on the Monday after it, with the week the deploy fell in.

## Suggested Follow-Up Work

- Drop the unused `notice_push_days.feedback_sent` column (two-phase, per the plan's Out of Scope).
- Show the weekly digest's last publish on the push settings page (plan's Out of Scope).
## Landing Queue

- **OdinMB/actually-relevant**, branch `claude/project-thread-a549sd`, commits `15271f8`, `54e5c9d`, `760b208` and the weekly-digest commit after them, base `main` (`12aa13f5`). Not pushed. The plan is approved; land only with the owner's word. A push to `main` deploys both services to production once CI passes, applying the migration and starting the weekly digest job (Monday 08:00 Berlin time). The ruleset `no-nonsense-main` requires the `server` and `client` checks; check the remote's pull-request rules at landing.

## Showing the run

- After the weekly digest: server lint, typecheck, `format:check`, `check:migrations`, build all clean; `test:coverage` (unit and PostgreSQL tests against a local PostgreSQL 16 with pgvector) 458 files, 6,434 tests passed, coverage 86.65 / 81.85 / 86.47 / 87.21 % (statements / branches / functions / lines) against floors of 86 / 81 / 86 / 87. `db:migrate:diff` of the migrated test database against `schema.prisma` shows only the known stray `DROP INDEX "story_embeddings_embedding_idx"`.
- Client: lint, typecheck, `format:check`, build all clean; `test:coverage` 205 files, 1,937 tests passed.
- Not run: `audit:prod` (no dependency changed), the live ntfy publish (no topic or token here).
