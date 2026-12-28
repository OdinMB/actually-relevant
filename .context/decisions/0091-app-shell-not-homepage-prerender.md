---
id: ADR-0091
title: "Link-preview pages are served in the build's app shell, index-shell.html, not the prerendered homepage"
status: accepted
date: 2026-12-28
deciders: ["claude-code (AI)"]
context-repo: OdinMB/actually-relevant
themes: [seo, deployment]
tags: ["link-previews", "prerender", "render", "canonical"]
---

# ADR-0091 · Link-preview pages are served in the build's app shell, index-shell.html, not the prerendered homepage

**An AI decision.** The implementing session (claude-code) took it on 2026-12-28 from the coordinating session's task, which followed the site audit of 2026-12-28 (items 1 and 5) and Google Search Console's reports of "Duplicate, Google chose different canonical than user". No person has reviewed it yet.

## Context

ADR-0040 serves story pages, and since 2026-11-05 the other link-preview pages, through the backend, which fetches the client's `index.html` and injects each page's head tags into it. Since the prerender was added, `dist/index.html` is not the bare entry but the homepage's snapshot: its body (the hero and story lists), its JSON-LD and the `/api/homepage` preload. It carried no canonical: until 2026-12-28 no default named one, and the homepage set none. So every story, newsletter issue, transcript, topic and ongoing-story page reached a crawler that runs no JavaScript as its own head over the homepage's body and data preload, and the static site's catch-all (`/*` → `/index.html`) served the same file to every address without a file or rule of its own (`/ongoing`, `/glossary`, admin pages, unknown addresses).

The same day, every page gained a canonical of its own: `DefaultSeo` writes `canonicalUrl(pathname)` unless the page names one. That put a canonical naming `/` into the prerendered homepage, the file the catch-all also serves at those other addresses.

## Decision

- **The build writes an app shell beside the prerendered pages.** The prerenderer's `fallback: '-shell'` option (`client/vite.config.ts`) writes the entry as built, before any page is rendered into it, as `dist/index-shell.html`: `index.html`'s head with its `data-rh` fallback tags, the build's script and stylesheet, and an empty `#root`. No body content, JSON-LD, preload or canonical. The client mounts with `createRoot`, so an empty root costs nothing.
- **The backend's link-preview pages use it.** `config.storyPreview.shellUrl` is `${siteUrl}/index-shell.html`; `linkPreview.test.ts` holds its file name to the vite option.
- **The homepage's file keeps no raw canonical.** `DefaultSeo` now writes one into every prerendered page, and the prerender strips it from `dist/index.html` again (`finishPrerenderedPage`), because the catch-all serves that file at other addresses, where a canonical naming `/` would contradict the one each page's Helmet then sets. The homepage gets its canonical from `DefaultSeo` once its script runs. Every other prerendered page keeps its own: only its own address serves its file.
- **The catch-all is unchanged.** It still serves `dist/index.html`, so `/ongoing`, `/glossary`, admin pages and unknown addresses get the homepage's file without its canonical. Pointing it at the shell is a possible follow-up, not decided here (Consequences).

This amends ADR-0040, whose file is unchanged: "the client's own index.html" there is now the client's app shell.

## Consequences

- A link-preview page's raw HTML is its own head over an empty root: no homepage content, preload or canonical that contradicts its own. The shell is about 3 KB instead of about 170 KB, so the backend fetches and holds less.
- A crawler that runs no JavaScript sees no body text on these pages, as it saw none of the page's own before (the homepage's body was never the page's). Rendering crawlers (Google) see the page as before.
- The shell's name is a contract between the client build and the backend's config, held by a test. The client build fails when the shell was not written or its root is not empty, or when the homepage's file names a canonical (`buildOutputCheck()` in `client/src/lib/buildOutputCheck.ts`). Until a client build has written the file, the static site answers its address through the catch-all with the prerendered homepage, which still works as a shell, so neither the first deploy nor a client rollback to a build from before 2026-12-28 needs an order.
- `/ongoing`, `/glossary`, admin pages and unknown addresses still get the homepage's file, its body and data preload included, until their script replaces it. A possible follow-up is a `render.yaml` catch-all to `/index-shell.html`. Any page would then show the shell to a crawler without JavaScript, and the homepage's raw canonical could return. It would need two pushes, the client build that writes the shell first, since Render applies a blueprint's routes when it syncs, before that deploy. After the sync, the owner would have to check the dashboard's rules, because Render keeps a rule its blueprint no longer names.

## Alternatives considered

- **Strip the homepage's body, JSON-LD and preload in the backend** (keep fetching `index.html`). It would tie the backend to the homepage's markup, and every change of the homepage could leak through again.
- **Build the shell in our own Vite plugin.** The prerenderer already writes the unprerendered entry when asked; a second writer would have to run before the prerender rewrites `index.html`.
- **Render the page's content into the shell on the backend** (headline, summary, AI label, source link). A second renderer of AI text that would have to mirror the approved label copy and switches, with unstyled content flashing before the client replaces it. Left for a later decision.
- **Keep the homepage's canonical in `dist/index.html`.** Correct at `/`, wrong at every address the catch-all serves it to. It could return if the catch-all ever serves the shell and the dashboard keeps no older rule.
