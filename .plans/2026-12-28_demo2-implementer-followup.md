# Follow-up: demo data follows the profile's topics, job rows, feed icons (branch claude/n5tsjs-demo2)

## Controversial Decisions
- How the made-up stories are spread over a fork's topics (`server/src/scripts/synthetic-data/issues.ts`, `topicsBySlot`). The set's four topic issues are "slots". A slot that is one of the profile's topics stays as it is. While the fork has no more new topics than open slots, each open slot goes whole to one new topic in turn, so a slot's feeds, stories and dedup cluster stay together. Under the fork fixture: Human Development and Science & Technology go to Housing, Planet & Climate to Local Politics, Existential Threats to Schools. With more new topics than open slots, the new topics are dealt over every slot (open ones first) and stories are dealt out in turn, so every topic gets published stories, even with 8 topics. The story texts stay the same, so a "Housing" section shows stories about clinics and plastics. They are made up either way; rewriting them per topic is out of reach.
- General News is always written, under any profile, as it is today, and never handed to a fork's topic. It has only 2 published stories, too few to give a topic a section.
- Sub-issues (AI, nuclear war, …) are written only while Existential Threats is a profile topic. Under a fork their stories are filed under the fork's topic, with no sub-issue.
- A profile topic whose slug the set knows keeps the set's description; a new topic gets "Made-up stories filed under <name>." as its description and intro text.
- Under this site's profile the data set is byte-identical to before. Checked by dumping `buildSyntheticDataset` before and after the change for a fixed date and comparing the JSON. That check was not kept as a test, because it would pin every literal.
- Feed icons: each synthetic feed gets a stored placeholder, a plain grey rounded 32 px tile drawn by the seed (`favicons.ts`, `@napi-rs/canvas`, already a dependency), written to `feed_favicons` with `source_url` `synthetic-placeholder`. Before, the public `FeedFavicon` already hid a missing icon, but each card cost two 404s (the API, then `/images/feeds/<id>.png`). I rejected the site's own `favicon-32x32.png`: it would have passed this site's brand off as the made-up publishers' icon. A stored icon also makes the favicon fetcher skip these feeds.
- Job rows: inside the seed's transaction, `seedJobRows` (the `db:seed:jobs` and kit table) adds the missing rows and spending warnings, and then every job is switched off, as before. Existing rows keep their schedules.
- `seed.db.test.ts` now takes its topics from the profile (homepage sections, a feed per topic, the issue count from the summary) instead of literals. Under this site's profile it asserts the same things. I ran it with the fork fixture copied over the profile, and it passed.

## Decisions to Review
None written: the ashoka-engineering skills were not loaded in this agent. Nothing here reached the ADR bar anyway.

## Records to Refresh
None. No dependency, model, prompt, outbound host or personal data changed.

## Implementation Issues
- ashoka-engineering not loaded: plan-decisions, adr, project-context, arch-overview. The implementer's guard forbids `.context/` edits without project-context, so the three doc changes the brief asked for were **not made**. Each one below is ready to apply:
  - `.context/starter-kits.md`, "The demo": add a bullet: "**The data follows the profile.** The synthetic set files its feeds and stories under `shared/site-profile.json`'s topics (`synthetic-data/issues.ts`): this site's profile gets the set as written, and a fork's topics share out the set's four topic issues (a whole one each while they are no more than the set's open topics, dealt over all of them beyond that), so every topic has a homepage section. General News is always written. The seed also writes the job rows a new database gets, all switched off, so the Jobs page shows whole chains, and a grey placeholder icon per feed, so no page asks for one that is not there."
  - `.context/database-migrations.md`, "Run Locally with Synthetic Data": in the list of what it writes, add "a placeholder icon per feed" and "every job row a new database gets (`scripts/jobRows.ts`)", and note that issues follow the site profile's topics (`issues.ts`). Change "It switches off every job in `job_runs`" to "It adds the job rows and spending warnings a new database gets, keeping any row already there, and switches every job off".
  - `.context/site-profile.md`, "What a fork still edits by hand" (line 91): delete the bullet "The synthetic data set … shows a homepage without sections". It is no longer true.

## Suggested Follow-Up Work
- The synthetic podcast still writes this site's name as literals: "Actually Relevant, <week>" as this week's episode title, and "Welcome to a made-up week of Actually Relevant" in the dialogue (`dataset.ts`). Under a fork they show this site's brand. Fix: read `config.site.podcast.showTitle` / `config.site.name`.
- The researched stories' sources are on `synthetic.example.org`, so `/api/source-favicons/<host>` presumably finds no icon and the chip falls back to the site's own icon. I did not check whether that costs a 404 in the browser.

## Landing Queue
- repo OdinMB/actually-relevant, branch `claude/n5tsjs-demo2`, base `claude/project-thread-n5tsjs`, folder `.claude/worktrees/demo2`, status done (not reviewed: step 5 code review skipped for want of the Agent tool). Remote protection: check at landing.

## Mod code and load settings written
none
