# Deployment

Render.com runs three services: the PostgreSQL database, the backend web service (root `server/`) and the frontend static site (root `client/`). The root `render.yaml` blueprint owns the two services' settings: names, the backend's region and plan, custom domains, commands, root directories, health check, rewrite order and the environment variables production sets. Its service-level settings mirror Render's own export of the live services (backend `actually-relevant-api`, Frankfurt, plan `starter`, domain `api.actuallyrelevant.news`; static site `actually-relevant`, domains `actuallyrelevant.news` and `www.actuallyrelevant.news`, `onrender.com` subdomain disabled), because Render's docs say that on adoption every setting the file leaves out is overridden by its default. Each variable is in one of two modes:

- **A fixed `value:`** for settings that are not secret and are the same on every host: `NODE_ENV=production`, `TRUST_PROXY=2` and `NODE_VERSION=22.23.4` (both services). A sync writes it over the dashboard, so it must equal what production runs. One switch is fixed too, `SIMPLE_ANALYTICS_EVENTS_ENABLED=true` (usage counting, `.context/public-website.md`), so that it went live with its deploy (owner, 2026-11-07); turn it off in the file, not the dashboard.
- **`sync: false`** for secrets (including `FEEDBACK_IP_HASH_SECRET`), canonical addresses (`FRONTEND_URL`, `API_URL`, `VITE_API_URL`), the other switches (`SUBSCRIPTIONS_ENABLED`, `*_AUTO_POST_ENABLED`, `AUTH_COOKIE_SAMESITE`) and values production sets that the repository cannot see (`CONCURRENCY_CRAWL_FEEDS`, `CONCURRENCY_CRAWL_ARTICLES`). Their values live in the dashboard.

The dashboard also holds the database, which the blueprint deliberately leaves out. It is AR's own instance, not the shared side-project one (it is the heaviest project, and storage is per instance): PostgreSQL with pgvector 0.8.0, storage raised from 1 GB to 5 GB on 2026-11-02, when 900 MB were used (779 MB database, 759 MB of it `stories`: 74,106 stories, 14,494 with a vector, 2,534 published). `server/src/blueprint.test.ts` holds `render.yaml`, `.node-version`, `server/env.example` and `client/env.example` to the variables the code reads (a source scan of `process.env.NAME`, `env("…")` in the Prisma schema, and `import.meta.env.VITE_*` in the client), and checks that the backend lists the domain the rewrites target. A new variable goes into the code, `server/env.example` (or `client/env.example`) and `render.yaml` together, or into one of the test's three exclusion lists with its reason: `NOT_IN_BLUEPRINT` (`PORT`, `SCHEDULER_ENABLED`), `RUNS_ON_ITS_CODE_DEFAULT` (the tunables in `config.ts`) or `NOT_SET_IN_PRODUCTION` (`SITE_URL`, `CLIENT_URL`, `PUBLIC_API_KEY`, `FORM_TOKEN_SECRET`, `PLUNK_FROM_NAME`, `EXTRACTION_API`, `WEBHOOK_URL`, `LOG_LEVEL`: production did not set them as of 2026-10-13, and each read treats an empty value like an unset one). Setting one of those in production means moving it into `render.yaml`. Decision records: [ADR-0036](decisions/0036-fixed-values-and-blueprint-test.md) (superseding [ADR-0034](decisions/0034-render-blueprint.md)), [ADR-0038](decisions/0038-mirror-render-service-settings.md) (domains and plan in the file, replacing that part of ADR-0034 and ADR-0036), [ADR-0035](decisions/0035-database-outside-blueprint.md).

**A bad override value refuses the deploy.** Every env override in `server/src/config.ts` goes through a parser that throws at startup on a value it cannot read (`parseWholeNumber`, `parseFraction`, `parseOneOf`, `parseEffort`, `parseSameSite`, `parseTrustProxyHops`, `parseJobLeaseTiming`): a typo such as `AUTH_REFRESH_REUSE_GRACE_MS=60s` stops the new instance at boot, so Render keeps the old one serving, instead of running degraded with `NaN`. Unset or empty means the code default. `config.test.ts` checks that no override is read with a bare `parseInt`/`parseFloat`. A new numeric setting uses one of these parsers.

**`config.ts` is the only reader of `process.env`** in server application code (scripts and test helpers aside), with one default per variable (`siteUrl` and `apiUrl` feed every setting built on them). A setting its callers read at call time, such as a secret or `NODE_ENV`, is a `get` property there (`config.auth.jwtSecret`, `config.isProduction`), so tests can still set the variable after import.

**The blueprint is connected.** It was adopted on 2026-10-13 as blueprint `actually-relevant`, with both services associated to it. The only setting the adoption changed was the backend's shorter build command (below); the rewrites for `/sitemap.xml` and `/podcast.xml`, `/health`, the `/health/client-ip` check, admin login and the custom domains were verified afterwards. Render now syncs the file on every push to `main`, so for every field it declares, `render.yaml` is the source of truth, not the dashboard.

