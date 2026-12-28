# Run your own news curation site

This engine runs [actuallyrelevant.news](https://actuallyrelevant.news): it reads a few dozen RSS feeds, has an AI model rate every story against guidelines you write, and publishes the ones that matter most, with a website, an admin, a weekly newsletter and a podcast. You can run it on your own subject. This guide is for the developer at a newsroom, nonprofit or research group who sets it up.

What you get, and what you decide:

- **The subject is data, not code.** The topics, the rating guidelines and the sources live in the database. A starter kit puts all three in place in one command.
- **The identity is mostly configuration.** The site's name, addresses, operator, links and homepage topics come from one site profile, which one command writes from your kit, together with the files the tests hold to it; logos and a few pages are edited by hand (see "Before you go public").
- **You pay for hosting and AI calls,** roughly $26 a month for the core site (see "What it costs").

## 1. Try it in five minutes

You need Docker. No API key, no account, no configuration:

```bash
git clone https://github.com/OdinMB/actually-relevant.git
cd actually-relevant
docker compose -f docker-compose.demo.yml up --build      # or: npm run demo
```

That clone is for a look. If you mean to run a site of your own, fork the repository on GitHub first and clone your fork instead: `site:init` (below) refuses a clone whose `origin` is this site's repository, and your tests need your own repository there too.

The first build takes a few minutes (it installs both packages). When the log shows `[demo] website: http://localhost:5173`, open:

- **The site:** http://localhost:5173, with made-up stories, newsletter issues and podcast episodes.
- **The admin:** http://localhost:5173/admin, logged in as `admin@example.org` with the password `synthetic-admin`.

Everything is invented and no real account is used. The made-up stories are filed under the site profile's topics, this site's until you run `site:init` (below). After that, start the demo over to see your own topics filled with them (dealt out by turns, not by subject, so a climate story can land under health): with Docker, `docker compose -f docker-compose.demo.yml down -v` and `up --build` again; without it, add `DEMO_RESET=1` to the start line below. A demo database seeded before `site:init` keeps this site's topics and shows no sections under yours. It is the one way to see your site's look with content before you have keys. The demo has placeholder keys only: the server still sends a model call to OpenAI when something needs one (assessing stories, writing newsletters), and OpenAI refuses it, so that step fails with an error; the email, podcast and extraction services likewise refuse their placeholder keys, posting and signups are switched off, and the site loads no analytics script. Stop it with Ctrl+C. A restart keeps what you did (the made-up content is written only into an empty database); `docker compose -f docker-compose.demo.yml down -v` removes it, data included. It runs beside the development database of `docker-compose.yml` without touching it.

**In the browser, without installing anything:** open the repository in a GitHub Codespace with the demo configuration (Code, then Codespaces, then "New with options", then the dev container "Actually Relevant demo", `.devcontainer/demo/devcontainer.json`). It starts the same demo; once the site answers, its terminal prints the address, and the Ports tab opens it.

**Without Docker:** with Node 22 and a local PostgreSQL with the pgvector extension installed, install both packages (`npm ci --prefix server`, `npm ci --prefix client`; npm's audit warnings count development tools too, while CI's `audit:prod` checks only what runs in production, against a reviewed allowlist, [`.context/ci.md`](../.context/ci.md), "Dependency audit"). Then create a database whose name ends in `_synthetic`, enable pgvector in it as a superuser, which an ordinary role may not do, and start the demo:

```bash
createdb <name>_synthetic                                                   # as your own role
sudo -u postgres psql -d <name>_synthetic -c 'CREATE EXTENSION IF NOT EXISTS vector;'
DATABASE_URL=postgresql://<user>:<password>@localhost:5432/<name>_synthetic bash demo/start.sh
```

The name rule is a guard: `DEMO_RESET=1` makes the synthetic seed empty the database it fills. The site listens on this machine only (`DEMO_HOST` changes that; the demo's admin password is public). If a first start stopped at "permission denied to create extension", Prisma has recorded the first migration as failed and every later start refuses with P3009: enable the extension as above, then `DATABASE_URL=… npm run db:migrate:resolve --prefix server -- --rolled-back 20260128195707_init` and start again ([`.context/database-migrations.md`](../.context/database-migrations.md), "Troubleshooting").

## 2. Pick or write a starter kit

A kit is one folder in [`kits/`](../kits/): `kit.json` holds the topics and their rating guidelines, `feeds.json` the sources, and a `README.md` explains the kit's stance. The repository ships these:

| Kit | For | Feeds |
|-----|-----|-------|
| [`climate-solutions`](../kits/climate-solutions/) | Climate desks and newsletters: emissions cuts, adaptation, nature, policy and finance | 18 |
| [`ai-policy`](../kits/ai-policy/) | AI governance and safety newsletters and policy teams | 16 |
| [`animal-advocacy`](../kits/animal-advocacy/) | Farmed animal welfare advocates, alternative protein groups | 13 |
| [`biosecurity`](../kits/biosecurity/) | Pandemic preparedness and biosecurity briefings | 11 |
| [`global-health`](../kits/global-health/) | Global health and development, weighted by evidence and cost-effectiveness | 10 |
| [`actually-relevant`](../kits/actually-relevant/) | This site's own topics, without its feeds | 0 |

Every example feed was checked on 2026-12-28: it returned a valid feed with recent items, and its publisher does not reserve its articles against AI use.

**To write your own,** copy the closest kit and change it. [`kits/README.md`](../kits/README.md) describes every field. What matters most:

- **Two to four top-level topics,** each with a description the AI uses to sort stories into it. Sub-topics are optional.
- **The guidelines** (`promptFactors`, `promptAntifactors`, `promptRatings`) are what the AI rates each story against: what makes a story in this topic important, what makes it less so, and what each band of the 1 to 10 scale means. Make them concrete, with numbers and examples of your field; vague guidelines give vague ratings.
- **`minPreRating`:** before the full rating, a cheap screen scores every story on a fixed humanity-wide scale, and only stories at or above this mark (default 5) are rated in full. A narrower subject needs 2 or 3, or most of its news never gets through. Lower marks cost more, because more stories get the full rating.
- **8 to 20 feeds,** each assigned to a topic. Check each against the source policy ([`.context/feed-management.md`](../.context/feed-management.md), "Source Policy"): the crawler skips publishers that reserve their content against AI use.

The kit test checks every kit in the folder: `npm run test --prefix server -- src/scripts/kits/`.

## 3. Seed it

Against the database `DATABASE_URL` names, after its migrations have run. On Render the deploy runs them (step 4). For a local database, enable pgvector once as a superuser (`CREATE EXTENSION IF NOT EXISTS vector;`, which an ordinary role may not run), then migrate it; `db:prepare` migrates only a database on this machine:

```bash
DATABASE_URL=postgresql://<user>:<password>@localhost:5432/<name> npm run db:prepare --prefix server
```

Then seed:

```bash
npm run db:seed:kit --prefix server -- climate-solutions --dry-run   # what it would write
npm run db:seed:kit --prefix server -- climate-solutions
npm run db:seed:kit --prefix server -- --dir ../my-kit               # a kit folder, relative to where you run it
```

It creates the topics, the feeds and the job rows a new database lacks, and deletes nothing; a second run writes the kit's topic texts again and leaves existing feeds alone. The jobs it creates are switched off except the research step and the owner's weekly push digest, which do nothing until `TAVILY_API_KEY` and `NTFY_TOPIC` are set; the database's migrations have already switched on a few housekeeping jobs and the four chains, which skip their switched-off steps (README, [Fresh Install](../README.md#fresh-install)). Nothing is crawled until you switch the crawl on. It refuses a database that already has stories unless you add `--force`, since it would overwrite the guidelines an editor may have tuned; `--dry-run` shows the plan there too. Details: [`kits/README.md`](../kits/README.md#seeding).

Run `site:init` with the same kit now (see "Before you go public"): the homepage and menu show only the site profile's topics, so until it sets them to the kit's they look for this site's and show no sections.

**To look at it on this machine** before you deploy, with no key: create an admin login in the same database, then start the API (port 3001) and the website (port 5173, which passes `/api` on to the API) against it:

```bash
export DATABASE_URL=postgresql://<user>:<password>@localhost:5432/<name>
npm run admin:create --prefix server      # asks for an email, a name and a password; needs a terminal
NODE_ENV=development SITE_URL=http://localhost:5173 FRONTEND_URL=http://localhost:5173 \
  JWT_SECRET=$(openssl rand -hex 32) SCHEDULER_ENABLED=false npm run dev --prefix server &
VITE_API_URL= SIMPLE_ANALYTICS_SCRIPT=off npm run dev --prefix client
```

Then sign in at http://localhost:5173/admin. `SCHEDULER_ENABLED=false` keeps every job from running while you look; without `OPENAI_API_KEY`, a step that needs a model fails when you start it by hand. The server also reads `server/.env` where one exists, for every variable the line leaves unset, so move yours aside if it holds real credentials. The homepage stays empty until stories come in; the demo above is the way to see it filled.

Then, in the admin: on the Feeds page click "Fetch All Favicons", and on the Jobs page switch the jobs on in pipeline order, checking each stage's output before turning on the next (README, [Fresh Install](../README.md#fresh-install), steps 4 and 5).

<img src="images/admin-jobs.webp" alt="The admin's Jobs page: the intake, daily edition and newsletter chains, each step with its own switch, all off on a new site" width="70%">

## 4. Deploy

The site runs on [Render](https://render.com) as three services: a PostgreSQL database with pgvector, the API and the static website. Follow the README's [Deploying to Render.com](../README.md#deploying-to-rendercom), which covers the blueprint (`render.yaml`), every environment variable and the first admin account. For a new site, "Fresh Install" applies; seed your kit in place of its steps 1 to 3, from the API service's shell (in `server/`):

```bash
npm run db:seed:kit -- climate-solutions
```

Or seed from your own machine, with `DATABASE_URL` set to the Render database's external URL.

You need an OpenAI API key for the AI steps. Everything else is optional and switched off until you configure it: newsletter sending (Plunk), the podcast (ElevenLabs and Bunny storage), Bluesky and Mastodon posting, story research (Tavily), and signup protection (Cloudflare Turnstile).

## What it costs

The owner's figures, at this site's scale of about 90 sources:

- **Core site, about $26 a month:** hosting on Render and the OpenAI calls that screen, rate, select and publish the stories.
- **Everything on, about $49 to $78 a month:** adding the newsletter, the podcast, story research and the other extras. Where you land in that range depends on which extras you switch on and how many stories go through the full rating.

Fewer sources cost less. A higher `minPreRating` sends fewer stories to the full rating. The admin's spending overview shows what each job costs.

## Before you go public

The demo and a fresh deployment still carry this site's identity. One command gives your clone yours: it writes the site profile (`shared/site-profile.json`) from your kit and a few flags, and rewrites the files the tests hold to the profile.

```bash
npm run site:init --prefix server -- --kit climate-solutions --name "Climate Desk" \
  --site-url https://climatedesk.example --api-url https://api.climatedesk.example \
  --github-repo https://github.com/example/climate-desk \
  --operator-name "Climate Desk e.V." --operator-email hello@climatedesk.example \
  --operator-address "Example Street 1" --operator-address "10115 Berlin" --dry-run
```

`--dry-run` prints what it would change and writes nothing; run it again without `--dry-run` to write. `--kit-dir <folder>` takes your own kit instead of one of `kits/`. What it writes:

- **The site profile:** the name, the site and API addresses, the kit's top-level topics as the homepage's and menu's (the four colors in turn), a crawler name made from the site's name (`ClimateDesk`; `--crawler-token` sets another), the operator named in the legal notice and privacy page, no founder card, no support or social link but your source repository (the AGPL asks you to offer it), and each podcast show's permanent feed GUID, made from your address as Podcasting 2.0 asks. `--language es` sets the language readers get; `--tagline`, `--claim` and `--claim-support` the title's tagline, the claim and the line under it; `--uplifting-name` the second edition's name, for its newsletter and podcast. [`.context/site-profile.md`](../.context/site-profile.md) describes every field.
- **The files the tests compare with the profile:** the topic pages in `shared/routes.json`; in `render.yaml`, both service names, the custom domains, every rewrite and comment that names the API's address, and the topic pages' rewrites; `client/public/robots.txt` (the sitemap line), `site.webmanifest` (`name` and `short_name`) and `widget.js` (its addresses, header, "Powered by" line and default `data-title`).

Nothing else: no database, no service, no other file. It checks the profile as the server will and `render.yaml` as the blueprint tests will, and it works out every file before it writes one, so a file it cannot edit (one you have reshaped by hand) leaves all six as they were and is named.

Give the addresses as `https://` and the host alone, each on the custom domain you will serve it from: not a Render `onrender.com` address (the blueprint lists your custom domains and switches the onrender.com one off), not one with a port or a path, and the API on a host of its own (`api.` before the site's domain, as above). The name may not hold `<`, `>` or a line break, since the widget puts it into the pages that embed it.

It prints each value it chose itself (the tagline, claim, line under it and uplifting edition's name unless you gave them, the podcast's audio address; for a language other than English it names the texts it wrote in English, with the flag for each) and each `TODO` placeholder it wrote for an operator field you gave no flag for: the legal notice shows them, so fill them in the profile before you go public. Run it once, before you edit the profile by hand: a second run edits the other five files as they are, but writes the profile again from its flags, so a support or social link you added since goes back to none (`git diff` shows what changed). It keeps the podcast feed GUIDs of your first run, even when you give another `--site-url`: a feed's GUID never changes once the feed is public.

It refuses to run in a clone whose `origin` is this site's repository while the profile is still this site's, so that it never overwrites actuallyrelevant.news by accident: fork the repository on GitHub and clone your fork, or point `origin` at your own repository (`git remote set-url origin <your repository>`), which your tests need anyway (below). `--force` runs it regardless.

It ends with what stays by hand ([`.context/site-profile.md`](../.context/site-profile.md), "What a fork still edits by hand", is the full list):

- logos, favicons, app icons and the homepage's topic illustrations (`client/public/illustrations/<slug>.png`; a topic without one shows none), and `og-image.png` (rerun `npm run images:og --prefix client` after changing the profile);
- the pages in this site's founder's own voice (about, stewardship, methodology, compare, news fatigue, no ads, thank you): rewrite or remove them. The header and footer link to them, so removing one also means its route in `client/src/App.tsx`, its line in `shared/routes.json`, its rewrite in `render.yaml` and its links in `client/src/layouts/public/SiteFooter.tsx`;
- the newsletter banner's "Don't miss what's actually relevant." (`client/src/components/NewsletterBanner.tsx`), which plays on this site's name;
- the Simple Analytics script in `client/index.html`, which is tied to this site's account (build with `SIMPLE_ANALYTICS_SCRIPT=off` to leave it out), with the footer's Simple Analytics credit and the privacy page's paragraphs on it;
- the legal notice and the privacy page beyond the operator's details the profile fills in. Both are this site's text, written for an operator in Germany: the legal notice (`/imprint`, `client/src/pages/ImprintPage.tsx`) cites German law (§ 5 DDG, § 18 MStV), and the privacy page (`/privacy`, `PrivacyPage.tsx`) is written under the GDPR and names the services this site uses (Render, OpenAI, Plunk on Hetzner servers, Simple Analytics, Bunny, Cloudflare Turnstile, ElevenLabs). Rewrite both for your jurisdiction and the services you switch on, with legal advice where you need it.

**Your fork's tests.** The tests read their expectations from the site profile, its language included (dates in your language's format, your `<html lang>`), so they pass under yours with nothing to rewrite. The few that pin this site's exact output (the prompts' wording and two byte-for-byte snapshots) run only under this site's own profile and skip under yours, as do the checks of something your profile leaves out (a support link, an Apple Podcasts link, a fourth topic) and, in another language, the few that pin an English text byte for byte. What the tests still need from you:

- the files `site:init` writes, which tests compare with the profile: the topic pages in `shared/routes.json`, the rewrites and addresses in `render.yaml` (the blueprint tests compare it with the profile, because it is what Render deploys), and the three files in `client/public/`; when you later change the profile's name, addresses or topics by hand, edit these to match;
- at least three topics, as every starter kit has: the homepage tests lay out sections from the profile's own;
- your own GitHub repository as the clone's `origin` and as CI's repository: one guard test (`upstreamProfile.test.ts` in both packages) fails when this site's repository runs under another profile, so that this site's pins never stop running here by accident;
- the leak tests (`siteProfile.fork.test.ts` in both packages), which keep this site's name out of your output: keep them.

CI's `deploy` job also needs your Render deploy hooks as repository secrets (README, "Deploying to Render.com", step 4).

Also check:

- the legal notice and privacy page name you as the operator, with your contact address, and say what your jurisdiction and your services need (above);
- the AI labels stay on: every story the AI wrote is marked as AI-generated, for readers and in machine-readable form, which the EU AI Act requires ([`.context/ai-transparency.md`](../.context/ai-transparency.md));
- the newsletter sender address and the podcast feed are yours, if you switch those on.

**A site in another language.** Set the profile's `language` to your language's tag (`"es"`, `"es-CL"`, `"pt-BR"`). The stories, summaries, research, social posts and podcast script then come out in that language, and the pages, feeds and dates declare and format it. The interface text, the AI labels, the emails' and feeds' fixed copy and the podcast voices stay English until you translate them; [`.context/site-profile.md`](../.context/site-profile.md), "What stays English", lists them. There is no translation catalog: the interface's words sit in the components themselves, so until you translate them your readers see your language's stories and dates inside an English page. Give `site:init` the reader-facing texts in your language (`--tagline`, `--claim`, `--claim-support`, `--uplifting-name`); without them it writes English defaults and names them. The starter kits are English too, their feeds, topic names and topic page texts alike: edit your kit's `name`, `description` and page texts into your language before you seed it, keeping the slugs, choose sources in your language (set each feed's `language`), or write your own kit. Read a week of output before you trust it: the prompts were tuned in English.

## The license: AGPL

The engine is licensed under the [GNU Affero General Public License v3](../LICENSE). You may use, change and run it, including commercially. The obligation that matters for a website: if you change the code and run it for others over a network, you must offer those users the source code of your version. The simplest way is a public fork with your changes and a link to it on your site, for instance in the footer or on the about page. Your kit, your database and your configuration are not code and need not be published. Organizations that want to take over actuallyrelevant.news itself can get other terms ([Stewardship](https://actuallyrelevant.news/stewardship)).

## Getting help

Open an issue on GitHub, or see [CONTRIBUTING.md](../CONTRIBUTING.md) to send changes back. A kit for a subject others could use is a welcome contribution.
