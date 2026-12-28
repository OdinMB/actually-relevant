# Starter Kits and the No-Keys Demo

How someone else runs the engine on their own subject. The adopter-facing docs are `docs/run-your-own.md` (demo to deployment) and `kits/README.md` (the kit format, field by field, and what seeding writes); this file holds what a change to the code must keep true.

## Kits

A kit is a folder in `kits/<name>/`: `kit.json` (topics with their rating guidelines and page texts), an optional `feeds.json` (a feed changeset of `create` changes only, the format the admin's "Import changes" reads, `.context/feed-management.md`, "Changesets") and a `README.md`. The schema is `server/src/schemas/kit.ts` (strict objects); `server/src/scripts/kits/kits.test.ts` checks every kit folder against it and against its cross-references, so a broken kit fails CI.

- **The server reads `kits/` four levels above `server/src/scripts/kits/kit.ts`** (same depth from `dist/`), so seeding by name needs the whole repository where it runs; `--dir` takes any folder, a relative one read from where npm was run (`INIT_CWD`), not from `server/` (`kitFolderOf()` in `args.ts`).
- **`kits/actually-relevant/kit.json` is this site's issue taxonomy**, with fixed ids: `npm run db:seed` (`prisma/seedDatabase.ts`) reads it, so editing it changes what a fresh development or production seed writes.

## Seeding (`npm run db:seed:kit`)

Code: `server/src/scripts/kits/` (`index.ts` the command, `args.ts` its arguments, `kit.ts` reading and validating a folder, `seedPlan.ts` the plan and the decision to write, refuse or dry-run, both pure, `seedKit.ts` the writes).

- **Prints the plan, then writes it in one transaction**: issues upserted by slug (a second run writes the kit's fields over them; `minPreRating` only when the kit sets one), feeds created by RSS URL (an existing feed is never touched), missing job rows from `JOB_ROWS` (`scripts/jobRows.ts`, shared with `db:seed:jobs`; `jobs/jobRegistry.test.ts` holds it to the handlers). **Nothing is deleted.**
- **A database with any story is refused without `--force`** (`seedRefusal`): it is a site in use whose guidelines an editor may have tuned. `--dry-run` writes nothing and runs on such a database too, saying whether the real run would be refused (`seedAction`).
- **No local-only guard**, like `db:seed`: it writes to whatever `DATABASE_URL` names, a Render database included (that is how a new deployment is seeded).
- `seedKit.db.test.ts` runs the writes against the test database.
- Then `npm run site:init --prefix server -- --kit <kit> …` sets the site profile's topics to the kit's top-level slugs with the rest of the site's identity (`docs/run-your-own.md`, "Before you go public"; `.context/site-profile.md`).

## The demo

`docker-compose.demo.yml` (`npm run demo`) runs `demo/Dockerfile` (Node pinned to `.node-version`, the dev servers, no `.env`: `.dockerignore`) with `demo/start.sh` against a pgvector database in the named volume `demo-db`; `.devcontainer/demo/devcontainer.json` starts the same in a Codespace through `demo/codespace-start.sh` (kept out of `.devcontainer/devcontainer.json`, so it is not the repository's default dev container). `demo/start.sh` also runs without Docker against a local `*_synthetic` database.

- **Nothing real is reachable.** `start.sh` replaces every outside service's credential, address and switch with a placeholder the service refuses or an address where nothing listens (the same set as the synthetic run line, `.context/database-migrations.md`); `server/src/demo.test.ts` fails until a variable added to `server/env.example` is in both or listed as safe to inherit. Model calls still go to OpenAI, which refuses the placeholder key. Vite runs with `SIMPLE_ANALYTICS_SCRIPT=off`, which drops the analytics script from `index.html` (`withoutAnalyticsScript`, `client/src/lib/siteHtml.ts`; unset in every real build, so production output does not change).
- **The data follows the profile.** The synthetic set files its feeds and stories under `shared/site-profile.json`'s topics (`synthetic-data/issues.ts`): this site's profile gets the set as written, and a fork's topics share out the set's four topic issues (a whole one each while they are no more than the set's open topics, dealt over all of them beyond that), so every topic has a homepage section. General News is always written. The seed also writes the job rows a new database gets, all switched off, so the Jobs page shows whole chains, and a grey placeholder icon per feed, so no page asks for one that is not there.
- **Restarts keep what a visitor did.** The synthetic set is seeded with `--if-empty`: only into a database with no issue, feed, story or user. `DEMO_RESET=1` reseeds with `--reset`; `docker compose -f docker-compose.demo.yml down -v` starts over.
- **This machine only.** Vite listens on `DEMO_HOST` (default `127.0.0.1`; the container sets `0.0.0.0` and compose publishes on `127.0.0.1`), because the demo admin password is published. The API's own port 3001 still listens on every interface in the no-Docker path (the server has no listen-host setting).
- `start.sh` refuses a `DATABASE_URL` whose name does not end in `_synthetic` before migrating, forces `NODE_ENV=development` (podcast runs are dry runs) and stops both servers on exit or a stop signal (`init: true` in compose).
