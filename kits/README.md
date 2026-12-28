# Starter kits

A starter kit is a new site's subject in one folder: the topics it covers, the guidelines the AI rates each story against, and the RSS sources it reads. Seed one into an empty database and the pipeline has everything it needs to crawl, rate and publish on that subject. The adopter's guide is [`docs/run-your-own.md`](../docs/run-your-own.md).

| Kit | Subject | Topics | Feeds |
|-----|---------|--------|-------|
| [`actually-relevant`](actually-relevant/) | This site: news that matters to humanity | 5 areas, 6 sub-issues | none (the live list is not in the repository) |
| [`climate-solutions`](climate-solutions/) | Climate mitigation, adaptation, nature and policy | 4 areas, 2 sub-issues | 18 |
| [`ai-policy`](ai-policy/) | AI governance, safety and its effects on society | 3 areas, 2 sub-issues | 16 |
| [`animal-advocacy`](animal-advocacy/) | Farmed animal welfare, alternative proteins, welfare research | 3 areas, 2 sub-issues | 13 |
| [`biosecurity`](biosecurity/) | Outbreaks, pandemic preparedness, biosecurity policy | 3 areas, 2 sub-issues | 11 |
| [`global-health`](global-health/) | Global health, poverty, humanitarian crises | 3 areas, 2 sub-issues | 10 |

Every feed in the example kits was checked on 2026-12-28 with the crawler's own parser and publisher opt-out check (robots.txt, `Content-Signal`, TDMRep): each returned a valid RSS or Atom feed with recent items, and none reserves its articles against our use. Feeds die and move; the admin's Feeds page shows each one's crawl health once it runs.

Every kit is in English: its sources, topic names and topic page texts. For a site in another language (the site profile's `language`, [`docs/run-your-own.md`](../docs/run-your-own.md), "A site in another language"), copy the kit, translate each issue's `name`, `description` and page texts (`intro`, `evaluationIntro`, `evaluationCriteria`, `makeADifference`), keep the slugs, and choose sources in that language with each feed's `language` set. The rating guidelines may stay English: the model reads them, not the readers, and the prompts were tuned in English.

## Seeding

```bash
npm run db:seed:kit --prefix server -- --list                 # the kits in this folder
npm run db:seed:kit --prefix server -- climate-solutions --dry-run
npm run db:seed:kit --prefix server -- climate-solutions
npm run db:seed:kit --prefix server -- --dir ../my-kit        # a kit folder anywhere, relative to where you run it
```

It writes to the database `DATABASE_URL` names (from the shell, else `server/.env`), after printing what it will write:

- **Issues** are upserted by slug. A new slug is created; an existing one gets the kit's fields again (name, description, guidelines, page texts, parent, and `minPreRating` when the kit sets one), so an editor's changes to those fields are overwritten. Run it before you edit issues in the admin, or edit the kit instead.
- **Feeds** are created by RSS URL. A feed whose URL is already in the database is left exactly as it is, switched off or not.
- **Job rows** are created for every job that has none, as `npm run db:seed:jobs` does: all switched off except the research step and the weekly push digest. Existing rows are never changed.
- **Nothing is deleted.** Issues, feeds and jobs that the kit does not name stay as they are.

Everything is written in one transaction, so a failure writes nothing. A database that already has stories is refused unless you add `--force`: it is a site in use, and seeding would overwrite its issues' guidelines. `--dry-run` prints the plan and writes nothing, on such a database too.

After seeding: on the admin's Feeds page, click "Fetch All Favicons", then switch the jobs on in pipeline order (README, "Fresh Install", steps 4 and 5; the kit's seed stands in for its steps 1 to 3).

`npm run db:seed` still seeds this site's issues, now read from `actually-relevant/kit.json`, with five job rows as before; a unit test holds the rows it writes to those it wrote before the move.

## Format

A kit folder holds `kit.json`, an optional `feeds.json`, and a `README.md`. `server/src/schemas/kit.ts` is the schema; `server/src/scripts/kits/kits.test.ts` checks every kit in this folder against it in CI, so a broken kit fails the build. Every object is strict: a misspelled key is an error.

