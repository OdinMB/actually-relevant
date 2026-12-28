# Follow-up: site profile for forks (branch `claude/project-thread-n5tsjs`)

Commits: 609148a (server), 7d52e4a (client), 9131e34 (docs, scripts). Doc: `.context/site-profile.md`.

## Controversial Decisions

- **No ADR written.** ashoka-engineering not loaded: plan-decisions, adr, project-context, arch-overview. I followed the repo's own `.context/README.md` conventions for `.context/site-profile.md` and the CLAUDE.md row, as the task asked. "One checked-in JSON profile, validated by the server at startup, imported by the client at build time" is arguably an architectural decision; record it as an ADR once the plugin is available if wanted.
- **The `/issues/<slug>` entries in `shared/routes.json` stay explicit**, checked against the profile by a test, rather than derived: deriving them would reorder `sitemap.xml` (sitemap order E, P, H, S differs from display order H, P, E, S) and break the identical-output rule.
- **robots.txt, site.webmanifest and widget.js stay hand edits**, checked by `client/src/siteProfile.test.ts`. Vite copies `public/` verbatim, and substituting there would need a plugin that rewrites copied files. `index.html` uses build-time placeholders (`fillSiteHtml`) instead, because its built output stays byte-identical.
- **Topic palettes are keyed by color name** (amber, teal, red, indigo), not by slug, so a fork picks from four existing palettes. A new color changes the built CSS (documented under "Modifying").
- **Behavior change (fork-only):** with `support: null` or a `null` social link, the matching button, link, newsletter block, `podcast:funding` tag and show-note line are left out. This site's profile sets them all, so nothing changes here.
- **Founder-voice pages left as they are** (/about, /stewardship, /compare, /news-fatigue, the /no-ads-no-tracking body, /methodology, /thank-you). They are documented as hand edits. `ProfileCard` hides behind `operator.founderProfile`.

## Decisions to Review

None (no ADR written; see above).

## User Input Needed

- The coordinator owns README: one line pointing to `.context/site-profile.md` was allowed, but I left it out to avoid colliding with the adopter-docs agent's README work. Add it when that work lands.

## Suggested Follow-Up Work

- Admin tab titles (`pages/admin/*Page.tsx`, `SocialChannelPage.tsx`), admin job labels (`client/src/lib/constants.ts`), `CreateContentDialog`/`PodcastWeekSlotNotice` edition labels, `feedExportPrompts.ts`/`feedChangesetInstructions.ts` prompt text, and server admin notices/job notes still name "Actually Relevant"/"Actually Uplifting". They are editor-facing only; mechanical to switch to `SITE_NAME`/`config.site.name`.
- Topic-slug examples in `server/src/lib/openapi.ts` remain this site's slugs.
- A fork keeping `ActuallyRelevant` as its crawler token would inherit publishers' robots.txt rules for this site; the doc says so. Consider having the server warn at startup when a non-default `siteUrl` runs with the default token.
- `server/prisma/seedDatabase.ts` seeds this site's issue texts; a fork-neutral seed could read topics from the profile.

## Review fixes (commit f970615)

- **Pre-existing, not fixed, owner's call:** the prerendered `/imprint` and `/privacy` HTML carry the operator's name, street, postcode and email as plain text, and did before the profile too: `ObfuscatedAddress`/`ObfuscatedEmail` run their effects while Puppeteer prerenders, so the assembled values are captured in the static HTML (the pre-profile ImprintPage chunk also had "Sonnenallee" and "12045" readable, since the minifier folds unicode escapes). The JS bundle now carries none of them. Fix if wanted: skip the effects while prerendering (`isPrerendering()`), so the static HTML keeps the placeholder; that changes what non-JS clients and crawlers see on those two pages.
- Left as listed: donation copy, the Apple Podcasts URL kept twice (social.applePodcasts and podcast.listenLinks), the free API page's meta and API descriptions and example slugs (paraphrases of this site's topics, now on the hand-edit list).

## Test database

I created a local role and database `arprofile`/`arprofile_test` (port 5432, with pgvector) in the sandbox cluster to run `test:db`, apart from the `kits_*` databases another agent uses. The review-fix run added role and database `kitsfix`/`kitsfix_test` (pgvector) the same way. Drop them when no longer needed.

## Landing Queue

- Push branch `claude/project-thread-n5tsjs` (commits 609148a, 7d52e4a, 9131e34) and merge to `main` with the owner's word. A push to `main` deploys to production.
