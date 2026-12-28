# Site language: follow-up

From the language work merged into `claude/project-thread-n5tsjs` on 2026-12-28 (`.context/site-profile.md`, "Language"). Open items only.

## Open

- Bluesky posts carry no `langs` field; set it from the site language.
- Fixed English copy readers see in model-adjacent places: the research pass's fixed Update line, article version day labels, page-preview month labels.
- Checks tuned on English: the copying check's capitals rule, number hints, the glossary's plural `-s` matching, eval scorers.
- ElevenLabs `language_code: 'en'` and the podcast's spoken-length aim: make them follow the site language once a fork needs a non-English podcast.
- Backfill and one-off scripts that build their own prompts are not wrapped.
- CLAUDE.md's table row for `site-profile.md` could mention `language` (left for a project-context pass).
- Whether the language setting warrants an ADR (the handbook skills were not loaded in that run).

## Decisions taken in that run, for review

- The block goes first in the prompt (before the stable part), not last: it is fixed per deployment, so it belongs in the cached prefix (house order: fixed first). `stable + data` stays the plain prompt.
- Every `en-*` tag counts as English for prompts (no block for `en-GB`); dates use the tag itself, `en` maps to `en-US`.
- JSON-LD `inLanguage` is omitted for `en` so this site's output stays identical; set for any other tag.
- Newsletter `<html lang>` follows the site language (its body is model text); the confirmation email keeps `lang="en"` because its text is fixed English.
- `formatDate` in `client/src/lib/constants.ts` gained a `locale` parameter (default `en-US`); admin dates stay `en-US`, since the admin UI is English.
- Fact check's "translated into English" now names the reader language (`READER_LANGUAGE_NAME`), so quotes are checked against the language the article is written in.
- Day labels inside English sentences (article version notes, page previews' month-year) stay English, as the sentences around them are fixed English.
- I ran `npm ci` in the worktree's server and client and `db:generate` with a placeholder URL (no DB contact): the worktree had no install.
- The ashoka-engineering skills were not loaded; I edited `.context/site-profile.md` and `.context/prompting.md` because the caller asked for exactly those edits, following the files' own conventions. No ADR written, CLAUDE.md untouched.

- Review fixes (second commit): the chart/tile and Update-note number formatting stays en-US and is documented under "What stays English" rather than switched to the site locale, since the "bn"/"billion"/"as of" around each number are English and a locale separator alone would give mixed text.
- `localeFor` stays duplicated (client `siteProfile.ts`, server `lib/siteLanguage.ts`): the server's tsconfig has `rootDir: src` and imports nothing from `shared/` as code (it reads the JSON at runtime), so a shared TS module would need a build change.
- No client-side language check exists (the client types `language?: string`; the server validates at boot), so nothing mirrored there.
- The test DB for `test:coverage` was cloned from an existing migrated test DB (`CREATE DATABASE … TEMPLATE finalcheck_test`) because the `kitsfix` role cannot create the `vector` extension; dropped afterwards.