### `kit.json`

```json
{
  "format": "actually-relevant/kit",
  "version": 1,
  "name": "Climate Solutions",
  "description": "One or two sentences on the subject.",
  "issues": [
    {
      "slug": "decarbonization",
      "name": "Decarbonization",
      "description": "What the topic covers. The AI reads this when it sorts a story into a topic.",
      "minPreRating": 3,
      "promptFactors": ["a) ...", "b) ...", "c) ...", "d) ..."],
      "promptAntifactors": ["- ...", "- ..."],
      "promptRatings": ["1-2: ...", "3-4: ...", "5-6: ...", "7-8: ...", "9-10: ..."],
      "intro": "The topic page's introduction.",
      "evaluationIntro": "We evaluate stories about decarbonization based on three criteria:",
      "evaluationCriteria": ["...", "...", "..."],
      "makeADifference": [{ "label": "Career advice", "url": "https://..." }],
      "children": [{ "slug": "clean-power", "name": "Clean Power & Storage", "description": "...", "promptFactors": "...", "promptRatings": "..." }]
    }
  ]
}
```

- `issues` are the top-level topic areas; each may have `children` (sub-issues), which cannot have children of their own. Slugs are lowercase words joined by hyphens and unique across the kit.
- Required: `slug`, `name`, `description`, `promptFactors`, `promptRatings`. Every other field is optional.
- Any prose field takes a string or a list of lines, joined with newlines.
- `id` (a UUID) is optional; without one the database makes one. This site's kit keeps fixed ids.
- How the guidelines are used:
  - `description` goes into the pre-assessment, which sorts every story into one topic and screens it on a fixed, humanity-wide 1 to 10 scale (`server/src/prompts/preassess.ts`).
  - `minPreRating` is the screen's pass mark for the topic's stories (the global default is 5). A narrower subject needs a lower one, or most of its stories never reach the full assessment; each lower point sends more stories to the full assessment, which costs more.
  - `promptFactors` (what makes a story relevant), `promptAntifactors` (what limits its relevance) and `promptRatings` (what each band of the 1 to 10 scale means) go into the full assessment, which writes the rating readers see.
  - `intro`, `evaluationIntro`, `evaluationCriteria` and `makeADifference` are the topic page's texts and links.

### `feeds.json`

A feed changeset, the format of the admin's "Import changes" button (`.context/feed-management.md`, "Changesets"), holding only `create` changes. You can also upload it there, once the kit's issues exist.

```json
{
  "format": "actually-relevant/feed-changeset",
  "version": 1,
  "title": "Climate Solutions starter kit: sources",
  "changes": [
    {
      "action": "create",
      "feed": { "title": "Carbon Brief", "rssUrl": "https://www.carbonbrief.org/feed/", "url": "https://www.carbonbrief.org", "region": "global", "issue": "policy-finance" },
      "reason": "Why this source belongs in the kit."
    }
  ]
}
```

`feed` takes the fields of `POST /api/admin/feeds` with `issue` (a slug of this kit) for the issue id: `title`, `rssUrl` and `issue` are required; `url`, `displayTitle`, `language` (default `en`), `region`, `crawlIntervalHours` (default 24), `htmlSelector`, `paywallDetection`, `paywallTitleMarker` and `contentSource` are optional. Use `"contentSource": "rss"` for Substack newsletters and other feeds that carry the full text, so the crawler never fetches their pages. Check each source against the source policy before adding it (`.context/feed-management.md`, "Source Policy").

## The homepage

The homepage and menu show the site's main topics, which the site profile names ([`.context/site-profile.md`](../.context/site-profile.md)). After seeding a kit, set those to the kit's top-level slugs, or the homepage will look for this site's topics: `npm run site:init --prefix server -- --kit <kit> …` writes them into the profile with the rest of the new site's identity, and the topic pages in `shared/routes.json` and `render.yaml` with them (the guide's "Before you go public"). The homepage illustrations stay by hand.