**Deploy from `main`, once CI passes, triggered by CI.** Both services set `autoDeployTrigger: "off"` (quoted: a bare `off` is a YAML boolean), so Render never deploys on its own. The `deploy` job of `.github/workflows/ci.yml` waits for the `server` and `client` jobs on a push to `main` and then calls both services' deploy hooks for that commit (ADR-0054, which replaces ADR-0047's `checksPass` trigger; see "CI gate" below). Both services then deploy at the same time and in no guaranteed order. A green push to `main` is therefore a production release: the backend build runs `prisma migrate deploy`, so every migration committed since the last deploy is applied to the production database. Nothing is staged in between beyond the CI run itself (about as long as the slower job). A change that needs the backend live before the frontend (a new endpoint the client calls, a required env var) must keep the new client working against the old backend for the minutes in between, or land in two pushes. On the static site, `VITE_*` values are baked in at build time, so changing one needs a rebuild. Story pages (`/stories/*`) are served through the backend since 2026-10-19, which fetches the static site's `index.html` and caches it for 60 seconds: for up to that long after a client deploy they can name the previous build's assets, and while the backend is down story pages are down too. Since 2026-11-05 newsletter issue pages, podcast transcripts, topic pages other than the four prerendered ones and `/newsletter/archive` go through it as well, with the same 60-second shell and the same dependency (`.context/seo.md`, "Link previews") (ADR-0040, `.context/seo.md`, "Story link previews").

**Why CI triggers the deploys.** Each service has a root directory (`server/`, `client/`), and Render's own auto-deploy skips a service, silently, when the head commit of a push changes nothing under it; earlier commits in the same push don't count. Under `checksPass` that left a service undeployed twice (2026-10-28 to 2026-10-30, and again after a push whose last commit touched only `server/` while earlier ones changed `client/`), and a change confined to `shared/` or `scripts/` deployed neither. The deploy hook has no such rule: every green push to `main` deploys both services, whatever it touched, docs-only pushes included (a rebuild of the same code).

| Service | Root | Build command (in `render.yaml`) |
|---------|------|----------------------------------|
| Backend (web service) | `server` | `npm install --include=dev && npx prisma generate && npx prisma migrate deploy && npm run build` |
| Frontend (static site) | `client` | `npm install && npm run build` |

Until the adoption, production's dashboard command, as exported on 2026-10-13, carried a leftover step between `generate` and `deploy`: `npx prisma migrate resolve --applied 20260209120000_add_feed_region`, most likely from February, when the plan that added that migration had its SQL run by hand in pgAdmin and then marked as resolved (`.plans/completed/2026-02-09_seo-landing-pages.md`), though automated migrations had started on 2026-02-03; the repository holds no record of the dashboard edit itself. `render.yaml` leaves it out on purpose (2026-10-13): the migration is recorded as applied in production, so `migrate deploy` skips it either way, and on a fresh database the step would mark it applied without running it. The adoption's sync wrote the file's command over the dashboard's.

## CI gate

`.github/workflows/ci.yml` runs on every pull request and on every push to `main`, with no path filter (pushes to other branches run only through their pull request). Its two check jobs are GitHub check runs named `server` and `client`, and a third job, `deploy`, runs only on pushes to `main`; what each runs, how to run it locally, and the triggers, cancelling and minutes are in `ci.md`:

- **`server`:** the migration check, Prisma generate, type-check, lint, format check, the unit and PostgreSQL integration tests in one coverage run with the floor (against a `pgvector/pgvector:pg17` service), `npm run build`, and the production-dependency audit.
- **`client`:** type-check, lint, format check, unit tests with the coverage floor, `npm run build` including the prerender, and the audit. The prerender launches the Chrome that `npm ci` downloads for puppeteer, with `--no-sandbox` (`vite.config.ts`), so it runs on `ubuntu-latest` without system packages.

The audit can turn `main` red with no code change, when a new advisory is published; nothing deploys until a commit fixes or allowlists it (`ci.md`, "Dependency audit").

The builds are the same scripts Render runs. CI does not run `prisma migrate deploy` against anything but its throwaway test database, so a migration that fails only on production data still fails in the Render build, after CI.

**The `deploy` job (ADR-0054).** It runs only on a push to `main`, `needs: [server, client]`, so it starts only when both are green and is skipped when either fails. It then:

