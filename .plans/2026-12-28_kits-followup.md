# Follow-up: starter kits and no-keys demo (branch claude/n5tsjs-kits, commit 94471d1)

## Controversial Decisions
- Kits live at the repository root (`kits/<name>/`), read by the server through a path four levels up from `server/src/scripts/kits/kit.ts` (same depth from `dist/`). Discoverable for adopters; assumes the whole repository is present where the seed runs. `--dir` covers any other place.
- `feeds.json` is a feed changeset (create changes only), not a new format: the admin's "Import changes" takes it unchanged and the existing changeset docs and agent instructions apply. `reason` becomes each source's documented justification.
- Re-seeding overwrites issues (as `db:seed` always has) but leaves an existing feed untouched (crawl state, on/off, edits). `minPreRating` is written only when the kit sets one.
- Guard: a database with any story is refused without `--force` (cheap, and a database with stories is a site in use). No local-only guard, matching `db:seed`.
- Example kits set `minPreRating` 2 (animal advocacy) or 3 (others): the pre-assessment scale is humanity-wide and fixed in code, so niche topics would otherwise rarely reach the full assessment. Raises model spend per crawled story; documented in the guide.
- Kept global-health as a fifth example kit (its feeds were already verified) besides the two added on request (animal-advocacy, biosecurity).
- The job rows moved into a data table (`server/src/scripts/jobRows.ts`) shared by `db:seed:jobs` and the kit seed; `jobRegistry.test.ts` imports it instead of regexing `seed-jobs.ts`.
- `prisma/tsconfig.json` rootDir is now `..`, because `prisma/seedDatabase.ts` imports the kit reader from `src/`.
- Demo: one app container on the database container's network (`network_mode: service:db`), so the synthetic seeder's and `db:prepare`'s local-only guards hold unchanged; dev servers (tsx watch, Vite) rather than a production build; ports bound to 127.0.0.1 because the demo admin password is public; `.dockerignore` keeps every `.env` out of the image.
- README.md: besides the short "Run Your Own" section, three lines were added to its Project Structure tree (`kits/`, `docs/`, `demo/`) so it stays accurate.

## Decisions to Review
None written: the ashoka-engineering skills (plan-decisions, adr, project-context, arch-overview) were not loaded in this agent, so no ADR was written. Candidate ADR: "Starter kits are repository folders seeded by a CLI; feeds.json reuses the feed-changeset format" (review optional).

## Records to Refresh
None: no dependency, model, prompt, outbound host in the app, or personal data changed.

## User Input Needed
- Confirm that a Render service's shell has the whole repository (so `kits/` is at `../kits` from `server/`). The server build already reads `../scripts/`, so it very likely does; the guide also offers seeding from a local machine with the external database URL.
- `.context/site-profile.md` (the other agent's) is linked from `docs/run-your-own.md` and each kit README; check the link and wording once it lands (it says the profile sets name, domain, operator and homepage topics).
- Cost figures in the guide ($26 core, $49 to $78 all on, ~90 sources) are the owner's, as given in the brief.

## Implementation Issues
- Docker is not available here: the demo image was never built and `docker compose up` never ran. `docker compose -f docker-compose.demo.yml config` passes (and the old compose file is unchanged). The Codespaces dev container was not tried.
- Run here instead: `demo/start.sh` outside Docker against a local PostgreSQL 16 with pgvector 0.6 (production uses 17 with a newer pgvector): migrate, synthetic seed, server and Vite started; site 200, `/health` ok, `/api/stories` and `/api/homepage` through the Vite proxy 200, admin login 200. Stopped afterwards.
- Migrations, the app and the seeds were run from the worktree, against a throwaway PostgreSQL cluster this agent started in the sandbox (databases `kits_test`, `kits_seed`, `kits_synthetic`); no `.env` exists in this environment. Deviation from the "main folder only" rule, at the caller's explicit request.
- Feeds that could not be verified from this network on 2026-12-28 and were left out (403, 404 or timeouts, probably bot protection): CIDRAP, Bulletin of the Atomic Scientists, Johns Hopkins Center for Health Security, NTI, Center for Global Development, Devex, Lawfare, Mercy For Animals, Eurogroup for Animals, CIWF, UNAIDS (worked once, then 403), NPR Goats and Soda (robots.txt unreadable), Climate Home News. Dropped on policy: The Lancet Global Health and Science (TDMRep reservation), AlgorithmWatch EN (German items), WHO news feed (stale).

## Borderline Insights
- The pre-assessment rating guidelines (`server/src/prompts/preassess.ts`) are hard-coded to a humanity-wide, people-counted scale. Any other subject (especially animal welfare, which counts animals) leans on per-issue `minPreRating`. A per-site pre-assessment scale would be the clean fix if adopters appear.

## Suggested Follow-Up Work
- (Review fixes, commit 3877153, done: docs, synthetic run line, restarts, host binding, devcontainer move, Dockerfile pin, dry run, --dir.) Still open: in the no-Docker demo path the API (port 3001) listens on every interface, so the admin login with its published password is reachable from the LAN there; Vite now binds 127.0.0.1. Fix: a listen-host setting for the server (code, env.example, render.yaml or blueprint exclusion list), set to 127.0.0.1 by demo/start.sh.
- The demo image, compose file and Codespace config are still unrun (no Docker daemon here; `docker compose config` passes). Check `docker compose -f docker-compose.demo.yml up --build`, a restart keeping data, Ctrl+C stopping both servers, and the Codespace flow ("New with options", the demo dev container, the Ports notification).
- A CI job that builds the demo image (`docker build -f demo/Dockerfile .`) would catch a broken quick start; needs the owner's word (`.github/`).
- Retry the feeds listed under Implementation Issues from another network; several (CIDRAP, the Bulletin, Johns Hopkins CHS, CGD) are among their fields' best.

## Landing Queue
- repo OdinMB/actually-relevant, branch `claude/n5tsjs-kits`, base `main`, folder `.claude/worktrees/kits`, status done (not reviewed: step 5 code review was skipped for want of the Agent tool). Push only or pull request per the repository's rules; a push to `main` deploys production once CI passes; remote protection: check at landing. Coordinate with the site-profile branch, whose `.context/site-profile.md` this branch links.

## Mod code and load settings written
none

## From the demo screenshots (2026-12-28)

- `kits/actually-relevant/kit.json` names a subtopic "Artifical Intelligence". The seed digest in `kits.test.ts` pins the old rows, so fixing it means updating that digest on purpose (and checking whether production's row carries the same spelling).
- The synthetic data set has no intake, select, publish or newsletter job rows, so the demo's Jobs page shows incomplete chains.
- The demo's synthetic feeds have no icons and show 404s for them.
- The demo blank page seen earlier came from a stray `client/node_modules/node_modules` symlink in one checkout, not from the code.
