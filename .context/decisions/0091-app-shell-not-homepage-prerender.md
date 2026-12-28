---
id: ADR-0091
title: "Pages without a prerendered file of their own get the build's app shell, index-shell.html, never the prerendered homepage"
status: accepted
date: 2026-12-28
deciders: ["claude-code (AI)"]
context-repo: OdinMB/actually-relevant
themes: [seo, deployment]
tags: ["link-previews", "prerender", "render", "canonical"]
---

# ADR-0091 · Pages without a prerendered file of their own get the build's app shell, index-shell.html, never the prerendered homepage

**An AI decision.** The implementing session (claude-code) took it on 2026-12-28 from the coordinating session's task, which followed the site audit of 2026-12-28 (items 1 and 5) and Google Search Console's reports of "Duplicate, Google chose different canonical than user". No person has reviewed it yet.

## Context

ADR-0040 serves story pages, and since 2026-11-05 the other link-preview pages, through the backend, which fetches the client's `index.html` and injects each page's head tags into it. Since the prerender was added, `dist/index.html` is not the bare entry but the homepage's snapshot: its body (the hero and story lists), its JSON-LD, the `/api/homepage` preload and its canonical link. So every story, newsletter issue, transcript, topic and ongoing-story page reached a crawler that runs no JavaScript as its own head over the homepage's body, and the static site's catch-all (`/*` → `/index.html`) served the same file, canonical included, to every address without a file or rule of its own (`/ongoing`, `/glossary`, admin pages, unknown addresses). Google then saw pages whose raw HTML named the homepage as their canonical while their rendered HTML named themselves, and chose its own.

## Decision

- **The build writes an app shell beside the prerendered pages.** The prerenderer's `fallback: '-shell'` option (`client/vite.config.ts`) writes the entry as built, before any page is rendered into it, as `dist/index-shell.html`: `index.html`'s head with its `data-rh` fallback tags, the build's script and stylesheet, and an empty `#root`. No body content, JSON-LD, preload or canonical. The client mounts with `createRoot`, so an empty root costs nothing.
- **The backend's link-preview pages use it.** `config.storyPreview.shellUrl` is `${siteUrl}/index-shell.html`; `linkPreview.test.ts` holds its file name to the vite option.
- **The homepage's file carries no raw canonical.** The prerender strips it from `dist/index.html` (`finishPrerenderedPage`), because the catch-all serves that file at other addresses; the homepage gets its canonical from `DefaultSeo` once its script runs.
- **The catch-all is to serve the shell too**, so that `dist/index.html` is served only at `/` (as a file: Render applies no rule to the root or to a path with a file). That is a `render.yaml` change landed apart, in a second push once a client build has written the shell: Render applies a blueprint's routes when it syncs, before the client deploy that writes the file, and a catch-all naming a missing file would break every address it serves until then.

This amends ADR-0040, whose file is unchanged: "the client's own index.html" there is now the client's app shell.

## Consequences

- A link-preview page's raw HTML is its own head over an empty root: no homepage content, preload or canonical that contradicts its own. The shell is about 3 KB instead of about 170 KB, so the backend fetches and holds less.
- A crawler that runs no JavaScript sees no body text on these pages, as it saw none of the page's own before (the homepage's body was never the page's). Rendering crawlers (Google) see the page as before.
- The shell's name is a contract between the client build, the backend's config and, once the catch-all moves, `render.yaml`. Each pair is held by a test, and a rename lands in two pushes, the client's build first.
- Until the catch-all moves, `/ongoing`, `/glossary` and unknown addresses still get the homepage's file, without its canonical.
- A client rollback to a build from before 2026-12-28 has no `index-shell.html`: the backend keeps serving its last good copy, but a backend restarted then falls back to the catch-all's answer, and once the catch-all names the shell, that answer is missing too. Roll the catch-all back with it.

## Alternatives considered

- **Strip the homepage's body, JSON-LD and preload in the backend** (keep fetching `index.html`). It would tie the backend to the homepage's markup, and every change of the homepage could leak through again.
- **Build the shell in our own Vite plugin.** The prerenderer already writes the unprerendered entry when asked; a second writer would have to run before the prerender rewrites `index.html`.
- **Render the page's content into the shell on the backend** (headline, summary, AI label, source link). A second renderer of AI text that would have to mirror the approved label copy and switches, with unstyled content flashing before the client replaces it. Left for a later decision.
- **Keep the homepage's canonical in `dist/index.html`.** Correct at `/`, wrong at every address the catch-all serves it to; it can return once the catch-all serves the shell and the dashboard keeps no older rule.