1. Fails red, deploying nothing, if either repository secret is missing, naming the missing one: **`RENDER_DEPLOY_HOOK_API`** (backend `actually-relevant-api`) and **`RENDER_DEPLOY_HOOK_WEBSITE`** (static site `actually-relevant`).
2. Deploys nothing, with a notice, if `main` has moved on since this run's commit: the newer commit's own run deploys it, and it contains this one. Deploy jobs run one at a time (concurrency group `render-deploy`, not cancelled), so a run that finishes late cannot roll production back to an older commit. A queued deploy job that a newer one replaces shows as cancelled; that is expected.
3. Calls each hook with `ref=<commit SHA>` (Render's deploy-hook parameter for Git-backed services), so Render builds exactly the commit CI checked, not whatever `main` is by then. HTTP 200 (started) and 202 (queued behind a running deploy) pass; anything else, such as 404 for a regenerated hook URL or 409 for a suspended service, turns the job red with the status and the secret's name, and the other service is still called.

The hook URL is the credential (it carries the service's key), so the job never prints it, GitHub masks it in logs, and it is never written into the repository. A regenerated hook (Render: service → Settings → Deploy Hook → Regenerate) must be pasted into its secret again.

**Setting up the secrets, before the commit that switches to `off` reaches `main`.** For each service, Render dashboard → the service → **Settings** → **Deploy Hook**: copy the URL (`https://api.render.com/deploy/srv-…?key=…`). In GitHub, **Settings → Secrets and variables → Actions → New repository secret**: `RENDER_DEPLOY_HOOK_API` for `actually-relevant-api`, `RENDER_DEPLOY_HOOK_WEBSITE` for `actually-relevant`. The order matters: the push that carries `autoDeployTrigger: "off"` is synced to both services, and from then on only the hooks deploy. If the secrets are missing, that push and every later one deploy nothing (the `deploy` job is red with the names); add them and **Re-run failed jobs** on the newest `main` run.

**Nothing else gates a deploy.** Render no longer reads GitHub checks, so another app's check on a commit (a Dependabot run, a bot) neither blocks nor allows a deploy; only `server` and `client` do, through `needs`. The workflow must keep running on every push to `main`: a path filter or a `[skip ci]` commit has no run and is never deployed (a later green push carries it).

**When CI is red on `main`.** Nothing deploys; production keeps the last green commit. The fix is a new commit on `main` that turns CI green, and its deploy then carries everything since the last deploy, migrations from the red commit included. A flaky run can be re-run from the Actions tab (**Re-run failed jobs**): once `server` and `client` are green the `deploy` job runs, provided `main` has not moved on. A red `deploy` job alone (a Render outage, a stale hook) is fixed and re-run the same way; the checks are not repeated. **Manual Deploy → Deploy latest commit** on a service still works and does not wait for checks, so use it only on a commit whose checks you have seen pass, or deliberately to ship a hotfix past a broken check. A Blueprint sync that changes a service setting may redeploy the service whatever the checks say (a known Render issue reported in its community forum, not verified here), so watch the first push of a `render.yaml` change.

**Holding a rollback.** A Render **Rollback** keeps production on the older deploy only until the next green push to `main`, whose `deploy` job deploys the new head as usual. To hold it longer, don't push to `main`, or delete that service's hook secret, so the `deploy` job fails red and deploys nothing until it is restored.

**Requiring CI before merging (GitHub setting, not in code).** The `deploy` job waits for the checks on `main`; the GitHub ruleset stops a red pull request from being merged. The repository already has one active branch ruleset on `main`, **`no-nonsense-main`** (it blocks deleting `main` and force-pushing to it). Extend that ruleset rather than creating a second one: **Settings → Rules → Rulesets → `no-nonsense-main`**, enable **Require status checks to pass** and add the checks `server` and `client` (source GitHub Actions), add **Repository admin** under **Bypass list**, and optionally **Require branches to be up to date before merging**. This rule also refuses a direct push to `main` whose commit has no passing checks, which is every direct push, so it effectively requires pull requests. The **Repository admin** bypass is what keeps direct pushes to `main` possible; each bypassing push then prints `remote: Bypassed rule violations for refs/heads/main`, which is expected with this rule and does not by itself mean a pull-request rule was broken. Check what is set with `gh api repos/OdinMB/actually-relevant/rules/branches/main` (a `required_status_checks` rule lists the two contexts; on 2026-10-25 it listed only `deletion` and `non_fast_forward`). The classic alternative is **Settings → Branches → Add branch protection rule** for `main` with **Require status checks to pass before merging** and the same two checks. Rename a job in `ci.yml` and the rule waits for a check that never comes, so change both together.

## Why the builds install devDependencies and pin `tsc`

On 2026-09-24 chosenpath's Render build broke (fixed in chosenpath commit `100c457`): Render installed with devDependencies omitted under `NODE_ENV=production`, so the build's bare `tsc` fell through to a global TypeScript 7 on Render's PATH, which rejects options such as `baseUrl` (the client tsconfig uses it). Here the backend runs with `NODE_ENV=production` too, and both builds need devDependencies: with them omitted, npm still installs TypeScript (and, in `server/`, the Prisma CLI, both optional peers of `@prisma/client`), but not the type packages (`@types/*`, Vite's and Vitest's types), so `tsc` fails with type errors. Rehearsed on 2026-09-25: the old client build fails that way under `NODE_ENV=production`, and so does the backend when its build command lacks `--include=dev`.

So both `build` scripts start with `node ../scripts/install-dev-deps.mjs`, which runs `npm install --include=dev` in the package, whatever the build command in `render.yaml` is (the script also sidesteps an npm quirk on Windows, described in the file). Then they call `node node_modules/typescript/bin/tsc`, never bare `tsc`, and print its version first: a missing install fails loudly instead of silently using another compiler, and the Render log shows which compiler ran. Upgrade TypeScript through the lockfiles, not the platform's PATH.

The backend's `npx prisma` steps run before `npm run build`, so they rely on the `render.yaml` build command's own `npm install --include=dev`. Keep it: without it they currently still find the lockfile's Prisma through `@prisma/client`'s optional peer dependency, but if that ever changes, `npx` would fetch `prisma@latest` instead.

On success the build logs show:

- Both services, near the top: Render's Node line, `Using Node.js version 22.23.4 (from NODE_VERSION)` or similar on the backend and `Installing Node.js version 22.23.4...` on the static site. Any other version means `NODE_VERSION` differs from `.node-version`.
- Backend: `✔ Generated Prisma Client (v6.19.3)`, then `> node ../scripts/install-dev-deps.mjs && node node_modules/typescript/bin/tsc --version && node node_modules/typescript/bin/tsc`, npm's install summary (`up to date` after the build command's own install), and `Version 5.9.3`.
- Frontend: `> node ../scripts/install-dev-deps.mjs && node node_modules/typescript/bin/tsc --version && ...`, npm's install summary, `Version 5.9.3`, then `vite v7.3.5 building client environment for production...`.

The versions are the lockfiles' (`client/package-lock.json`, `server/package-lock.json`); a different version in the log means the lockfile changed.

## Node version

Both services run one exact Node version, `22.23.4`. It was first pinned on 2026-10-12 at `22.22.0`, the version production then ran (until then Render's default, which changes over time), and raised on 2026-10-23 to `22.23.4`, the first 22.x release whose built-in root store (NSS 3.131.1) drops "emSign ECC Root CA - G3" after the eMudhra intermediate key compromise. Node trusts the root list compiled into its binary, so this certificate fix reaches production only through a Node upgrade, never through npm packages. Stay at or above `22.23.4` on the 22 line. Two places carry it, and `server/src/blueprint.test.ts` checks that they agree:

- **`NODE_VERSION`, a fixed value on both services in `render.yaml`.** Render reads it before any version file, so it holds whatever Render does with a `rootDir` (Render's docs do not say whether `.node-version` is read from the repository root or from `server/` and `client/`; not verified).
- **`.node-version` at the repository root,** for local tools (fnm, nvm, Volta, asdf).

An upgrade changes `.node-version` and both `NODE_VERSION` values in one commit; the sync carries them to the dashboard. Use an exact `major.minor.patch`: a major-only pin lets Render move minor versions under production.

## Scheduler during deploys

A zero-downtime deploy runs the old and the new backend side by side for a while, both with the scheduler on. The job lease on each `job_runs` row (ADR-0017, `.context/scheduler.md`, "Overlap prevention") keeps them from running the same job at once: a boot catch-up on the new instance while the old one's cron run is mid-flight is skipped quietly. The old instance releases its leases on SIGTERM; one killed without that release blocks its jobs for at most the lease length, 2 minutes by default (`JOB_LEASE_SECONDS`, renewed every `JOB_LEASE_RENEW_SECONDS`, 30; ADR-0020). Neither needs setting on Render. A run the old instance cuts off at its drain deadline is recorded as interrupted, and the new instance's second sweep, about 2.5 minutes after its boot, resumes it if it is a pipeline job (`.context/scheduler.md`, "Interrupted runs"). Any extra process pointed at the production database (a one-off shell, a second service) should run with `SCHEDULER_ENABLED=false`, so that it schedules nothing; its admin Run button still works, fenced by the same lease.

## ffmpeg on the backend

The podcast assembles its MP3 with `ffmpeg-static` (exact version `5.3.0` in `server/package.json`), whose install script downloads a static ffmpeg binary (about 76 MB on Linux) into `server/node_modules/ffmpeg-static/` during `npm install`. Render's native Node runtime has no system ffmpeg, so a build that skips install scripts (`--ignore-scripts`) would leave the podcast unable to reach `ready` ("ffmpeg binary not found"). Measured on Render on 2026-10-06: joining and loudness-normalising a 5-minute episode took 16.5 s with a 73 MB ffmpeg peak, well inside the instance's memory. The podcast's environment variables (`ELEVENLABS_API_KEY`, `BUNNY_STORAGE_ZONE`, `BUNNY_STORAGE_PASSWORD`) are described in `.context/podcast.md`.

## Switch map

What runs in production is decided in three places: environment variables on the API service (a `sync: false` value is edited on its Environment page, which restarts the service; a fixed `value:` changes only through `render.yaml`), job rows on the admin's Jobs page (live at once, no deploy; enabling is refused while a check in `server/src/jobs/jobEnableChecks.ts` fails, and the refusal names what is missing) and code constants (paths below under `server/src/`), which only a commit and a deploy change (a test can open or close a gate with `vi.mock`; nothing at run time can). The table lists every switch of a feature with the credentials it needs; tuning values are in `server/src/config.ts`. It gives a production value only where the repository records one; the others are on the Environment page and the Jobs page. Nothing stops on cost but the caps named under "Spends": spending warning levels only warn (`scheduler.md`, "Spending"), and a job's Flex switch changes the price of its model calls, not what runs (`scheduler.md`, "Cost and flex"). Not in the table: the other jobs their migrations seed enabled (the four chains `intake_chain`, `daily_edition_chain`, `newsletter_chain` and `podcast_chain`, and `cleanup_old_stories`, `poll_plunk_activity` and `send_queued_confirmations`), and the core pipeline's steps, crawl to publish, which a new database gets from `seed-jobs.ts`, switched off (README, "Fresh Install"; `scheduler.md`, "Registered Jobs").

| Switch | Where | Unset or seeded | What it does | Spends |
|---|---|---|---|---|
| `SCHEDULER_ENABLED` | env, never in `render.yaml` | on | `false` (or `0`, `no`, `off`) schedules no job in that process: for a second process against the production database, whose Run buttons still work (`scheduler.md`, "Disabling the scheduler") | nothing of its own |
| `TAVILY_API_KEY`, with the `research_stories` job | env, `sync: false`; Jobs page | unset: research off; the job on from its migration | Story research: editors' Research and the nightly research step, which applies its verdicts. `build_story_context` and `research_pass` cannot be enabled without the key, and the glossary's entries search through it ("Story research key", below) | Tavily and OpenAI; research runs and passes stop at `RESEARCH_MONTHLY_CAP_USD` (code default 30 a UTC month) |
| `build_story_context` job | Jobs page | seeded disabled | Context cards for the night's researched stories before publishing, and for published ones still owed; enabling `research_pass` switches it off (`story-context.md`, "The step") | Tavily and OpenAI, with no budget that stops it ($20 warning level) |
| `research_pass` job | Jobs page | seeded disabled; `research-passes.md` records it not yet enabled | Research passes in place of `research_stories` and `build_story_context`, which enabling it switches off: each selected story's pass applies itself, and publishing waits for it up to two hours (`research-passes.md`, "The job and the gate") | Tavily and OpenAI, within research's monthly cap, which it shares |
| `link_overviews` job | Jobs page | seeded disabled; **enabled in production by the owner** (by 2026-12-02) | Links each published story into an ongoing story, keeps the ongoing stories up, and shows the public ones to readers (`/ongoing`, the stories' `overview` field) (`overviews.md`) | OpenAI, about $4-8 a month by the plan's estimate ($10 warning level) |
| `build_glossary` job | Jobs page | seeded disabled; **enabled in production by the owner** (by 2026-12-08) | Names terms, writes glossary entries and places them beside stories; readers see them on story pages and `/glossary` (`glossary.md`, "The switch") | OpenAI and Tavily: about $2-4 for the archive's backfill, well under $1 a month after it ($10 warning level) |
| `generate_newsletter`, `publish_newsletter` jobs | Jobs page | seeded disabled | The Saturday issue and its test email; publish then sends it live to every subscriber, once, and cannot be enabled without `PLUNK_SECRET_KEY`; without `PLUNK_TEST_SEGMENT_ID` (`sync: false`) the test email is refused, so generate fails every week and publish never sends, since it sends only after a test of the current HTML (`newsletter-podcast.md`, "Automated generation" and "Automated sending") | Plunk sends; OpenAI for the story selection |
| `PLUNK_FULL_EDITION_SEGMENT_ID` and `PLUNK_UPLIFTING_SEGMENT_ID`, with the `generate_uplifting_newsletter` and `publish_uplifting_newsletter` jobs | env, `sync: false`; Jobs page | unset: one edition; the jobs seeded disabled | Both ids together (startup refuses one alone) open the two editions: a choice at signup, the full issue to its own segment, and the uplifting jobs can be enabled (`newsletter-podcast.md`, "Editions") | Plunk sends; OpenAI only in a week of more than 10 uplifting stories |
| `SUBSCRIPTIONS_ENABLED` | env, `sync: false` | closed (anything but `true`) | Opens newsletter signups with double opt-in; production also needs `TURNSTILE_SECRET_KEY`, without which every signup is refused (`subscription.md`, "The Switch") | Plunk sends, within the per-address and hourly limits |
| `generate_podcast`, `publish_podcast` jobs | Jobs page | seeded disabled | The Friday episode, written, voiced and published on Saturday at 07:00 Berlin; neither can be enabled while a podcast setting is missing (voices, `ELEVENLABS_API_KEY`, `BUNNY_STORAGE_ZONE`, `BUNNY_STORAGE_PASSWORD`) (`podcast.md`, "Automation") | OpenAI; the ElevenLabs plan's characters, capped by `config.podcast.monthlyTtsCharCap` (44,000 a month for both shows); Bunny storage |
| `PODCAST_UPLIFTING_ENABLED`, with `PODCAST_UPLIFTING_COPY_CONFIRMED` and `config.podcast.uplifting.artworkUrl` | env, `sync: false`; code (`lib/aiLabelCopy.ts`, `config.ts`) | `false`; `false`; empty | The three together open the Actually Uplifting podcast: its page and feed, and its two jobs (seeded disabled) can be enabled (`podcast.md`, "Actually Uplifting show") | as the weekly show, under the same character cap |
| `social_auto_post` job, with `BLUESKY_AUTO_POST_ENABLED` and `MASTODON_AUTO_POST_ENABLED` | Jobs page; env, `sync: false` | seeded disabled; each `false` unless `true` | Posts stories to each channel whose variable is `true` and whose credentials are set: `BLUESKY_HANDLE` and `BLUESKY_APP_PASSWORD`, `MASTODON_URL` and `MASTODON_TOKEN`, all `sync: false` (`bluesky.md`, `mastodon.md`) | OpenAI (each post's text) |
| `bluesky_update_metrics`, `mastodon_update_metrics` jobs | Jobs page | seeded disabled | Poll each platform's API for the engagement counts of our posts, with the same credentials | none |
| `DIFFBOT_TOKEN` (or `PIPFEED_API_KEY` with `EXTRACTION_API=pipfeed`) | env, `sync: false` | unset: the tier is skipped | The crawl's third extraction tier, for an article the first two could not read (`content-extraction.md`, "Tier 3: External API") | that API's plan |
| `DEDUP_ENABLED` | env, not in `render.yaml` (runs on its code default) | on | `false` skips story dedup (`dedup.md`, "Configuration") | OpenAI while on |
| `FEEDBACK_IP_HASH_SECRET` | env, `sync: false` | unset: every feedback submission is refused with 503 | The feedback form accepts submissions ("Client IPs behind Cloudflare and Render", below) | nothing |
| `NTFY_TOPIC`, `NTFY_TOKEN` | env, `sync: false` | unset: no push | Owner notices pushed to phone and desktop, per kind as set in the admin, one by one or in the weekly digest sent on Monday mornings ("Owner push (ntfy)", below) | the owner's ntfy.sh Supporter account (until 2027-12-12) |
| `WEBHOOK_URL` | env, not in `render.yaml` | unset; not set in production as of 2026-10-13 | Every owner notice is also forwarded to the webhook (`admin-notices.md`) | nothing |
| `PUBLIC_API_KEY` | env, not in `render.yaml` | unset; not set in production as of 2026-10-13 | A partner sending the key gets ten times the public API's rate limit and no other access (`authentication.md`) | nothing of its own |
| `SIMPLE_ANALYTICS_EVENTS_ENABLED` | env, fixed in `render.yaml` | code default `false`; `true` in production | Anonymous usage events for widget loads and outside API calls (`public-website.md`, "Usage counting") | nothing (Simple Analytics' free plan) |
| `OPENAI_BASE_URL` (or `OPENAI_API_BASE` while it is unset) | env, not in `render.yaml` (for forks) | unset: OpenAI, flex offered; assumed unset in production, whether it is set is open question q5 (`ai-transparency.md`, §11) | Sends the chat models, and embeddings unless they have their own server, to another OpenAI-compatible server (`llm-analysis.md`, "Using another provider"). Read by our code (`lib/openaiEndpoints.ts`) and passed to the clients explicitly; the OpenAI SDK reads `OPENAI_BASE_URL` and LangChain `OPENAI_API_BASE`, then `OPENAI_BASE_URL`, on their own (verified in their sources, 2026-12-28), so before this was read by our code a value already redirected the calls. A value naming `api.openai.com` changes nothing and keeps flex; another host means flex is never requested; a malformed value, credentials in it, or plain http to a public host stops startup | that server's prices; another provider's models count as unpriced ($0) |
| `OPENAI_EMBEDDINGS_BASE_URL` | env, not in `render.yaml` (for forks) | unset: where the chat models go (OpenAI by default) | Embeddings' own OpenAI-compatible server, under the same rules; flex is never requested for embeddings anywhere. On another host than the chat models', startup is refused without `OPENAI_EMBEDDINGS_API_KEY` | that server's prices |
| `OPENAI_EMBEDDINGS_API_KEY` | env, not in `render.yaml` (for forks) | unset: `OPENAI_API_KEY` | Embeddings' own key; required when they go to another host than the chat models, so that the chat key is never sent there | — |
| `OVERVIEW_EVAL_GATE` | code, `services/overviewGate.ts` | open (`null`) since 2026-11-28 | A reason string switches `link_overviews` off and refuses enabling it, whatever its row says (`overviews.md`, "How the switch stays off") | — |
| `OVERVIEW_STANDS_GATE` | code, `services/overviewStandsGate.ts` | closed | `null` writes and serves "Where this stands" on ongoing stories, which waits for research passes (`overviews.md`, "Where this stands") | OpenAI |
| `PASS_EVAL_GATE` | code, `services/researchPassGate.ts` | open (`null`) since 2026-12-02 | A reason string stops research passes: `research_pass` cannot be enabled and editors' passes are refused (`research-passes.md`, "How the switch stays off") | — |
| `CARD_EVAL_GATE` | code, `services/cardGate.ts` | closed | `null`: research passes build context cards again and readers see them (`research-passes.md`, "The cards a pass writes") | Tavily and OpenAI |
| `BACKGROUND_ON` | code, `services/researchPassBackground.ts` | `true` | Each research pass writes a Background section (`research-passes.md`, "Background") | OpenAI |

## Story research key

`TAVILY_API_KEY` on the API service (`sync: false` in `render.yaml`, set in the dashboard) is the only switch of story research, the admin action and the pipeline step (`.context/story-research.md`): set, editors can start and apply runs within `RESEARCH_MONTHLY_CAP_USD` (code default 30, no `render.yaml` entry), and the `research_stories` job (enabled by default, switched on and off on the Jobs page) applies its verdicts and holds publishing for the stories selected less than two hours ago that it still owes; removed, research is off, the research step and its publish gate stop, and the admin says so. `RESEARCH_PIPELINE_PER_RUN` (code default 20, no `render.yaml` entry) caps the stories a run researches.

No other variable changes what research does (owner decision 2026-11-14: "Env vars should not be needed to get intended default behaviors"). The former switches `RESEARCH_APPLY_ENABLED` and `RESEARCH_PIPELINE_MODE` are read by nothing, and their `render.yaml` entries are gone; values left on the API service's Environment page are inert and can be deleted there.

## Owner push (ntfy)

`NTFY_TOPIC` and `NTFY_TOKEN` on the API service (`sync: false` in `render.yaml`, set in the dashboard) switch on the push of owner notices to the owner's phone and desktop (`.context/admin-notices.md`, "Push"): a topic on the owner's ntfy.sh account, on the Supporter plan until 2027-12-12, and that account's access token. The topic is not reserved, so anyone who knows it can read it: it must be long and random (for example 32 random characters) and written nowhere but the dashboard (ADR-0090). Without a topic nothing pushes, the weekly digest job included, and the admin's push settings page says "Not configured". `NTFY_URL` (default `https://ntfy.sh`) is in the blueprint test's `RUNS_ON_ITS_CODE_DEFAULT`. Which kinds push, how loudly and whether one by one or in the weekly digest is set per kind in the admin, not in the environment.

## Client IPs behind Cloudflare and Render

Requests reach the backend through Cloudflare and then one or more of Render's internal proxies. Express derives `req.ip` from `X-Forwarded-For` (XFF) by trusting a fixed number of hops, `TRUST_PROXY` (`config.trustProxyHops`, default 1). With N hops, `req.ip` is the entry N steps left of the socket address: for XFF `a, b, c`, N=1 gives `c`, N=2 gives `b`. Every rate limiter (search, which pays for embedding calls; subscribe; feedback; login; refresh; the general and expensive-op limiters) keys on `req.ip`, and feedback stores an HMAC-SHA256 of it keyed by `FEEDBACK_IP_HASH_SECRET` as `ipHash` ([ADR-0037](decisions/0037-feedback-ip-hmac.md); without the secret every feedback submission gets a 503 and nothing is stored; rows from before 2026-10-12 keep unkeyed hashes that never match new ones). So the count matters both ways:

- **Too low:** `req.ip` is a proxy address and visitors share every bucket. That is a cost and availability problem.
- **Too high:** a visitor picks their own bucket by sending `X-Forwarded-For`, because Cloudflare appends to a client-sent XFF rather than replacing it. That silently bypasses every limit.

`TRUST_PROXY` accepts only a plain non-negative integer; anything else (`true`, an address list, `2abc`) stops startup, so on Render the previous deploy keeps serving. No Render document gives the count; reports from Render users suggest 2 or 3. Decision record: [ADR-0033](decisions/0033-trusted-proxy-hop-count.md).

**The check.** `GET /health/client-ip` returns the caller's own view of their request (`ip`, `cloudflareIp` from `CF-Connecting-IP`, raw `forwardedFor`, `trustProxyHops`, `matchesCloudflare`) with `Cache-Control: no-store`, and stores and logs no address. Cloudflare sets `CF-Connecting-IP` and overwrites any value a visitor sends, so it is the ground truth. One request with a spoofed header tests both directions:

```bash
curl -s -H "X-Forwarded-For: 203.0.113.7" https://<backend-host>/health/client-ip
```

- **Correct count:** `matchesCloudflare: true`.
- **Too low:** `ip` is a proxy address and `matchesCloudflare` is `false`.
- **Too high:** `ip` is `203.0.113.7` and `matchesCloudflare` is `false`.

The right count is the position of `cloudflareIp` in `forwardedFor`, counted from the right with the rightmost entry as 1. Run the check against both hostnames the backend answers on, the `onrender.com` one and the custom API domain, `api.actuallyrelevant.news` (ADR-0019). If they need different counts, no single value is right; make the backend reachable through one path only rather than picking a compromise.

**Rollout, and again after any change of domain, proxy or Render plan:**

1. Deploy. With the default of 1, behavior is unchanged.
2. Run the `curl` above against both hostnames. Expect `matchesCloudflare: false` and an `ip` that is not your own. Count `cloudflareIp`'s position in `forwardedFor` from the right.
3. Set `TRUST_PROXY` to that count (expect 2 or 3). It is a fixed value in `render.yaml`, `"2"` since the measurement on 2026-10-12 on both hostnames (XFF `spoof, client, cloudflare-edge`): change it there, and the sync redeploys the backend.
4. Run the `curl` again against both hostnames. Expect `matchesCloudflare: true`, and `ip` must not be `203.0.113.7`.

## Changing deployment settings

- **Edit `render.yaml`, not the dashboard,** for any field the file declares. A dashboard edit to a declared field is overwritten on the next sync.
- **A new variable** goes into the code, `server/env.example` and `render.yaml` together, or into one of the blueprint test's exclusion lists; the test fails otherwise. In `render.yaml` it takes a fixed `value:` only if it is not secret and is the same on every host, and `sync: false` otherwise. A `sync: false` value is set by hand on the service's Environment page: Render prompts for those only when the blueprint is first created, never on later syncs. Say so in the commit that adds one.
- **Never delete a service the blueprint manages** to start over: the next sync recreates it. Disconnect the blueprint first; disconnecting deletes nothing. After a disconnect, the dashboard is the source of truth until the runbook below is run again.
- **Optional check before pushing:** `render blueprints validate render.yaml` (Render CLI v2.7.0+, logged in; exits non-zero on failure). The blueprint test covers the variables and placeholders; this checks the file against Render's schema. The file's first line points editors with the YAML extension at Render's schema.
- Field semantics: Render's [blueprint spec](https://render.com/docs/blueprint-spec).

## Adopting the services into the blueprint

The first adoption ran on 2026-10-13 (above). This is the procedure for any re-adoption after a disconnect. Allow 30 minutes and watch both services. Render matches a blueprint entry to an existing service by name (type and region must match too), merges routes and headers with the dashboard's rather than replacing them, keeps variables the file lacks, and redeploys the affected services with zero downtime unless a persistent disk is attached. Two omitted fields are not kept: leaving out `buildFilter` empties an existing filter, and leaving out `previews` turns previews off.

**A. Inventory (nothing changes yet).**

1. In the dashboard, select the backend web service and the static site, **not the database**, and click **Generate Blueprint**. Save the YAML as `DOCS/<date>_render-generated-blueprint.yaml` (gitignored) and keep it until step 13. It lists variables as `sync: false` without values; if any value does appear, delete the file after step 13.
2. Record, per service, from the generated file and each Settings tab:
   - exact name, type and region; plan, instance count and scaling;
   - branch and auto-deploy setting;
   - root directory, build command, start command, pre-deploy command and health check path;
   - max shutdown delay, build filter and pull-request previews;
   - persistent disk (name, mount path and size);
   - the publish directory;
   - every redirect, rewrite and header rule, in order, noting whether `/sitemap.xml` and `/podcast.xml` already sit above `/*` and which host their destinations name;
   - every environment variable *name*;
   - custom domains and the `onrender.com` subdomain setting (`renderSubdomainPolicy`);
   - whether `LOG_DIR` or `LOG_RETENTION_DAYS` are set (and `FAVICON_DIR`, which nothing reads since favicons moved to the database on 2026-11-01: delete it if it is there); `NODE_VERSION` must equal `.node-version` on both services.
3. Edit `render.yaml`:
   1. **Service settings.** Diff the names, the backend's region and plan, `domains:` and `renderSubdomainPolicy` against the generated ones, and copy the generated values exactly (ADR-0038): Render matches services by name, and on adoption a setting the file leaves out is overridden by its default. The file already carries the values from the 2026-10-13 export; diff them against the new one.
   2. **Commands and paths.** Diff the build command, start command, root directories, publish path and health check against the generated ones. Where they differ, the generated value wins, because it is what production runs. The backend's build command no longer carries the old `migrate resolve --applied 20260209120000_add_feed_region` step (above); if a dashboard edit has brought it back, leave it out of the file. The publish path is relative to the root directory (`dist`, not `client/dist`), as the 2026-10-13 export showed.
   3. **Variables.** Add every variable name the dashboard has and the file lacks, as `sync: false`, or as a fixed value if it is not secret and the same on every host, with the value read off the dashboard. If the name is in one of the blueprint test's `RUNS_ON_ITS_CODE_DEFAULT` or `NOT_SET_IN_PRODUCTION` lists, production sets it after all: move it from the list into the file. In the other direction, a name the file carries that the dashboard lacks is either something production is missing (find out before connecting) or a variable production runs without: then move it into `NOT_SET_IN_PRODUCTION` with its reason, so that the creation prompt cannot create it empty.
   4. **Fixed values.** Compare each fixed `value:` (`NODE_ENV`, `TRUST_PROXY`, both `NODE_VERSION`s) with the dashboard. They must be equal, since a sync writes them over the dashboard; where they differ, find out which is right before connecting.
   5. **Copied blocks.** Copy exactly as generated any build filter, pre-deploy command, disk, header rule or extra route the dashboard has. If previews are on, copy the `previews` block too.
   6. **Auto-deploy.** The file sets `"off"` (ADR-0054): CI's `deploy` job triggers both services through their deploy hooks. If the dashboard shows something else today, the sync changes it. A re-created service gets a new hook URL: update both GitHub secrets ("CI gate") before the next push.
4. Run the blueprint test (`npm run test --prefix server -- --run src/blueprint.test.ts`; it fails on any `FROM-DASHBOARD-…` placeholder left in a setting), optionally `render blueprints validate render.yaml`, then commit and push `main`. With no blueprint connected, Render deploys the commit as usual.

**B. Apply.**

5. Go to New → Blueprint, connect this repository, and choose branch `main` and path `render.yaml`. Name the blueprint `actually-relevant`.
6. **Gate:** on the review screen, every service must show as an update to an existing service. Cancel if any service shows as "create" or carries a name suffix, or if any database appears. Nothing has changed yet. Fix the name in the file and start again.
7. If the screen asks for `sync: false` values, check each against the service's Environment tab:
   - **The variable already exists:** paste its current value. Never leave it blank.
   - **The variable doesn't exist:** leave it empty only if the README marks it optional.
8. Click Deploy Blueprint. Both services redeploy (zero downtime, with the disk exception noted at the top of this section).

**C. Verify, straight after the deploys finish.**

9. Open the static site's Redirects/Rewrites tab. It must list `/sitemap.xml`, `/podcast.xml`, `/podcast-uplifting.xml`, `/stories/*`, the prerendered-page rules (`/<path>` → `/<path>/index.html`) and the page proxies `/newsletter/*`, `/podcast/*`, `/issues/*` (below the prerendered pages they share a prefix with), `/ongoing/*` and `/glossary/*` above `/*`, plus only the extra rules copied in step 3, with no duplicates. Fix the order and delete duplicates now: until you do, a wrong order serves the SPA shell at `/sitemap.xml` or `/podcast.xml` (and story, issue, transcript and topic pages without their preview tags).
10. Run `curl -I https://actuallyrelevant.news/sitemap.xml` and `curl -I https://actuallyrelevant.news/podcast.xml`. Both must return XML from the backend. Run the page checks in `.context/seo.md`, "Story link previews" and "Link previews".
11. Run `curl https://<backend-host>/health`. It must return `{"status":"ok"}`. Then load the site and log in to the admin, which proves `JWT_SECRET`, CORS and cookies. Run the `/health/client-ip` check above. Send one test message through the feedback form: it must succeed (a 503 means `FEEDBACK_IP_HASH_SECRET` is missing), then delete it in the admin.
12. Each service's custom domains must be exactly those in `render.yaml`, all verified, and each Environment tab must still hold every variable with a value. A variable that appears with an empty value was created by the step-7 prompt: delete it unless the README marks it required.
13. Each Settings tab must match the step-2 record, apart from intended changes. Then delete the generated file if it held any values.

**D. Rollback.**

- **Before step 8:** cancel. Nothing has changed.
- **After step 8:**
  1. Use each affected service's **Rollback** to its last pre-blueprint deploy. Rollback restores code and build only, not settings.
  2. Under Blueprints, disconnect `actually-relevant`. No resource is deleted.
  3. Restore any changed setting from the step-2 record in the dashboard.
  4. Leave auto-deploy off (a manual rollback switches it off, which is what `render.yaml` sets anyway): deploys come from CI's deploy hooks, so the next green push to `main` deploys again ("Holding a rollback" above).
- Never delete a service to start over; see "Changing deployment settings".

## Key Files

| File | Purpose |
|------|---------|
| `render.yaml` | Service settings for the backend and the static site, and their variables (fixed values or `sync: false`) |
| `.github/workflows/ci.yml` | The `server` and `client` checks, and the `deploy` job that calls both Render deploy hooks once they pass on `main` |
| `server/src/blueprint.test.ts` | Holds `render.yaml`, `.node-version` and both `env.example` files to the variables the code reads |
| `.node-version` | The one Node version, for local tools; equals both `NODE_VERSION` values |
| `server/src/lib/feedbackIpHash.ts` | Keyed feedback IP hash; logs an error at boot when `FEEDBACK_IP_HASH_SECRET` is unset |
| `scripts/install-dev-deps.mjs` | The `npm install --include=dev` step of both builds |
| `client/package.json` | `build`: install devDependencies, pinned `tsc -b`, `vite build` (with prerender) |
| `server/package.json` | `build`: install devDependencies, pinned `tsc` |
| `server/src/config.ts` | `parseTrustProxyHops`, `trustProxyHops`; every environment switch of the "Switch map" |
| `server/src/jobs/jobEnableChecks.ts` | What must hold before a job may be enabled on the Jobs page |
| `server/src/scripts/jobRows.ts` | The job rows a new database gets (`JOB_ROWS`), switched off but `research_stories` and `publish_push_digest`; written by `db:seed:jobs` (`seed-jobs.ts`) and `db:seed:kit` |
| `server/src/routes/health.ts` | `GET /health/client-ip` check |
