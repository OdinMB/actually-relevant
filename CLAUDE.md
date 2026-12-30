# Actually Relevant

AI-curated news platform that evaluates article relevance to humanity using LLM analysis. Crawls news sources, assesses relevance, and publishes curated content.

**Live site:** https://actuallyrelevant.news

## Implementation Workflow

**IMPORTANT**: Unless specified otherwise, follow the process outlined in the `/workflow` skill.

**Behavior is documented in `.context/`:** each subsystem's `.context/<topic>.md` states its rules and guarantees as well as how it is built. Read it while planning; when a change alters behavior, correct that file in the same change. Hard-to-reverse choices go in the ADR log (`.context/decisions.md`).

## Project Structure

```
actually-relevant/
├── client/          # React frontend (Vite + TypeScript + Tailwind)
├── server/          # Express backend (Prisma + LangChain + OpenAI)
├── shared/          # Shared types and constants
├── scripts/         # Build helper shared by client and server
├── .context/        # Subsystem docs -- behavior, how it's built and operated; ADR log
├── .plans/          # Active development plans
│   └── completed/   # Archive of all past plans (70+ files)
├── BACKLOG.md       # Deferred features
├── CLAUDE.md        # This file
└── README.md        # Project documentation
```

## Tech Stack

**Frontend:** Vite + React 18 + TypeScript, Tailwind CSS, react-helmet-async + @prerenderer, Vitest + RTL

**Backend:** Express + TypeScript, PostgreSQL + pgvector (Prisma ORM), LangChain + OpenAI (structured output with Zod), node-cron, Zod

**Deployment:** Render.com (static site + web service + PostgreSQL). **Every push to `main` deploys both services to production once CI passes on it**, including pending migrations (`.context/deployment.md`, "CI gate").

## Commands

**Assume the client dev server is already running** -- do not start it yourself. Use Playwright to verify visual changes.

Use `--prefix` for all npm commands:

```bash
npm run dev --prefix client           # Start client dev server
npm run build --prefix client         # Build (installs devDeps first, includes prerendering)
npm run typecheck --prefix client     # Type-check client (tsc --noEmit; fast, no prerender)
npm run test --prefix client -- --run # Run client tests
npm run dev --prefix server           # Start server with hot reload
npm run build --prefix server         # Build server (installs devDeps first)
npm run typecheck --prefix server     # Type-check server (tsc --noEmit)
npm run test --prefix server          # Run server tests
npm run test:db --prefix server       # PostgreSQL integration tests (needs TEST_DATABASE_URL, a local *_test database; fails without it)
npm run check:migrations --prefix server # Embedding-index drop anywhere, unmarked DROP/TRUNCATE in new migrations (CI)
npm run lint --prefix <client|server>          # ESLint, warnings fail (CI)
npm run format --prefix <client|server>        # Prettier write; CI runs format:check
npm run test:coverage --prefix <client|server> # Tests + coverage floor (server: unit + DB tests, needs TEST_DATABASE_URL); raise thresholds, never lower (CI)
npm run audit:prod --prefix <client|server>    # npm audit --omit=dev at high, minus audit-allowlist.json (CI)
npm run eval:cap --prefix server -- new <name> --usd <n> # A task spend cap (fixed, at most $20); an eval's live calls need --cap <name> or EVAL_SPEND_CAP
npm run eval:cap --prefix server -- show <name>          # What is left of it (.context/model-eval.md, "Spend")
```

**Type-checking:** use `npm run typecheck --prefix <client|server>`. It's the canonical TS check and runs without a permission prompt. Do **not** invoke `tsc` via `node .../node_modules/typescript/bin/tsc` or bare `tsc` -- those are not allowlisted and force a confirmation.

### Database

