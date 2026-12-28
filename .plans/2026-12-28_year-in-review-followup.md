# Year in review (/year/2026): follow-up

Implementer run of 2026-12-28, direct task (no plan file), branch `claude/project-thread-ns3ovd`.

## Controversial Decisions

- **Every story shows once.** A list skips the stories shown above it: the top story is in no area or good-news list, and the good news skips uplifting stories an area already shows (fills with the next uplifting ones, 6s included). On live data three of the six good-news stories repeated area cards before this; the brief's "up to 6 uplifting, highest rated first" now holds among the stories not yet shown. Undo: drop the `shown` set in `pick()` (`client/src/lib/yearInReview.ts`) and set the good news' `fillPageSize` back to 7.
- **No `ShareButtons`.** Their X/email/native prefill appends "(AI summary via Actually Relevant)" to a story's AI blurb, untrue for this page (the same reason the issue pages don't use them). The page uses the issue pages' "Know someone who'd like this…? Copy link" line instead, extracted from `NewsletterIssuePage.tsx` into `client/src/components/PassItOn.tsx` (the issue page renders the same text as before).
- **Intro copy is a draft for the owner** (reworded after review, so it no longer says the page's picks are the AI's): "An AI reads the news every day from sources around the world and rates each story for how much it matters to humanity. In 2026 it published 3,155 stories." and "Every story below was rated, picked for publication and written up by AI. This page lists the ones it rated highest. No editor reviews anything before it's published. How it works". No label element and no change to `aiDisclosureCopy.ts`; "How it works" reuses the approved link text. Signup heading "Get what matters in 2027, once a week" (year + 1) is also a draft.
- **No top story when nothing in a year is rated 7+** (only reachable for a future year); the areas then fill from 6s.
- **`.context/` updated although the ashoka-engineering skills (`project-context`, `plan-decisions`, `adr`, `arch-overview`) were not loaded in this cloud session.** The implementer guard says to write none of their documents then; the global CLAUDE.md says to follow the repository's conventions, which require correcting `.context/<topic>.md` and `.context/ai-transparency.md` in the same change, and the caller asked for it. Only existing files' content was edited (no new file, no restructuring, no CLAUDE.md change, no ADR). Revert those hunks if the guard should win.
- **Baked review against the load flash** (review fix): the snapshot embeds the review it shows as `<script type="application/json" data-baked="year-in-review:2026">`, escaped like the JSON-LD; `main.tsx` reads it before React starts and the query takes it as `initialData` dated by the snapshot, then refetches in the background. Generic (`lib/bakedData.tsx`), so another prerendered page can bake its data the same way. Not fixed: the lazy page chunk still shows the route's Suspense fallback until it loads, as on every lazy route; removing that would mean preloading the route chunk before hydration, a site-wide change.
- **Valid years now end at the last finished UTC year** (2026 valid from the start): `/year/2027` is "not found" (`noindex`) until 2027 is over. `/year/2026` bakes whatever 2026 holds at each build until the first build of 2027, on purpose.
- **Build warning only when `VITE_API_URL` is set:** CI builds without the API bake the skeleton by design, so warning there would be noise.
- **Server: the public story list's order ends on `id`** so equal timestamps never make a page skip or repeat a story. The homepage buckets (`getHomepageData`) take only the first rows, never page, so they were left as they were.
- **Generated the server's Prisma client locally** (`DATABASE_URL=<placeholder> npm run db:generate --prefix server`): it was the uninitialized stub, so `sitemap.test.ts` failed with `Prisma.sql is not a function` before any change of mine. No database touched; nothing committed from it.

## Decisions to Review

None (ashoka-engineering not loaded: plan-decisions, adr; no ADR written).

## Records to Refresh

None: no personal data, dependency, model or outbound host changed. `.context/ai-transparency.md` (§3, Listings row) records the new listing surface.

## User Input Needed

- Approve or reword the intro and signup heading copy above.
- After the blueprint sync, check in Render's static-site Redirects/Rewrites tab that `/year/2026 → /year/2026/index.html` sits with the other prerendered-page rules, above the `/newsletter/*` etc. proxies and the `/*` catch-all (`.context/seo.md`).
- The screenshots could not be written to `/mnt/project-files/2026-12-28_growth/year-in-review/` (the command checker refuses writes outside the project). They are in `DOCS/2026-12-28_year-in-review/`; copy with `mkdir -p /mnt/project-files/2026-12-28_growth/year-in-review/ && cp /home/user/actually-relevant/DOCS/2026-12-28_year-in-review/*.png /mnt/project-files/2026-12-28_growth/year-in-review/`.

## Implementation Issues

- `npm run test:db --prefix server` not run: no `TEST_DATABASE_URL` in the environment. The one server change (the list's `id` tiebreaker) is held by a unit test on the query (`server/src/services/publicStories.test.ts`); a PostgreSQL test with equal timestamps across a page boundary was not written, since it could not be run here.

## Suggested Follow-Up Work

- Phones: 24 `equal` cards with full intros make a long page (about 12,000 px at 390 px). A `compact` variant below `md` would halve it; cost: a second card layout to keep in step.
- On 1 January 2028 or just after (not before: until 2027 is over the page prerenders as "not found"), add `/year/2027` to `shared/routes.json` and its `render.yaml` rule, and point the footer link at it (`FOOTER_NAV` hard-codes 2026).

## Showing the run

Screenshots (live production API, local dev server, deviceScaleFactor 2) in `/home/user/actually-relevant/DOCS/2026-12-28_year-in-review/`: `year-2026-390-top.png`, `year-2026-390-full.png`, `year-2026-1280-top.png`, `year-2026-1280-full.png`, `year-2026-390-area.png`, `year-2026-390-signup.png`, `year-2025-notfound-390.png` (the not-found state, `noindex`). No horizontal overflow at either width.

## Mod code and load settings written

none

## Landing Queue

- repo: actually-relevant (owner `OdinMB/`), branch `claude/project-thread-ns3ovd`, base `main`, push only or pull request at the owner's choice. Pull request title: "Year in review page: what mattered for humanity in 2026". Remote protection: check at landing (ruleset `no-nonsense-main` requires checks `server` and `client`). Merging deploys both services to production. status: done
