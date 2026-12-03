# Build follow-up: ongoing stories round 3 (2026-12-03)

Plan: `.plans/2026-12-03_ongoing-redesign.md`. Branch: `claude/project-thread-p1f4tc`.

## Controversial Decisions

- **The served list moved to its own module, `server/src/services/overviewPublicList.ts`.** The plan put `enrichList`, `servedOverviewList` and `homepageOngoing` in `overviewPublic.ts`; that file already holds the head, the page, the story field and the timeline, and the list's enrichment (activity, tone, recent stories, latest summary, the cache, the homepage's list) is a separate responsibility. `overviewPublic.ts` keeps `publicOverviewList` (heads only, no enrichment query) and points to the new module in its header. Alternative: keep everything in one file, as planned.
- **`server/src/lib/groupBy.ts`** (a two-line `Map` grouping helper) for the story field's and the list's entry queries, instead of two inline loops.
- **`ISSUE_SLUG_PATTERN` exported from `server/src/schemas/issue.ts`** and used by the `?issue` query schema and the issue create/update schemas, instead of repeating the regex literal the plan quoted.
- **`activityStrip.ts` became `stripLayout.ts`** (and its test `stripLayout.test.ts`). The plan's name differs from `ActivityStrip.tsx` only in case, which `server/src/test/fileNameCase.test.ts` refuses (Windows resolves the wrong file).
- **The story card's ongoing chip keeps its own title line** (badge beside the title, the title alone truncated, items centered as `StoryCard.test` pins) rather than `OngoingTitleText`, which would cut the badge together with the title. It is marked `data-ai-generated="title"` and follows `OVERVIEW_TITLE_BADGE` like every other place.
- **`/ongoing` arrangement details the plan left open:** the "Other" group (no area) comes last whatever its activity; the section is titled "Developing", not "Also developing", when no development qualifies for "Most active now"; every development that is not open (quiet, faded, or closed by an editor) goes under "Gone quiet", newest last story first. The phone "N more in <area>" button turns into "Show fewer in <area>" once opened.
- **The issue block's fold button** reads "+ N more, K of them quiet" and turns into "Show fewer" once opened. With no open development, the newest quiet one stands under "Nothing in this issue is developing right now. The last one we followed:".
- **The issue page holds its stories skeleton until the ongoing list is in** (page 1 only), so the block never pushes the stories down; a failed list shows no block and the stories as usual. The block has a margin below as well as above: where the quote divider renders nothing, it otherwise sat flush against the next group.
- **"More ongoing in <Section>" names no latest story**, per the H5 mockup: title, count and strip per line.
- **Related stories:** `backups` are the ranked candidates not selected, in cosine order. At read time the selected stories that survive (published, not in the source's own ongoing story) come first, then backups fill the freed slots; the list never grows past the number of stories the cache first ranked (`min(limit, ids.length)`).
- **Behavior change (follows the plan):** a story in a sub-area now takes its section's color and pattern everywhere (`StoryCard`, the homepage hero, the story page, the issue page and its sub-topic chips, an overview page). Before, an Existential Threats sub-area story (for example "Artificial Intelligence") showed the general pink with no pattern. The `/issues` index's child chips are unchanged.

- **Fix round (review findings):** the API's ongoing items are typed on the client as possibly older-shaped (`ServedHomepageOngoing`, `ServedOverviewListItem` in `client/src/lib/ongoing-served.ts`, used in `lib/api.ts`), so the compiler makes every reader go through the guards; the homepage's and issue page's blocks leave such items out, `/ongoing` shows them with no activity and no latest story, and "All N" still counts them. An editor-closed development's meta line reads "N stories · ended <day>" ("last story <day>" without a closing day), a faded one "quiet since <last story's day>", as the page's status line reads them. The story page's callout follows `OVERVIEW_TITLE_BADGE` (no visible change: the flag is on).

## Decisions to Review

None. `ashoka-engineering` is not loaded in this session (see Implementation Issues), so no ADR was written; the plan's decisions stay in its `## Approach` and in the commit message.

## Records to Refresh

The `.context` documentation the plan called for was written in bf24bf2; the fix commit after it adjusted `ai-transparency.md` row 17 and `public-website.md` for its own changes (the callout's badge, the closed rows' wording, older-shape items during a deploy).

- The plan itself: its header status (implemented) and its move to `.plans/completed/`, which `plan-decisions` owns, were left as they are.

## Skipped Items

- **Step 5 code review** of `/implement`: no Agent tool in this run, so no reviewer pass; the summary's `Review:` and `Diff:` lines give the range for one.

## User Input Needed

## DB Migrations

None: no schema change.

## Files to Delete

- `/tmp/ar-pgtest/`: the local PostgreSQL 5433 cluster this run created for `test:db` and server coverage (with pgvector installed through apt). It is still running; stop it (`pg_ctl -D /tmp/ar-pgtest/data stop`) and delete the folder once nothing needs it. Outside the project, so not deleted here.

## Implementation Issues

- **`ashoka-engineering not loaded: plan-decisions, adr, project-context, arch-overview`.** No plan-header change or archive, no ADR and no architecture-overview edit were made; the `.context` documentation came in bf24bf2.
- **Screenshots could not go to `/mnt/project-files/2026-12-03_ongoing-mockups/build/`:** the command checker refuses writes outside the project and the temp folder. They are in `/home/user/actually-relevant/DOCS/2026-12-03_ongoing-build/` (gitignored): `home`, `ongoing`, `issue-planet-climate` and `story-with-ongoing`, each `_desktop-1280.png` and `_phone-390.png`. To copy them: `mkdir -p /mnt/project-files/2026-12-03_ongoing-mockups/build && cp /home/user/actually-relevant/DOCS/2026-12-03_ongoing-build/*.png /mnt/project-files/2026-12-03_ongoing-mockups/build/`.
- **What the screenshots show:** no development or production data exists in this container, and the synthetic data set has no ongoing stories. A temporary script (run through the db test runner, deleted afterward, never committed) wrote the synthetic data set plus ten made-up ongoing stories (67 made-up stories, six months back) into the designated test database; the API server ran from the main folder against it with `SCHEDULER_ENABLED=false` and placeholder keys, the client dev server in front. So every page rendered through the real API and code, but on made-up data, not production data. The story page shows no related stories (the data has no embeddings). The test database keeps that data until the next db test truncates it. In the fix round, a second temporary seed (also deleted) added two older developments so Existential Threats (Layout C) and Science & Technology get an entry card too. The homepage was then measured and re-shot at 1280 and 390: in all four sections (Layouts A, B, C, A) each entry card ends inside its grid and its section, and its latest line inside the card.
- **Checks run** (all green): both typechecks, both lints, both format checks, `test:coverage` in both packages (server with `TEST_DATABASE_URL` against the local cluster, unit plus db), `test:db`, `check:migrations`, both builds (the client's with prerendering; the prerendered `/` and issue pages carry no ongoing block), both `audit:prod`.

## Borderline Insights

- A component file and a module beside it may not differ in case alone: `server/src/test/fileNameCase.test.ts` (in the server's unit project) checks the client too, so a client-only change can turn the server's tests red.

## Suggested Follow-Up Work

- **"● This story" under the strip** sits centered between "Jun" and "Now", not under the ringed dot; placing it under the ring would need the dot's position in the label row (`client/src/components/overview/ActivityStrip.tsx`).
- **Related stories can come up short** when most cached picks belong to the source's ongoing story and the backups run out; the cache only refills on its own expiry. A recompute on a short read would keep four (`server/src/services/relatedStories.ts`).

## Landing Queue

- Push `claude/project-thread-p1f4tc` with this run's commit (the caller lands it; nothing pushed here).