```bash
npm run db:migrate:create --prefix server -- --name <name>  # Write migration SQL, don't apply
npm run db:prepare --prefix server    # Apply migrations + regenerate client if schema changed (local DB only)
npm run db:studio --prefix server     # Open Prisma Studio
npm run db:seed:synthetic --prefix server  # Fill a local *_synthetic DB with made-up data (SYNTHETIC_DATABASE_URL; .context/database-migrations.md)
npm run db:seed:kit --prefix server -- <kit> --dry-run  # Seed a starter kit (kits/) into DATABASE_URL, no guard (.context/starter-kits.md)
npm run site:init --prefix server -- --kit <kit> --name <name> --site-url <url> --api-url <url> --github-repo <url> --dry-run  # A fork's identity: the profile and the files tests hold to it (.context/site-profile.md)
npm run demo                          # The no-keys demo in Docker (docker-compose.demo.yml, demo/start.sh)
npm run db:export:eval --prefix server -- --out ../DOCS/<date>_eval-db.jsonl.gz  # Stories-only, scrubbed copy of DATABASE_URL for cloud evals: six months of stories unless --months <n> or --all (read-only; never commit it). --live: of the live database, the owner only, address from the clipboard
npm run db:import:eval --prefix server -- --in <file>  # Load that copy into a local *_eval DB (EVAL_DATABASE_URL): migrates, then replaces everything
```

**IMPORTANT database rules** (full workflow: `.context/database-migrations.md`):
- **Migrations apply automatically on server dev start** -- `predev` runs `db:prepare`, which only touches a local `DATABASE_URL` (Docker DB on `localhost:5433`). Author with `db:migrate:create`, review the SQL (delete any `DROP INDEX "story_embeddings_embedding_idx"`), then restart the dev server.
- **Never use `npx prisma` directly** -- use `npm run db:*` with `--prefix server`.
- **Never apply with `prisma migrate dev` / `npm run db:migrate`** -- DLL locks on Windows. `--create-only` is fine.
- **Never pass `--no-engine` to `prisma generate`** -- breaks all direct PostgreSQL queries.
- **`db:generate` requires the dev server to be stopped** -- `prisma generate` replaces a DLL that is locked while the server runs. Ask user to stop first.

## CI and deploy gate

- **CI must pass before Render deploys, and CI triggers the deploy.** Both services set `autoDeployTrigger: "off"`; on a push to `main`, the `deploy` job of `.github/workflows/ci.yml` waits for `server` and `client` and calls both Render deploy hooks for that commit (secrets `RENDER_DEPLOY_HOOK_API`, `RENDER_DEPLOY_HOOK_WEBSITE`); a red `main` deploys nothing.
- **Pushes to `main` need green checks or the admin bypass** of the GitHub ruleset `no-nonsense-main` (required checks `server` and `client`, Repository admin bypass). A bypassing push prints `remote: Bypassed rule violations for refs/heads/main`; for this rule that is expected, not a broken pull-request rule.
- **Never rename a CI job** without changing the ruleset in the same step (the rule would wait for a check that never comes), and never path-filter or `[skip ci]` a push to `main`.
- **Before pushing, run what CI runs:** `npm run lint`, `npm run format` (CI runs `format:check`), `npm run test:coverage` (a floor; raise it, never lower it) in both packages, plus `check:migrations`, both typechecks, `test:db` and both builds.
- **`audit:prod` can turn `main` red with no code change.** Update the dependency, or add a reviewed entry to `server/audit-allowlist.json` / `client/audit-allowlist.json` (`.context/ci.md`, "Dependency audit").
- **A destructive migration statement** (DROP, TRUNCATE, ALTER … DROP) needs a `-- reviewed-destructive: <reason>` line, or `check:migrations` fails.
- Details: `.context/ci.md` (checks, triggers, minutes) and `.context/deployment.md`, "CI gate".

## Key Conventions

