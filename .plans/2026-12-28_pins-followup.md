# Fork test suites: follow-up

From the work that lets a fork's suite pass under its own profile, merged into `claude/project-thread-n5tsjs` on 2026-12-28 (`.context/site-profile.md`, "A fork's own test suite"). Open items only.

## Open

- `server/src/services/noticePushDigest.ts`: the ntfy `sequenceId` prefix `actually-relevant-week-…` is a literal. It is internal and readers never see it, but a fork's pushes carry it. It could come from `siteDomain()` or a slug of the profile's name (a behavior change for this site's existing sequence ids, so it needs the owner's call).

## Decisions taken in that run, for review

- **This site's identity is its name plus `siteUrl`.** `isUpstreamProfile()` is true only when both match `UPSTREAM_IDENTITY`. A fork that keeps either one still runs the pins (and fails them where it changed other fields), which is the safer direction.
- **Derive first, upstream-only last.** Most tests now read their expectations from the profile. Under this profile each one expects exactly what it expected before. Only exact-output pins are upstream-only: the prompt snapshots, the promptInputs social, uplifting-shortlist and podcast snapshots, the newsletter byte-for-byte snapshot, and siteHtml's head lines.
- **Field-conditional `runIf`**: a test runs only when the profile has the field it checks. This covers the Ko-fi funding tag and donation ask (when `support` is set), the Apple Podcasts badge (when `applePodcasts` is set), the homepage banner layout (with four or more topics), and the newsletter dot colors (when two colors exist and a slug is made from the topic's name). With this profile all of them run, so nothing is skipped upstream.
- **The guard reads `GITHUB_REPOSITORY` first, then the clone's `origin`.** With neither (a tarball, no remote) it passes. A fork developer who keeps `origin` pointing at OdinMB/actually-relevant sees the guard fail locally; `docs/run-your-own.md` says to point `origin` at the fork.
- **The blueprint tests stay under every profile.** `render.yaml` is what Render deploys, so a fork has to edit it by hand anyway.
- **The fork fixture's `feedGuid`s are now real UUIDv5 values** of `civicsignal.example/podcast*.xml`. They were placeholders, which a podcast-feed test checks.
- **Small test helper `client/src/test/regex.ts`** (`escapeRegExp`, `literally`), for building name patterns from the profile.
