# Site Profile

Who the site is, in one checked-in file: `shared/site-profile.json`. Name, claim, addresses, operator, crawler identity, support link, social links, podcast identity and topics live there and nowhere else in code, so a newsroom that forks the engine edits this file (plus the hand edits below) and gets its own site. With this repository's profile the site, emails, feeds, API and every LLM prompt are byte for byte what they were before the profile existed.

## What the profile holds

| Key | What reads it |
|-----|---------------|
| `name`, `titleTagline`, `claim`, `claimSupport` | Page titles and meta, `index.html`'s head, the footer, newsletter and confirmation emails, RSS and OpenAPI titles, link previews, the carousel PDF, push notices, every prompt that names the site (`research.ts`, `podcast*.ts`, `bluesky.ts`, `mastodon.ts`, `uplifting-select.ts`) and research's "our outlet"; with `siteUrl`, the Simple Analytics server events' user agent (`serverUserAgent()`: the name in one word, any bot, spider, crawler or agent word dropped, since Simple Analytics leaves such events out) |
| `upliftingEditionName` | The second edition everywhere (newsletter edition copy and slug prefix, podcast show, notices, OpenAPI) |
| `siteUrl`, `apiUrl` | Defaults of `SITE_URL`/`CLIENT_URL` and `API_URL` (the env vars still win on the server); `config.siteDomain` is `siteUrl`'s host, never the env var's |
| `operator` | Imprint and privacy contact (`ImprintPage`, `ObfuscatedAddress`, `ObfuscatedEmail`); `founderProfile: false` hides `ProfileCard` (this site's founder card with photo and links) |
| `crawler.productToken`, `crawler.infoUrl` | The crawler's user agent and the robots.txt token it is matched by (`.context/content-extraction.md`, "Crawler identity"); the methodology page's line naming the crawler |
| `support` (or `null`) | Ko-fi button, banner, menu and footer links, the newsletter's donation block, the podcast's `podcast:funding` tag and show-note line, `/no-ads-no-tracking`'s "How We Stay Free". `null` leaves every one of them out |
| `social.githubRepo` (required: AGPL source offer), `bluesky`, `mastodon`, `applePodcasts` (each may be `null`) | Footer, newsletter footer, `fediverse:creator`, listen options. A `null` link is left out wherever it shows |
| `podcast` (server only) | Show titles (also the show the podcast prompts name), author, owner email, audio host, artwork, categories, feed GUIDs and listen links of both shows (`config.podcast`). **Never change a `feedGuid` once a feed is published**; a fork makes its own (UUIDv5, as the file's `$comment` says) |
| `topics` | Slug, name and color (`amber`, `teal`, `red` or `indigo`) of each top-level topic, in display order: menu, homepage and `/issues` order, color strips (site and newsletter), category colors and patterns, prompts' issue order, the widget generator, the example topics of the OpenAPI document and the free API page (`exampleTopic()`: the first, second and third, counting round a shorter list) |

The server validates the file at startup (`server/src/lib/siteProfile.ts`, zod, strict objects: a misspelled key, a trailing slash on `siteUrl`, `apiUrl` or `crawler.infoUrl`, an unknown color, a duplicate slug or no topics stops the server). The client imports it at build time (`client/src/siteProfile.ts`), so a change needs a new build. Server code reads it as `config.site`; client code through `config.ts` (`BRAND`, `SITE_NAME`, `SITE_URL`, the links) and `lib/seo.tsx`.

`index.html` carries placeholders that `fillSiteHtml()` (`client/src/lib/siteHtml.ts`) fills at build time, HTML-escaped (`.context/seo.md`).

## The operator's details in the bundle

The operator's name, postal address and email are a person's home address on this site, so no built JS or HTML file carries them as readable text, as `ObfuscatedAddress` and `ObfuscatedEmail` arranged before the profile existed. Vite would inline the whole JSON file, so the production build takes it through `siteProfilePlugin()` (`client/src/lib/siteProfileModule.ts`, first in `vite.config.ts`'s plugins): every `operator` string becomes a call that builds it from character codes at run time, every `$comment` is left out, and so is `podcast`, which only the server reads (its owner email is the operator's). The values the code sees are unchanged; the imprint still assembles them in the browser after load. Builds only: tests and the dev server read the file as it is. `siteProfileModule.test.ts` builds `siteProfile.ts` with and without the plugin and fails if any operator string or note text is readable with it (and checks that it is without, so the check can fail). Pages in the founder's own voice (`/about`, `/stewardship`, `ProfileCard`) name him in plain text, as they always did.

## The identical-output guarantee

With the default profile nothing a reader, subscriber, listener, crawler or model sees changes. Held by:

- `server/src/prompts/siteProfile.test.ts`: snapshots of every prompt that reads the name, recorded on the code before the profile existed. A changed snapshot means a prompt changed; never update it to make a profile change pass.
- The existing snapshots and exact-string tests: the newsletter HTML, `promptInputs`, the public API contract (`api:snapshot`), the AI label tests.
- `client/src/lib/siteHtml.test.ts`: the filled `index.html`, its head lines pinned as they were before the profile.
- When the profile code was introduced (2026-12-28), the client was built before and after: all 234 prerendered pages and public files identical (HTML compared with asset hashes normalized) but `version.json`, which carries the build time; CSS byte-identical. Only JS chunks differ, as they now read the profile.

## The leak tests

A fork's worst residue is this site's brand left in places nobody looks. Two tests render with a fork's profile (`shared/fixtures/fork-site-profile.json`, "Civic Signal": no support link, no Bluesky, other topics) and fail on any "Actually Relevant", "Actually Uplifting", `odinmb`, Ko-fi, the operator's name or address:

- `server/src/siteProfile.fork.test.ts`: user agents (the analytics one also never reads as a robot's), config identity, confirmation email, newsletter HTML (both editions), edition copy, podcast feeds and show notes, RSS, OpenAPI (also none of this site's topics in its examples), AI label copy, every prompt.
- `client/src/siteProfile.fork.test.tsx`: shared copy and identity, topics and colors, the filled `index.html`, the footer, the imprint, the free API page's topics, feeds and example slugs, the admin's feed prompts for an AI model.

A new place that names the site should read the profile and be added to one of these.

## A fork's own test suite

The pins that hold this site's output identical fail under any other profile: measured on 2026-12-28 with a fork's profile and topics, 75 server and 127 client tests failed, nearly all on this site's name, addresses, topic names or colors (the prompt snapshots, page titles, feed titles, sitemap addresses). CI runs them and its `deploy` job waits for CI, so a fork updates those expectations once in its own repository (vitest's `-u` rewrites the snapshots) and keeps the leak tests, which pass under any profile. Here, never update a pin to make a profile change pass. `docs/run-your-own.md` tells the adopter.

## What a fork still edits by hand

These stay outside the profile, because generating them would change this site's built output or they are content, not identity:

- **`shared/routes.json`**: the `/issues/<slug>` pages (its order is the sitemap's, which differs from display order). `server/src/lib/siteProfile.test.ts` fails until they match the profile's topics.
- **`render.yaml`**: service names, domains and the rewrites (topic pages, feeds, story previews); `server/src/blueprint.test.ts` fails until each prerendered page in `shared/routes.json` has its rewrite and each rewrite host is a listed domain.
- **`client/public/`**, copied verbatim by Vite: `robots.txt` (sitemap line), `site.webmanifest` (`name`, and `short_name`, which no test checks), `widget.js` (API and site address, header, "Powered by", and the default `data-title`, the widget's accessible name). `client/src/siteProfile.test.ts` fails until they agree with the profile.
- **Images and fonts**: logos (`client/public/images/logo-*`, the uplifting wordmark in `BrandLogo.tsx`), favicons and app icons, the homepage's topic illustrations (`client/public/illustrations/<slug>.png`, one per profile topic; a missing one is hidden once it fails to load, `lib/decorativeImage.ts`, as the image is decorative with an empty `alt`), `og-image.png` (rerun `npm run images:og --prefix client`, which reads the profile's domain and claim), the founder's photo (`images/optimized/odin-profile-*`), the Nexa font.
- **Pages in this site's founder's own voice**: `/about`, `/stewardship`, `/compare`, `/news-fatigue`, `/no-ads-no-tracking` (body text), `/methodology`, `/thank-you`, and the `ProfileCard` photo and links (or `founderProfile: false`). Rewrite or remove them. They are linked from the header (the "Written & curated by AI" line opens `/methodology`) and the footer (`SiteFooter.tsx`: About, Methodology, How We Compare, News Fatigue, Thank You, No tracking, and "Take Over This Project" for `/stewardship`); removing one means its route in `App.tsx`, its line in `shared/routes.json`, its rewrite in `render.yaml` and its links.
- **Taglines that play on this site's name**: the newsletter banner's "Don't miss what's actually relevant." (`NewsletterBanner.tsx`, on the homepage and other pages) and the compare page's closing heading.
- **Topic content**: the issues themselves are database rows, with their page texts; a fork seeds its own from a starter kit (`.context/starter-kits.md`; `server/prisma/seedDatabase.ts` seeds this site's from `kits/actually-relevant/kit.json`). Their top-level slugs must match the profile's topics.
- **Analytics**: the Simple Analytics script in `index.html` is tied to this domain's account (a build with `SIMPLE_ANALYTICS_SCRIPT=off` leaves it out, as the demo does); the footer's Simple Analytics credit and the privacy page's paragraphs on it go with it.
- **Admin copy**: admin tab titles, job labels and some notice and job-note texts still say "Actually Relevant"/"Actually Uplifting"; only the fork's own editors see them. (The admin's feed prompts for an AI model read the profile.)
- **Marketing copy that paraphrases this site's topics**: the free API page's meta description and API description. Its feed list, domain count, topic names and example slugs read the profile.
- **The synthetic data set** (`server/src/scripts/synthetic-data/dataset.ts`) uses this site's topics, so the demo under a fork's profile shows a homepage without sections.
- **Env and services**: a fork's own `.env` (Plunk, OpenAI, Bunny, Bluesky and Mastodon tokens, `SITE_URL` etc.); `env.example` lists them.
- **`.github/FUNDING.yml`**, the README, `.context/` and the ADR log.

## Modifying

- **Naming the site somewhere new:** read `config.site.name` (server) or `SITE_NAME`/`SEO.siteName` (client), never a literal. In a Helmet `<title>`, pass one template string.
- **A new topic color:** add its palette in `client/src/lib/category-colors.ts` (full Tailwind class strings), its pattern in `category-patterns.tsx`, its hex in `server/src/lib/topicColors.ts` and its name to `TOPIC_COLOR_NAMES` (server) and `TopicColorName` (client). This changes the built CSS.
- **A new optional link:** make it `null`-able in both schemas and leave the element out when it is `null`; add the fork case to the leak tests.

## Key Files

| File | Purpose |
|------|---------|
| `shared/site-profile.json` | The profile |
| `shared/fixtures/fork-site-profile.json` | A fork's profile for the leak tests |
| `server/src/lib/siteProfile.ts` | Schema, loader, `siteDomain()` |
| `server/src/config.ts` | `config.site`, `siteDomain`, URL and podcast defaults |
| `server/src/services/newsletterSiteParts.ts` | Newsletter color strip, support block, social links |
| `client/src/siteProfile.ts` | Client import, `TOPIC_SLUGS`, `topicColorName()` |
| `client/src/lib/siteHtml.ts` | `index.html` placeholders |
| `server/src/prompts/siteProfile.test.ts` | Prompt pins |
| `server/src/siteProfile.fork.test.ts`, `client/src/siteProfile.fork.test.tsx` | Leak tests |
