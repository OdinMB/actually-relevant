# site:init: follow-up

From `npm run site:init` (`server/src/scripts/site-init/`), merged into `claude/project-thread-n5tsjs` on 2026-12-28 after one review round (`.context/site-profile.md`, "What a fork still edits by hand"). Open items only.

## Open

- site:init cannot run on a profile that fails validation: `server/src/lib/siteProfile.ts` loads and validates `shared/site-profile.json` on import, and the script imports it. Split the schema and `parseSiteProfile` from the eagerly loaded instance. Until then the docs say to restore the file first.
- After a run, `render.yaml`'s comments still name "Actually Uplifting" and "the four above" topics. Cosmetic.
- A second run rebuilds the profile from its flags, so support and social links added by hand go back to `null` (the podcast GUIDs are kept). Consider keeping every field the flags don't set.

## Decisions taken in that run, for review

- Defaults it picks: tagline the kit's name; claim "News on <kit name>."; claimSupport "Curated by AI."; uplifting edition "<name> Good News"; audio host `https://audio.<domain>`; podcast category "News"; `crawler.infoUrl` the site address; the operator also the person editorially responsible; placeholder email `todo-contact@<host>`; domains the bare domain plus `www.` only for a two-part host.
- `*.onrender.com` addresses are refused rather than supported, because `render.yaml` lists custom domains and turns the onrender.com address off.
- Refused in this repository while the profile is this site's, unless `--force` (`lib/upstreamSite.ts`).
- Three existing tests became conditional on a profile field (newsletter social icons, homepage support banner, newsletter edition radio); under this site's profile they assert what they did before.