- **Prefer file tools over bash** -- Use Read, Write, Edit, Glob, Grep instead of cat, sed, grep, find.
- **Server config** -- All tunable constants centralized in `server/src/config.ts` with env var overrides. Each override goes through a parser that throws at startup on a bad value (`parseWholeNumber`, `parseOneOf`, …), never a bare `parseInt` (`.context/deployment.md`).
- **Logging** -- Use `createLogger('module')` from `server/src/lib/logger.ts`. Never `console.log` in application code (scripts exempt). See `.context/logging.md`.
- **Prompts** -- Read `.context/prompting.md` before modifying any prompt in `server/src/prompts/`. Reasoning-model conventions (declarative constraints, XML scaffolding); prompts are tuned for the GPT-6 defaults, so check a rating, dedup, social-post or selection prompt change with `eval:recalibrate` (`.context/model-eval.md`).
- **Retry logic** -- External HTTP calls use `withRetry()` from `server/src/lib/retry.ts`. LLM calls do not: the OpenAI SDK retries them (`maxRetries` in `createChatModel()`), and wrapping them too stacks retries (`.context/llm-analysis.md`, "Retries").
- **AI transparency (EU AI Act)** -- Changing an AI feature, model, AI label, model-written story field or export pipeline? Update `.context/ai-transparency.md` in the same change. It is the compliance record: feature inventory with model ids, labels and machine-readable markers, and the owner decisions still open. Visible AI label wording is owner-approved and lives only in `client/src/components/ai/aiDisclosureCopy.ts` and `server/src/lib/aiLabelCopy.ts`; don't change it without the owner, and render new story listings through `StoryCard`/`StoryTitleLabel` so they carry the "AI" badge.
- **Site identity** -- Never write the site's name, domain, operator, support or social links or topic list as a literal in shared code or prompts: read the site profile (`config.site` on the server, `SITE_NAME`/`SEO.siteName`/`SITE_PROFILE` in the client), so forks of the engine don't carry this site's brand (`.context/site-profile.md`). Pages in the owner's own voice are the exception.
- **American English** -- All UI text uses American English spelling ("analyzed" not "analysed").
- **Em dashes** -- One per paragraph max in user-facing copy.
- **Completed plans as context** -- `.plans/completed/` has 70+ plans. Search by topic before asking the user.

## Resilience

- **Retry logic**: `withRetry()` (3 retries, exponential backoff) for external HTTP calls; the OpenAI SDK's `maxRetries: 3` for LLM calls.
- **Graceful shutdown**: `server/src/index.ts` handles `SIGTERM`/`SIGINT`.
- **Route errors**: services throw `ServiceError` subclasses (`NotFoundError`, `BadRequestError`, `ConflictError`, … in `server/src/utils/errors.ts`), never errors a route matches by message; routes don't catch, they name their 500/404/409 texts with `failsWith()`, and the global handler answers (`.context/server-conventions.md`).
- **Request correlation**: Every request gets `X-Request-Id` header.
- **Health check**: `GET /health` verifies DB connectivity.

## API Documentation

- **OpenAPI spec** generated from Zod schemas in `server/src/lib/openapi.ts`
- When adding/modifying public API endpoints: update Zod schema, route definition in `openapi.ts`, add `.openapi()` metadata
- Then refresh the contract snapshot, which a unit test compares: `npm run api:snapshot --prefix server`. A breaking change needs `-- --accept-breaking`, and a breaking public-API change is the owner's call (`.context/ci.md`, "Public API contract")
- Verify with `npm run build --prefix server`

## Known Issues

- **Windows vitest teardown**: `kill EPERM` errors are normal on Windows.

## UI & Testing Patterns

- **UI conventions** -- See `.context/ui-conventions.md` for SEO checklist, CSS utility classes, bundle splitting rules, accessibility requirements, and spelling rules.
- **Admin side panels**: `EditPanel` with `PANEL_BODY`/`PANEL_FOOTER` CSS classes. The story editor is a page, not a panel (`StoryDetailPage` at `/admin/stories/:id`; link to it with `storyPath()` and `returnState()` so its back link returns there, `.context/admin-dashboard.md`).
- **Toast provider**: Components using `useToast()` need `<ToastProvider>` in tests.
- **Headless UI dialogs**: Use `getByRole('heading', { name: ... })` to disambiguate from buttons.
- **URL-persisted state**: Admin pages use `useSearchParams()` for state (e.g., `?open=id`).
- **Server tests**: `vi.hoisted()` for mocks, `supertest` + `authHeader()` for route tests. `_`-prefixed exports (`_resetShutdownState`, `_resetApiState`) exist for tests only; app code never calls them.

## Project Management (`pm/`)

Separate git repo for marketing, research, strategy. **Never write, edit, or create files in `pm/`**. Read only. One exception: the autopilot skill keeps its product memory in `pm/autopilot/` and commits it to the pm repo.

Key dirs: `pm/state/` (business context), `pm/backlog/` (priorities), `pm/plans/` (active/completed plans), `pm/references/` (research).

## Context Files (`.context/`)

Subsystem docs: behavioral rules and implementation reference. **Read the relevant file before modifying a subsystem.** See `.context/README.md` for conventions.

