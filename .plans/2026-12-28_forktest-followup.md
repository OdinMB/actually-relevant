# Fork rehearsal (Climate Desk) — follow-up

Branch `claude/n5tsjs-forktest`, commit 72ec76e. Report: /mnt/project-files/2026-12-28_open-source-adoption/fork-rehearsal/report.md

## Controversial Decisions

- The Simple Analytics server user agent is now built from the site's name and `siteUrl` instead of the crawler token and `crawler.infoUrl` (same string for this site). Reason: forks naturally name crawlers `…Bot`, and Simple Analytics drops events whose UA names a bot. A non-ASCII-only site name would yield a bare `Server/1.0`; accepted.
- Example topics in the OpenAPI document and the free API page are the profile's topics at positions 0, 1 and 2 (wrapping), chosen so this site's values stay byte-identical. A fork gets its own topics, in an order it may not have picked.
- The methodology page (an owner-voice page) now reads the crawler token from the profile; the rest of that page stays a hand edit.
- The newsletter banner's "Don't miss what's actually relevant." was documented as a hand edit rather than made a profile field (a new profile key is a product call).

## Skipped Items

- Admin tab titles, job labels and newsletter/podcast admin copy still say "Actually Relevant"/"Actually Uplifting" (already documented as a hand edit; editors only).
- Owner-voice pages, logos, favicons, illustrations, og-image: inherent hand edits, documented.

## User Input Needed

- Whether to add a profile field for the newsletter banner tagline (would end that hand edit).

## Implementation Issues

- `ashoka-engineering not loaded: plan-decisions, adr, project-context, arch-overview`. So the matching `.context/site-profile.md` update was not committed. It is ready as `.plans/2026-12-28-forktest-context-site-profile.diff` (apply with `git apply`): analytics UA row, example topics, leak-test coverage, hand-edit list (manifest short_name, widget data-title, links to owner pages, banner tagline, analytics credit and `SIMPLE_ANALYTICS_SCRIPT=off`, founder photo, synthetic data set), and a new section "A fork's own test suite". Until it lands, two lines there are stale: the crawler row still says the token names the analytics user agent, and the hand-edit list still names the free API page's example slugs.
- The worktree had no `node_modules`; this run ran `npm ci` in both packages (the adopter's own step).
- Local test database `climatedesk_dev` (role kitsfix, port 5432) was created and migrated for the rehearsal, with 12 made-up stories and one newsletter inserted by SQL; drop it when done (`DROP DATABASE climatedesk_dev`).

## Suggested Follow-Up Work

- A fork's CI goes red: with the Climate Desk profile, 75 server and 127 client tests fail on pinned strings (prompt snapshots, titles, sitemap URLs, topic colors). Documented in the guide now; a real fix is tests that read expected values from the profile, or a test helper that skips the identity pins when `SITE_PROFILE.name` is not this site's. That would let a fork keep CI green without editing ~40 test files.
- The synthetic demo data set is tied to this site's four topics; a demo seeded under a fork's profile shows no homepage sections. Could pick its topics from the profile or a kit.
- Admin copy (tab titles "— Admin — Actually Relevant", job labels, "Actually Relevant (full)") could read `SITE_NAME`/`BRAND.upliftingEdition`; byte-identical for this site.
- `client/public/images/feeds` (148 favicons of this site's feeds) and `images/optimized/odin-profile-*` ship with every fork's build.

## Landing Queue

- repo `OdinMB/actually-relevant`, branch `claude/n5tsjs-forktest`, base `main`, folder `.claude/worktrees/forktest`: push only (commits to main per CLAUDE.md "Landing work"; remote protection: check at landing). Status: done, not reviewed (no code-review agent available in this run).

## Mod code and load settings written

none
