# Site Profile

Who the site is, in one checked-in file: `shared/site-profile.json`. Name, claim, addresses, operator, crawler identity, support link, social links, podcast identity and topics live there and nowhere else in code, so a newsroom that forks the engine edits this file (plus the hand edits below) and gets its own site. With this repository's profile the site, emails, feeds, API and every LLM prompt are byte for byte what they were before the profile existed.

## What the profile holds

| Key | What reads it |
|-----|---------------|
| `name`, `titleTagline`, `claim`, `claimSupport` | Page titles and meta, `index.html`'s head, the footer, newsletter and confirmation emails, RSS and OpenAPI titles, link previews, the carousel PDF, push notices, every prompt that names the site (`research.ts`, `podcast*.ts`, `bluesky.ts`, `mastodon.ts`, `uplifting-select.ts`) and research's "our outlet"; with `siteUrl`, the Simple Analytics server events' user agent (`serverUserAgent()`: the name in one word, any bot, spider, crawler or agent word dropped, since Simple Analytics leaves such events out) |
| `upliftingEditionName` | The second edition everywhere (newsletter edition copy and slug prefix, podcast show, notices, OpenAPI) |
| `language` (optional, default `"en"`) | The language readers get: what the reader-facing prompts write in, `<html lang>`, the feeds' and the newsletter's declared language, JSON-LD `inLanguage`, reader-facing dates ("Language" below) |
| `siteUrl`, `apiUrl` | Defaults of `SITE_URL`/`CLIENT_URL` and `API_URL` (the env vars still win on the server); `config.siteDomain` is `siteUrl`'s host, never the env var's |
| `operator` | Imprint and privacy contact (`ImprintPage`, `ObfuscatedAddress`, `ObfuscatedEmail`); `founderProfile: false` hides `ProfileCard` (this site's founder card with photo and links) |
| `crawler.productToken`, `crawler.infoUrl` | The crawler's user agent and the robots.txt token it is matched by (`.context/content-extraction.md`, "Crawler identity"); the methodology page's line naming the crawler |
| `support` (or `null`) | Ko-fi button, banner, menu and footer links, the newsletter's donation block, the podcast's `podcast:funding` tag and show-note line, `/no-ads-no-tracking`'s "How We Stay Free". `null` leaves every one of them out |
| `social.githubRepo` (required: AGPL source offer), `bluesky`, `mastodon`, `applePodcasts` (each may be `null`) | Footer, newsletter footer, `fediverse:creator`, listen options. A `null` link is left out wherever it shows |
| `podcast` (server only) | Show titles (also the show the podcast prompts name), author, owner email, audio host, artwork, categories, feed GUIDs and listen links of both shows (`config.podcast`). **Never change a `feedGuid` once a feed is published**; a fork makes its own (UUIDv5, as the file's `$comment` says) |
| `topics` | Slug, name and color (`amber`, `teal`, `red` or `indigo`) of each top-level topic, in display order: menu, homepage and `/issues` order, color strips (site and newsletter), category colors and patterns, prompts' issue order, the widget generator, the example topics of the OpenAPI document and the free API page (`exampleTopic()`: the first, second and third, counting round a shorter list) |

The server validates the file at startup (`server/src/lib/siteProfile.ts`, zod, strict objects: a misspelled key, a trailing slash on `siteUrl`, `apiUrl` or `crawler.infoUrl`, a `language` that is not a BCP 47 tag in its canonical form ("es", "es-CL", "pt-BR"; never "ES" or "es_CL") or whose primary subtag is not a 2- or 3-letter language `Intl.DisplayNames` knows (so no "spanish", "deutsch", "root" or "und"), an unknown color, a duplicate slug or no topics stops the server). The client imports it at build time (`client/src/siteProfile.ts`), so a change needs a new build. Server code reads it as `config.site`; client code through `config.ts` (`BRAND`, `SITE_NAME`, `SITE_URL`, the links) and `lib/seo.tsx`.

`index.html` carries placeholders that `fillSiteHtml()` (`client/src/lib/siteHtml.ts`) fills at build time, HTML-escaped (`.context/seo.md`).

## The operator's details in the bundle

The operator's name, postal address and email are a person's home address on this site, so no built JS or HTML file carries them as readable text, as `ObfuscatedAddress` and `ObfuscatedEmail` arranged before the profile existed. Vite would inline the whole JSON file, so the production build takes it through `siteProfilePlugin()` (`client/src/lib/siteProfileModule.ts`, first in `vite.config.ts`'s plugins): every `operator` string becomes a call that builds it from character codes at run time, every `$comment` is left out, and so is `podcast`, which only the server reads (its owner email is the operator's). The values the code sees are unchanged; the imprint still assembles them in the browser after load. Builds only: tests and the dev server read the file as it is. `siteProfileModule.test.ts` builds `siteProfile.ts` with and without the plugin and fails if any operator string or note text is readable with it (and checks that it is without, so the check can fail). Pages in the founder's own voice (`/about`, `/stewardship`, `ProfileCard`) name him in plain text, as they always did.

## The identical-output guarantee

With the default profile nothing a reader, subscriber, listener, crawler or model sees changes. Held by:

- `server/src/prompts/siteProfile.test.ts`: snapshots of every prompt that reads the name, recorded on the code before the profile existed. A changed snapshot means a prompt changed; never update it to make a profile change pass. It and the other exact pins run only under this site's profile ("A fork's own test suite").
- The existing snapshots and exact-string tests: the newsletter HTML, `promptInputs`, the public API contract (`api:snapshot`), the AI label tests.
- `client/src/lib/siteHtml.test.ts`: the filled `index.html`, its head lines pinned as they were before the profile, `<html lang="en">` included.
- `server/src/prompts/outputLanguage.test.ts`: no output-language block in any prompt with an English profile ("Language").
- `server/src/prompts/englishPins.test.ts`: the prompts `withOutputLanguage` wraps, pinned as they were at 3ce7fc2, before the profile had a language: the glossary, overview, research pass, Background and context step versions as literals, and research's write, repair, derive and lead and the fact check (both copying-rule variants) as snapshots. Like the other pins, never update them to make a language change pass.
- When the profile code was introduced (2026-12-28), the client was built before and after: all 234 prerendered pages and public files identical (HTML compared with asset hashes normalized) but `version.json`, which carries the build time; CSS byte-identical. Only JS chunks differ, as they now read the profile.

## The leak tests

A fork's worst residue is this site's brand left in places nobody looks. Two tests render with a fork's profile (`shared/fixtures/fork-site-profile.json`, "Civic Signal": no support link, no Bluesky, other topics) and fail on any "Actually Relevant", "Actually Uplifting", `odinmb`, Ko-fi, the operator's name or address:

- `server/src/siteProfile.fork.test.ts`: user agents (the analytics one also never reads as a robot's), config identity, confirmation email, newsletter HTML (both editions), edition copy, podcast feeds and show notes, RSS, OpenAPI (also none of this site's topics in its examples), AI label copy, every prompt.
- `client/src/siteProfile.fork.test.tsx`: shared copy and identity, topics and colors, the filled `index.html`, the footer, the imprint, the free API page's topics, feeds and example slugs, the admin's feed prompts for an AI model.

A new place that names the site should read the profile and be added to one of these.

## A fork's own test suite

A fork's suite passes under its own profile with no test rewritten (measured on 2026-12-28 with the fork fixture, its topics and the hand edits below: every unit, DB and coverage run green). Before, 75 server and 127 client tests failed there on this site's name, addresses, topics or colors. Three kinds of test:

- **Derived from the profile**, nearly all of them: a test reads the expected name, address, edition name, show title, crawler token or topic from `config.site`/`siteProfile` (server) or `SITE_NAME`/`SITE_URL`/`BRAND`/`SITE_PROFILE` (client), and fixtures take their topics from the profile's list (`exampleTopic(i)`, its first, second, last). Under this profile each expects exactly what it expected before.
- **Pins of this site's output**, upstream only: `describe.runIf(isUpstreamProfile())`/`it.runIf(...)` on the prompt snapshots (`prompts/siteProfile.test.ts`, `prompts/englishPins.test.ts`, the social, uplifting-shortlist and podcast cases of `promptInputs.test.ts`), the newsletter's byte-for-byte snapshot and `siteHtml.test.ts`'s head lines. `isUpstreamProfile()` (`src/test/upstreamProfile.ts` in each package) is true when the profile's name and `siteUrl` are this site's (`UPSTREAM_IDENTITY`). Here they run, so a changed snapshot still means a prompt changed: never update one to make a profile change pass.
- **Conditional on a field**: a check of something the profile may leave out runs only when it is there (the Ko-fi funding tag and the donation ask when `support` is set, the Apple badge when `applePodcasts` is, the homepage banner layout with four topics or more, the newsletter footer's social icons with a Bluesky or Mastodon link, the homepage support banner's placement with `support`). Measured again on 2026-12-28 after `site:init` for climate-solutions (four topics, no support or social link) with `GITHUB_REPOSITORY=example/climate-desk`: server 6,072 passed and 21 skipped, client 1,993 passed and 4 skipped.

The guard: `upstreamProfile.test.ts` in each package fails when the repository is this site's (`GITHUB_REPOSITORY` is `OdinMB/actually-relevant`, or without it the clone's `origin` is) while `isUpstreamProfile()` is false, so a profile edit here cannot switch the pins off unnoticed. A fork's CI and clone name its own repository; with neither (a tarball, no remote) the guard passes.

A fork still needs at least three topics (the homepage and edition tests lay sections out from them) and the hand edits the tests check: `shared/routes.json`, `render.yaml` and the three `client/public/` files. The blueprint tests (`server/src/blueprint.test.ts`) keep comparing `render.yaml` with the profile's topics and addresses under any profile, because `render.yaml` is what Render deploys. The leak tests run under every profile. `docs/run-your-own.md` tells the adopter.

## Language

`language` is the language readers get, a BCP 47 tag ("es", "es-CL"); left out, it is "en". Any English tag ("en", "en-GB") keeps every prompt as it is, byte for byte; only "en" itself keeps the formatted dates en-US and leaves `inLanguage` out, so this site's output is unchanged (the prompt snapshots, `siteHtml.test.ts` and a client build at 3ce7fc2 compared with one after the language change on 2026-12-28: with asset hashes normalized, 368 of 472 files identical, every HTML, CSS and public file among them; only JS chunks and `version.json` differ).

**The prompts.** Every prompt whose output readers see goes through `withOutputLanguage` (`server/src/prompts/outputLanguage.ts`). For a language other than English it opens with one `<OUTPUT_LANGUAGE>` block: every text readers see, published or spoken, in that language whatever the source's; the prompt's English rules (English or American spelling, a quote translated into English) apply to that language instead, and its English examples show the pattern, not the language; titles, labels and headlines capitalized as that language does, never in English title case; names as that language's news writes them; ids and fixed values as given. The block is fixed for a deployment, so it sits first, in the cached prefix of a cached prompt. The prompts that take it: the full assessment; research's write, repair, derive and lead; a research pass's update rewrite and Background; the context card draft; the glossary's naming, merge (both give the headwords) and entry; the overview founding draft, stands, review and re-center (each may write the title); the podcast dialogue (its episode title and summary too); the Bluesky and Mastodon posts. The rest answer with ids, ratings, tags, verdicts or internal records and stay as they are: pre-assessment, reclassification, the emotion tag, selection, dedup, related stories, research's queries, extraction and earlier coverage, the checks, the overview link and its checks, the glossary's "helps" call, the Update note's choice of lines. One check changes with the language: the fact check takes a key quote translated into the site's language (`READER_LANGUAGE_NAME`), not only into English. Schema `.describe()` texts stay English. `prompts/outputLanguage.test.ts` builds every reader-facing prompt under "es" (block first, once, inside a cached prompt's stable part) and "en" (no block), and the internal ones under "es" (no block): a new prompt whose output readers see takes `withOutputLanguage` and a line in that test.

**Declared and formatted.** `<html lang>` (`__SITE_LANGUAGE__` in `index.html`, `fillSiteHtml`), the RSS feeds' `<language>`, the podcast feeds' `<language>` and their transcripts' `language`, the newsletter email's `<html lang>`, a Mastodon post's `language` (the primary subtag only, "es" for "es-CL", since Mastodon takes an ISO 639 code), a Bluesky post's and reply's `langs` (the full tag; left out for "en", `postLangs()` in `lib/bluesky.ts`), and `inLanguage` on the JSON-LD of stories, the site, topic pages, episodes and ongoing stories (`structured-data.ts`, left out for "en"). Reader-facing dates format in the language's locale (`SITE_LOCALE`: client `siteProfile.ts`, server `lib/siteLanguage.ts`; "en" is "en-US"): story cards and the story's meta row, sources, Updates, context cards, the glossary, overviews and their activity strips, episode dates, the story preview image and the carousel; the glossary index sorts by the language. The admin's own dates and counts stay en-US. No code title-cases reader text (checked 2026-12-28: no title-case helper or `capitalize` class on a reader's path).

**What stays English** (a fork translates it by hand, or measures it):

- **UI text is English; translate client strings by hand**: every page and component, the AI labels (`client/src/components/ai/aiDisclosureCopy.ts`, `server/src/lib/aiLabelCopy.ts`; this site's wording is owner-approved, a fork's labels are its own transparency record's), and the server's fixed copy: the confirmation email (its `<html lang>` stays "en" with its text), the newsletter's frame and subject ("Week 43: …"), feed channel descriptions, the social posts' metadata line ("found on …", "AI-generated"), link-preview descriptions, the podcast opener, sign-off and show-note lines.
- **Text code composes from internal records.** Research extracts facts as English statements and fields, which code reads (numbers, dates, credits); an Update note's lines are written by code from them (`researchPassNoteLines.ts`, the first pass's note in `articleVersions.ts`), so a fork's Update notes come out in English.
- **Numbers inside English words**: the context cards' charts and tiles (`compact()` and `spelledNumber()` in `storyContextVisuals.ts`: "2.88bn", "1.2 billion", "400,000") and the Update note lines' figures (`plain()` in `researchPassNoteLines.ts`) format in en-US, because the "bn", "m", "billion", "million" and "as of" around them are English too; switching only the separators to the site locale would give mixed text. A fork localizes the words and the separators together.
- **Podcast checks that read English wording** (`services/podcastDialogue.ts`): the outro's no-sign-off check (`CLOSING_RE`: "thanks for listening", "see you next time"), the standalone episode's rule against relative dates (`RELATIVE_TIME_RE`: "this week", "last month"), and the speaker-prefix check (`PREFIX_RE`: "Host:", "Speaker:"). In another language they find nothing, so those rules go unenforced until a fork adds its language's wording.
- **Podcast voices and the TTS language**: ElevenLabs `eleven_v4` is called with `language_code: 'en'` (`lib/elevenlabs.ts`) and two English voices (`config.podcast`); a fork chooses voices for its language, changes the code and runs the listening test again. The spoken-length aim (`config.podcast.spokenCharAim`) was measured on English dialogue.
- **Checks tuned on English**: the prompts (`.context/prompting.md`), and code checks that read written text: the copying check's mid-sentence capitals for names, the fact check's number hints (digits as English writes them, so "1.200" or "3,5" can be named as not found), the glossary's plural lookup (`glossaryKeys.ts`, a final -s), and the eval's English checks (`labelTitleDistinct`, the Latin-script check).

## What a fork still edits by hand

These stay outside the profile, because generating them would change this site's built output or they are content, not identity.

**`npm run site:init` writes the first three** (`server/src/scripts/site-init/`), with the profile itself: from a kit's top-level topics and its flags it writes `shared/site-profile.json` (crawler token from the name, support and social links `null` but `githubRepo`, UUIDv5 feed GUIDs, the operator from flags or `TODO` placeholders, `founderProfile: false`), validated with the server's parser, then `shared/routes.json`, `render.yaml` and the three `client/public/` files; all six are computed before any is written, and `--dry-run` writes nothing. It is refused in this repository while the profile is this site's, unless `--force`. A second run rewrites the whole profile from its flags, so the three stay hand edits only after a later hand change of the profile. Its test (`siteInit.test.ts`) runs the checks of `blueprint.test.ts` (shared through `server/src/test/renderBlueprint.ts`), `lib/siteProfile.test.ts` and `client/src/siteProfile.test.ts` on what it writes. It cannot run on a profile that fails validation (the server validates it on import): restore the file first.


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
- **A site in another language**: the interface's text, the AI labels, the fixed copy and the podcast voices ("Language", "What stays English").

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
| `server/src/scripts/site-init/` | `npm run site:init`: a fork's profile and the files tests hold to it |
| `server/src/lib/siteLanguage.ts` | `SITE_LANGUAGE`, `SITE_LOCALE`, `isEnglish()`, `primaryLanguage()`, `languageName()`, `localeFor()` (a copy of the client's, as the server cannot import TypeScript from `shared/`) |
| `server/src/prompts/outputLanguage.ts` | The output-language block, `withOutputLanguage()` |
| `server/src/config.ts` | `config.site`, `siteDomain`, URL and podcast defaults |
| `server/src/services/newsletterSiteParts.ts` | Newsletter color strip, support block, social links |
| `client/src/siteProfile.ts` | Client import, `TOPIC_SLUGS`, `topicColorName()`, `SITE_LANGUAGE`, `SITE_LOCALE` |
| `client/src/lib/siteHtml.ts` | `index.html` placeholders |
| `server/src/prompts/siteProfile.test.ts` | Prompt pins |
| `server/src/siteProfile.fork.test.ts`, `client/src/siteProfile.fork.test.tsx` | Leak tests |