| File | Topic |
|------|-------|
| `story-pipeline.md` | Status transitions (`storyLifecycle.ts` is the only status writer; a test fences it), rejection reasons, jobs, admin endpoints, slugs, field reference |
| `content-extraction.md` | 3-tier extraction chain, publisher opt-out check (robots.txt, Content-Signal, TDMRep) and the API-tier rule, crawl flow, conditional RSS, resource limits, adding feeds |
| `story-retention.md` | Monthly cleanup: which old stories are deleted or kept, the `story_archive_counts` roll-up, lifetime totals, cleared embeddings and how publishing restores them |
| `feed-management.md` | Feed CRUD and soft delete, crawl due rule, crawl-health counters, quality metrics, favicons |
| `llm-analysis.md` | Model tiers (GPT-6 defaults; prompts and models change together), prompt directory, schema-driven format, analysis stages |
| `model-eval.md` | Model-comparison eval harness: read-only fixtures, budget, the task spend cap every live eval call needs (worst case reserved before a request leaves), rating sets (run before changing a model tier); `eval:recalibrate` for prompt recalibration and the phase-2 ship checks; `eval:overviews` (answer keys of past developments, the fact check under planted errors, the figure check against a strong judge, a later research pass's updates against their bars, overview linking and upkeep replayed in a sandbox) |
| `eval-baselines.md` | The measured eval results a later change is compared against (overview bars, research facts against their sources, the figure check, costs), each with its commit and command; update it when a paid run replaces a number |
| `prompting.md` | Prompt conventions for the GPT-5/GPT-6 reasoning models and calibration lessons (read before modifying prompts) |
| `scheduler.md` | Job registry, overlap prevention (job lease), catch-up, `SCHEDULER_ENABLED`, chains, run costs, the spending overview and warning levels (no caps), concurrency, admin API |
| `task-queue.md` | Bulk LLM operations, polling, processing indicators |
| `newsletter-podcast.md` | Newsletter: create-assign-select-generate workflow, issue lifecycle (`newsletterLifecycle.ts` is the only writer of issue state and sends, a fence test holds it; live sends claimed before Plunk, once, after a test of the current HTML; a sent issue frozen until unpublished), issue ordering, templates, Plunk sending, `publish_newsletter` auto-send, editions (full and Actually Uplifting: a Plunk contact field and two segments, closed until both segment ids are set; the footer switch; the uplifting jobs), web edition (public archive at `/newsletter`, slugs, `publishedAt`), carousel |
| `decisions.md` | Architectural decision log: the index, with one file per decision in `.context/decisions/`; append-only history |
| `podcast.md` | Two-speaker podcast, weekly and standalone episodes (kind, person-chosen stories, copy gate): stages, lease, weekly run and blocks, interactive/automated modes, a person's edits and rewinds, progress toast, selection and dialogue rules (segues), ElevenLabs voicing, ffmpeg assembly, Bunny storage (never reuse a file name), spend cap, dry run, publish/unpublish rules, the RSS feed and `/podcast` page, admin endpoints, the Friday generate and Saturday (Berlin) auto-publish jobs; the second show, Actually Uplifting (`edition`, built and switched off: `PODCAST_UPLIFTING_ENABLED` plus the copy and artwork gates, its own feed and GUID, the short-week rule) |
| `authentication.md` | JWT flow, cookie config, token rotation and reuse rules, roles |
| `admin-notices.md` | Owner alerts: `notify()` records every alert as an admin notice (optional `WEBHOOK_URL` forward), dedupe and reopen, global seen, retention, no personal data; the ntfy push (catalog templates only, per-kind priority and delivery, noise rule, daily cap, the weekly digest sent Monday mornings, good-news pings and milestones); the hourly Plunk complaint and bounce poll |
| `subscription.md` | Double opt-in newsletter signup: server switch (`SUBSCRIPTIONS_ENABLED`), bot gate (honeypot, form token, Turnstile), per-address and hourly send limits, Plunk, contact cleanup |
| `admin-dashboard.md` | TanStack Query patterns, URL-persisted filters, bulk actions |
| `site-profile.md` | `shared/site-profile.json`, who the site is (name, addresses, operator, crawler token, support and social links, podcast identity, topics, the readers' language and what stays English) for forks of the engine: what reads each field, the identical-output guarantee and its prompt pins, the leak tests under a fork's profile, `site:init` (a fork's profile and the files tests hold to it), what a fork still edits by hand |
| `starter-kits.md` | Starter kits (`kits/`, the format in `kits/README.md`) and `db:seed:kit` (plan, one transaction, nothing deleted, refused on a DB with stories, no guard); the no-keys demo (`demo/`, placeholders held to `env.example` by `demo.test.ts`, seeded only when empty, bound to this machine) |
| `public-website.md` | Routes, positivity slider, RSS feeds, design system |
| `dedup.md` | Cluster model, primary election, auto-reject, admin cluster operations, pipeline integration |
| `embeddings.md` | Trigger points, hybrid RRF search, related stories and cache, backfill script |
| `ui-conventions.md` | SEO checklist, CSS classes, bundle splitting, accessibility, spelling |
| `accessibility.md` | Full WCAG 2.2 AA patterns, ARIA, forms, testing checklist |
| `seo.md` | Sitemap, Render rewrites, robots.txt, route registration, head-tag defaults (`DefaultSeo` + `data-rh` fallbacks in `index.html`), story link previews (story pages proxied through the backend, per-story `og.png`) |
| `images.md` | WebP optimization, size presets, CLI commands |
| `logging.md` | Pino config, error serialization, structured data, log levels |
| `server-conventions.md` | Route errors (typed `ServiceError`s, `failsWith()`, the one global handler), test-only `_` exports |
| `database-migrations.md` | Docker dev DB, automatic `db:prepare` on dev start (local-only guard, skip var, failure modes), authoring migrations, allowed/banned commands, the PostgreSQL integration tests (`*.db.test.ts`, `TEST_DATABASE_URL`, guard rules) and CI; the stories-only eval copy for cloud evals (allowlisted tables, scrubbed actor columns, the schema fence, the six-month window closed over every foreign key, export through the read-only session, import into a local `*_eval` DB) |
| `ci.md` | The CI checks that gate deploys and the `deploy` job that triggers them (lint, format, types with `noUncheckedIndexedAccess`, coverage ratchet, audit allowlist, builds): commands, rules turned off and why, what to do when `main` is red; triggers, cancelling, caches; measuring CI minutes and the levers if they ever matter |
| `deployment.md` | Render services and the `render.yaml` blueprint (service settings change there, not in the dashboard); why builds install devDependencies and pin `tsc` (read before touching build scripts or `render.yaml`, or adding an env var: `server/src/blueprint.test.ts` fails until it is in the code, `env.example` and `render.yaml`) |
| `bluesky.md` | AT Protocol auth, post format, auto-post, metrics |
| `mastodon.md` | Static token auth, shared social logic (candidates, metadata line, one post per story per channel), post format |
| `ai-transparency.md` | EU AI Act Art. 50 record: AI inventory, labels, machine-readable markers, text-watermark gap, open owner decisions |
| `story-research.md` | Story research, the admin action: what a run does and never does (writes only its own `story_research_runs` row), what its extraction records (a source's first 4,000 characters, a statement no further than its source, a support of one or two sentences), eligibility, the `TAVILY_API_KEY` switch, the monthly cap (which research passes share) and $0.25 reservation under its advisory lock, interrupted runs, cost recording (an upper bound), untrusted input, the AI opt-out seam, endpoints |
| `story-context.md` | Story context cards, the `build_story_context` step (switched off) in two parts, before publishing for the stories about to be published and after it for published ones still owed (no limit a run): writes only its own tables, never a story field or status; why context never holds the edition (no gate in the daily edition, a failure lets publishing go on; the publish gate waits for cards only in a publish run on its own), runs a restart cut off marked at once, an editor's "Gather context" on demand (any published researched story, one run per story at a time, each run building on the earlier ones, its spend the step's), the steps (pass 1 from research's facts, up to 3 searches with a 7-day cache, a fact shown as its statement with its fields as a record, the figure check before the fact check (a figure its source does not give is removed, the fact stays), research's fact check on facts and cards, no repair, `response` always looked for, two searches from two angles, no card when nothing is found), validity on the story's day, the tile and chart rules, placement modes and limits, records, the failure-share notice (no pause), cost bounds, the public and admin route shapes |
| `research-passes.md` | The research pass, research's and context's successor in one step over one evidence pool per story, its eval gate (a code constant) open since 2026-12-02 (ADR-0087) and its job seeded disabled: nothing in production runs a pass until the owner enables `research_pass`, a step of the daily edition skipped while disabled; its cards stay hidden from readers behind the card gate: the pool tables (a fact checked once, demotion a status, refs `S2F3`), passes, article versions (one current, a partial index `check:migrations` guards) and pass boxes, the old run tables left as history, the lazy legacy import, the input loader, the first pass's steps (the pool's queries, pages and judged facts never redone; cards never fail a pass), the later pass (a section rewritten only when a fact found since makes it wrong or substantially different, one citing a demoted fact always, the rest byte for byte; a newer value supersedes rather than demotes; the checked Update note or its fixed line; `update_failed` keeps the article; cards kept when the pool did not change), versions' `draft` column, undo and revert, the shared meter and ceilings, the one cap with research runs, running a pass (`researchPassLifecycle.ts` the only writer of the pass row, a fence test holds it; claim under the lock, one second attempt, cut-off and skipped passes), the self-applying fenced apply (a first pass on a published story is an Update), the job and publish gate, the one-switch rule, how the switch stays off, the admin routes, the public `updates` field, the cards a pass writes (served over the context runs'), the admin's pass view, "Research again" and "Undo this update" (shown only while the step is on), the story page's Updates (section, header link, marks, `dateModified`), the evals that replay it |
| `overviews.md` | Ongoing-story overviews, the `link_overviews` step after publishing, shipping as a timeline of our stories (ADR-0084: `OVERVIEW_EVAL_GATE` open, nothing of research passes' read; the job, seeded disabled, enabled in production by the owner; "Where this stands" off behind its own gate, `OVERVIEW_STANDS_GATE`: not written, not served): the four tables (`overviewLifecycle.ts` the only writer, a fence test holds it; one active entry per story, one current stands per overview, both partial indexes guarded by `check:migrations`), owed stories (no settling `link` decision; backlog then night, oldest first), candidates as of each story's date (exact distances, research's earlier stories, cluster members; pure grouping), the link confirmation with quotes code checks, founding by two agreeing calls from two stories that each report an occurrence, ordered writes with the stale requeue at once, a story's wait for an established overview's re-center or a later partner, and conflicts; the upkeep after linking (development time vs wall clock vs today; closing only by fading or an editor's Close, the END_EVENT a turning-point marker, the status machine, bursts that freeze, demote-only reviews and the never-applied monthly audit, "Where this stands" from members' pool facts with no repair round); the job's four parts in `GOES_ON_PAST_FAILURE`; the linking and upkeep evals in a sandbox; the admin's pages and the story's Overview block, the editor's actions and Undo (change sets applied only while their rows hold `before`; what an Undo restores is locked against later reviews); what readers get once it is on (public: ongoing, not hidden, a published active entry; nothing read while off): `/ongoing` and `/ongoing/<slug>` (the timeline with each story's summary), the stories' `overview` field on every path (`withOverview`), the caches emptied on link-removing writes, the sitemap and link previews, the reader's report queuing a review at most once a week |
| `glossary.md` | The fully automatic glossary (ADR-0088), the `build_glossary` step, last in the daily edition, seeded disabled: its enabled flag is the one switch for writing and for readers; naming per story, synonym grouping, entries once a term reaches 3 stories in 90 days (one search, research's extraction and fact check, at least 2 sentences or `too_few`, final), placement (text lookup and named terms, then the strict "helps" call), retirement; the tables; what readers get (story pages, `/glossary`, `/glossary/<slug>`, sitemap, link previews, the placeholder AI label); the admin's removals; measured costs |
| `client/.context/skeletons.md` | Skeleton components for loading states (prevents CLS) |

## Memory

All project memory lives in this `CLAUDE.md` file. Do not use or update the auto-memory file under `~/.claude/projects/`.

## Maintaining This File

Before restructuring or adding to this file, review [Anthropic's best practices](https://code.claude.com/docs/en/best-practices) (see "Write an effective CLAUDE.md"). Key rule: for each line, ask "would removing this cause Claude to make mistakes?" If not, cut it or move it to a `.context/` file.
