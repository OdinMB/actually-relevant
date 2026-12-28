# Run your own news curation site

This engine runs [actuallyrelevant.news](https://actuallyrelevant.news): it reads a few dozen RSS feeds, has an AI model rate every story against guidelines you write, and publishes the ones that matter most, with a website, an admin, a weekly newsletter and a podcast. You can run it on your own subject. This guide is for the developer at a newsroom, nonprofit or research group who sets it up.

What you get, and what you decide:

- **The subject is data, not code.** The topics, the rating guidelines and the sources live in the database. A starter kit puts all three in place in one command.
- **The name and look are configuration.** The site's name, domain, operator and homepage topics come from a site profile (see "Before you go public").
- **You pay for hosting and AI calls,** roughly $26 a month for the core site (see "What it costs").

## 1. Try it in five minutes

You need Docker. No API key, no account, no configuration:

```bash
git clone https://github.com/OdinMB/actually-relevant.git
cd actually-relevant
docker compose -f docker-compose.demo.yml up --build      # or: npm run demo
```

The first build takes a few minutes (it installs both packages). When the log shows `[demo] website: http://localhost:5173`, open:

- **The site:** http://localhost:5173, with made-up stories, newsletter issues and podcast episodes.
- **The admin:** http://localhost:5173/admin, logged in as `admin@example.org` with the password `synthetic-admin`.

Everything is invented and nothing leaves your machine: the demo has no OpenAI key, so whatever needs a model (assessing stories, writing newsletters) fails with an error instead of calling one, and sending, posting and signups are switched off. Stop it with Ctrl+C; `docker compose -f docker-compose.demo.yml down` removes it, data included. It runs beside the development database of `docker-compose.yml` without touching it.

**In the browser, without installing anything:** open the repository in a GitHub Codespace (Code, then Codespaces, then "Create codespace"). The dev container (`.devcontainer/devcontainer.json`) starts the same demo and opens the site once it is up.

**Without Docker:** with Node 22 and a local PostgreSQL with the pgvector extension, install both packages (`npm ci --prefix server`, `npm ci --prefix client`), create a database whose name ends in `_synthetic`, and run `DATABASE_URL=postgresql://<user>:<password>@localhost:5432/<name>_synthetic bash demo/start.sh`. The name rule is a guard: the synthetic seed empties the database it fills.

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

Against the database `DATABASE_URL` names, after its migrations have run:

```bash
npm run db:seed:kit --prefix server -- climate-solutions --dry-run   # what it would write
npm run db:seed:kit --prefix server -- climate-solutions
npm run db:seed:kit --prefix server -- --dir ../my-kit               # a kit outside the repository
```

It creates the topics, the feeds and every job's schedule (all switched off), and deletes nothing; a second run writes the kit's topic texts again and leaves existing feeds alone. It refuses a database that already has stories unless you add `--force`, since it would overwrite the guidelines an editor may have tuned. Details: [`kits/README.md`](../kits/README.md#seeding).

Then, in the admin: on the Feeds page click "Fetch All Favicons", and on the Jobs page switch the jobs on in pipeline order, checking each stage's output before turning on the next (README, [Fresh Install](../README.md#fresh-install), steps 4 and 5).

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

The demo and a fresh deployment still carry this site's identity. Its name, domain, operator and homepage topics are set in the site profile; change it before anyone else sees your site, as [`.context/site-profile.md`](../.context/site-profile.md) describes. The homepage and menu show the main topics the profile names, so set them to your kit's top-level slugs (each kit's README lists them).

Also check:

- the legal notice and privacy page name you as the operator, with your contact address and the services that process visitors' data;
- the AI labels stay on: every story the AI wrote is marked as AI-generated, for readers and in machine-readable form, which the EU AI Act requires ([`.context/ai-transparency.md`](../.context/ai-transparency.md));
- the newsletter sender address and the podcast feed are yours, if you switch those on.

## The license: AGPL

The engine is licensed under the [GNU Affero General Public License v3](../LICENSE). You may use, change and run it, including commercially. The obligation that matters for a website: if you change the code and run it for others over a network, you must offer those users the source code of your version. The simplest way is a public fork with your changes and a link to it on your site, for instance in the footer or on the about page. Your kit, your database and your configuration are not code and need not be published. Organizations that want to take over actuallyrelevant.news itself can get other terms ([Stewardship](https://actuallyrelevant.news/stewardship)).

## Getting help

Open an issue on GitHub, or see [CONTRIBUTING.md](../CONTRIBUTING.md) to send changes back. A kit for a subject others could use is a welcome contribution.
