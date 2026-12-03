---
status: draft
type: feature
complexity: complex
---

# Ongoing stories on the public site, round 3 (activity strip, /ongoing B3, homepage H5, issue I4, story S2)

## Problem

The owner approved round-3 mockups (`/mnt/project-files/2026-12-03_ongoing-mockups/`: `round3/B3-ongoing.html`, `round3/H5-home.js` boxed, `round2/I-issue.js` timeline branch, `round3/S2-story-related.js`, helpers `round2/shared.js` `strip()`/`axisLabels()`). Today `/ongoing` is a flat list, the homepage shows a small two-title card, issue pages show nothing, and the story page's box links out through "See the full timeline". No public read carries the dates and turning points the shared activity strip needs, sub-area stories and overviews are colored brand pink instead of their section's color, and Related Stories repeats the development's own stories.

## Approach

**One data shape, one strip.** A new pure server helper computes an overview's *activity*: `{ earlier: number; stories: { datePublished, turningPoint }[] }`, its shown stories (`SHOWN_ENTRY`) of the last `config.overviews.activityDays` (183) oldest first, and the count before that window. Every read that names an overview serves it (additive):

- the story's `overview` field (`withOverview`; in OpenAPI `OverviewRef`): `activity`. `overviewOfStories` swaps its count `groupBy` for one `findMany` of the shown entries' `overviewId`, `role`, `story.datePublished`, which gives both count and activity, so it stays two queries.
- `GET /api/overviews` items (not in OpenAPI): `section` (the area's top-level issue, `{ name, slug }`, also on the head so `/ongoing/<slug>` gets the section color), `activity`, `latestTone`, `recent` (newest shown entries, at most 6: `slug`, `title`, `datePublished`, `roleKind`) and `latestSummary`. They are worked out once inside `publicOverviewList`, which is already cached for `listCacheSeconds`: one entries query plus one summaries query for the newest stories. A new `?issue=<slug>` returns only those whose area or section is that issue, filtered from the cached list. That way issue pages don't download every overview.
- `GET /api/homepage`'s `ongoing` (OpenAPI `homepageOngoingSchema`): `activity` and `latest` (`slug`, `title`, `datePublished`). `homepageOngoing` now maps from the enriched list (its own tone and issue queries go). It serves **every** open overview of each section instead of six, because the section needs its true "All N" and the tone filter can drop any of the six. Only the description changes ("up to six a section" becomes "every open one"), and the snapshot treats that as additive.

The client gets one `ActivityStrip` (plus `MonthAxis` for the month headers). Its window is a prop (183 days by default, 92 on the homepage and in the card chip), and the layout math lives in a pure module so it can be tested. The client works out its window from its own clock. Dots older than the window add to `earlier`, which draws the stub and "+N before Jun".

**Positivity rule (owner-decided 2026-12-03, kept in one place):** `ongoingShowsAt(latestTone, positivity)` in `lib/mix-stories.ts`, next to `positivityToEmotionTags`. It is true at 50. Otherwise the tone's tags must meet the position's tag set (`negative` is frustrating or scary), and a null tone shows only at 50, the way untagged stories drop out of the mix. The homepage and issue blocks apply it to every entry, and a block left with none hides. Strips always show every dot, and `/ongoing` is not filtered.

**Homepage (H5, owner update 2026-12-03).** `OngoingEntryCard` is a general unit sized like the compact story card (`border-l-4 rounded-r-lg bg-white px-4 py-3.5`, `h-full`). It works in a 3-column row or in Layout A's side stack, so the layout code can drop it into any story slot. The placement rule stays simple: one card per section that has an eligible development, in the last compact slot (the slot `SectionOngoingCard` uses today in all three layouts, so the "otherwise" case never arises with today's layouts; it falls back to the next free place when a section has fewer stories, as now). The card shows the **busiest** eligible development: most stories in the last 6 weeks, then the newest last story. Below the section's grid, `MoreOngoingList` (the boxed block) shows the next five by newest last story, plus "All N →" (N = the section's open developments before any filter) and a `MonthAxis` from md up. On phones it shows three lines, title above the strip. Developments that a section story or the hero already shows stay out of both, as they do today. The selection logic moves from `lib/section-ongoing.ts` into `lib/ongoing-blocks.ts` (`homepageOngoingBlock`, `issueOngoingBlock`), one module for "which developments a block shows".

**Issue pages (I4).** `IssueOngoingBlock` goes after the first story group, on page 1 only, fed by `usePublicOverviews({ issue: slug })`. It shows up to six open developments as rows, then a "+ N more, K of them quiet" button (`aria-expanded`) that opens the rest, with quiet ones in grey. When nothing open is left, it shows the newest quiet one under "Nothing in this issue is developing right now. The last one we followed:". "All ongoing stories →" links `/ongoing`. **CLS:** `IssueStoriesSkeleton` holds until both the stories and the list have settled (as `StoryPage` waits for context). A failed list shows no block. While prerendering the list is not asked for (`isLoading` false), so the static HTML has no block.

**/ongoing (B3).** `OverviewsIndexPage` is rebuilt from pure `lib/ongoing-index.ts` (`arrangeOngoing(overviews, now)`, which returns `leaders`, `groups` and `quiet`) and presentational cards in `components/overview/OngoingIndexCards.tsx`:
- *Most active now:* the top 3 open developments by stories in 6 weeks, ties broken by total stories. The first is a 2x2 card with five timeline rows (`recent[1..5]`, oldest first, `sm` up) and the latest story's summary (`markdownToPlainText`, clamp 3).
- *Also developing:* the rest, grouped by area. Each group heading shows the sub-area with its parent section in grey. The busiest area comes first (sum of 6-week counts, then size), and within a group the most recently active comes first. The first three cards of each group are tall (labeled strip plus latest-story link); on phones the latest link shows on the first card only. Phones show the first two cards and a "N more in <area>" button that reveals the rest.
- *Gone quiet:* everything not open (quiet, faded and editor-closed), newest last story first.
- Titles are the link, with an arrow. Meta lines are one line ("20 new in 6 weeks · 92 stories since May"; "4 stories · latest Nov 14 · 2 new"). There is no "See the full timeline" anywhere. A new `OngoingIndexSkeleton` replaces the "Loading…" text.

**Story page (S2).** `OngoingTimeline` takes `activity` (from `story.overview.activity`) and `markDate` (the story's `datePublished`). It draws the strip with this story ringed and the "Jun · ● This story · Now" line, and the label hides when the story falls outside the window. Its `h2` title becomes the link with an arrow, and "See the full timeline" goes. `OngoingChip` (story cards) gets the 92-day strip beside "Ongoing · N stories". The fallback `OngoingCallout` stays as it is.

**Related Stories.** The related-stories cache entry also keeps the rest of the cosine candidate pool (`backups`, cosine order). At read time `getRelatedStories` fetches source, ranked ids and backups. It drops every story whose `overview` slug equals the source's, then fills up to `limit` from the backups, which pass the same filter. Membership is read fresh on every request, as now. The ranking call does not change. Rejected: ranking with the exclusion baked in, because it would freeze membership into a 72-hour cache. Rejected: filtering on the client, because the freed places could not be refilled.

**Section color at its source.** Public stories carry their issue's `parent` (`{ name, slug } | null`, on `issue` and `feed.issue`, in `PUBLIC_STORY_SELECT` and OpenAPI, additive). The new `sectionColor(issue)` in `lib/category-colors.ts` resolves a sub-area to its parent's color. `StoryCard`, `StoryPage`, `IssuePage` (its own color and the sub-topic chips), `OverviewPage` and every new ongoing element use it (the overview head's new `section`). That fixes Existential Threats sub-area cards showing pink.

**AI badge on development titles: needs the owner, not decided here.** `.context/ai-transparency.md` row 17 records the owner's decisions of 2026-12-02 as "no extra AI tag", **with the title keeping its badge** (on `/ongoing` titles, the card chip, the compact timeline and the homepage card). The round-3 mockups drop that badge. CLAUDE.md also puts AI label changes with the owner. So every new or touched development title renders through one `OngoingTitleText` (`components/overview/OngoingTitle.tsx`), and the badge hangs on one constant, `OVERVIEW_TITLE_BADGE` in `overviewCopy.ts`. **It ships `true`, keeping the recorded state**, and flipping it to false is a one-line change plus row 17's update once the owner confirms. Story cards' own badges stay. Latest-story and timeline-row headlines carry no badge, following the precedent in row 17 for the compact timeline's rows.

**Alternatives considered.** *Fetch each overview page for its strip:* rejected, N extra requests and layout shift. *A client lookup map in place of `activity` on the story field:* rejected, cards on issue, search and related pages would have no data. *Keep the six-per-section cap and add a count field:* rejected, the tone filter would still starve sections. *Separate strip renderings per page:* rejected, the owner asked for one component.

## Changes

| File | Change |
|------|--------|
| `server/src/services/overviewActivity.ts` | **New.** *Responsibility:* turn an overview's shown entries into its activity window. *Exports:* `overviewActivity`, `type OverviewActivity`. Pure. |
| `server/src/config.ts` | `overviews.activityDays: 183`. |
| `server/src/services/overviewPublic.ts` | `HEAD_SELECT` adds `issue.parent`; `head()` adds `section`. `overviewOfStories` serves `activity` (the count query becomes the entries query). `publicOverviewList` enriches items (`activity`, `latestTone`, `recent`, `latestSummary`). `servedOverviewList(limit, issue?)` filters the cached list. `homepageOngoing` maps from the list, adds `activity` and `latest`, and drops the per-section cap and its two queries. |
| `server/src/routes/public/overviews.ts` | `listQuerySchema` adds `issue` (slug-shaped, optional). |
| `server/src/services/relatedStories.ts` | `RelatedEntry.backups`; `getRelatedStories` filters out the source's overview members and refills from `backups`. |
| `server/src/services/storySelect.ts` | `issue` and `feed.issue` select `parent: { name, slug }`. |
| `server/src/lib/openapi.ts` | `overviewActivitySchema` (ref `OverviewActivity`; turning flag described with `aiField`), added to `OverviewRef` and `homepageOngoingSchema` (plus `latest`), the issue `parent`, and the `ongoing` description. Then `npm run api:snapshot --prefix server` (additive). |
| `shared/types/index.ts` | `OverviewActivity`; `activity` on `PublicStoryOverview` and `HomepageOngoing` (+ `latest`); `PublicOverviewHead.section`; `PublicOverviewListItem` (`activity`, `latestTone`, `recent`, `latestSummary`) as `PublicOverviewList.overviews`; `parent` on `PublicStory.feed.issue`. |
| `client/src/lib/api.ts`, `client/src/hooks/usePublicOverviews.ts` | `overviews.list(limit?, issue?)`; `usePublicOverviews(opts?: { issue })` keyed by issue. |
| `client/src/lib/category-colors.ts` | `sectionColor(issue)` (parent first). |
| `client/src/lib/mix-stories.ts` | `ongoingShowsAt(latestTone, positivity)`, the one place for the tone rule. |
| `client/src/lib/ongoing-blocks.ts` | **New**, replaces `lib/section-ongoing.ts` (and its test). *Responsibility:* which developments the homepage and issue blocks show. *Exports:* `homepageOngoingBlock`, `issueOngoingBlock`. |
| `client/src/lib/ongoing-index.ts` | **New.** *Responsibility:* arrange `/ongoing` (leaders, area groups, gone quiet). *Exports:* `arrangeOngoing`, `newInWeeks`. |
| `client/src/components/overview/activityStrip.ts` | **New.** *Responsibility:* the strip's and axis's geometry for a window (dot positions, turning size, track, earlier count, month ticks, axis labels, mark). *Exports:* `stripLayout`, `monthAxis`, `STRIP_DAYS`, `HOME_STRIP_DAYS`. Pure. |
| `client/src/components/overview/ActivityStrip.tsx` | **New.** *Responsibility:* draw the strip (`aria-hidden`; the counts are in text). *Exports:* `ActivityStrip`, `MonthAxis`. Props: `activity`, `color`, `days`, `height`, `dot`, `labels`, `markDate`, `grey`, `now`. |
| `client/src/components/overview/OngoingTitle.tsx` | **New.** *Responsibility:* a development's title as every ongoing element shows it (badge per `OVERVIEW_TITLE_BADGE`), and the title link with the nudging arrow. *Exports:* `OngoingTitleText`, `OngoingTitleLink`. |
| `client/src/components/overview/overviewCopy.ts` | `OVERVIEW_TITLE_BADGE`; `newLine` / `cardMeta` strings ("20 new in 6 weeks · 92 stories since May", "4 stories · latest Nov 14 · 2 new"). |
| `client/src/components/overview/OngoingEntryCard.tsx` | **New**, replaces `SectionOngoingCard.tsx` (and its test). The homepage's compact-sized single-development card. |
| `client/src/components/overview/MoreOngoingList.tsx` | **New.** The boxed "More ongoing in <Section>" block. |
| `client/src/components/overview/IssueOngoingBlock.tsx` | **New.** The issue page's "Ongoing in <Issue>" block with its fold. |
| `client/src/components/overview/OngoingIndexCards.tsx` | **New.** `/ongoing`'s `ActiveCard`, `DevelopmentGroup` (owns the phone "N more" state), `GoneQuietList`. |
| `client/src/components/overview/OngoingTimeline.tsx` | Strip with this story's mark and label; the title becomes the link; "See the full timeline" removed; new props `activity`, `markDate`. |
| `client/src/components/overview/OngoingLink.tsx` | `OngoingChip`: the strip beside "Ongoing · N stories"; the title through `OngoingTitleText`. |
| `client/src/components/skeletons/OngoingIndexSkeleton.tsx` (+ `index.ts`) | **New.** The skeleton for `/ongoing`. |
| `client/src/pages/HomePage.tsx` | `IssueSection` takes the block (`card`, `more`, `total`), puts `OngoingEntryCard` in the last compact slot and `MoreOngoingList` under the grid. |
| `client/src/pages/IssuePage.tsx` | The list query; the skeleton waits for it; the block after group 0 on page 1; `sectionColor` for the page and the sub-topic chips. |
| `client/src/pages/OverviewsIndexPage.tsx` | Rebuilt per B3 from `arrangeOngoing`; uses the skeleton. |
| `client/src/pages/StoryPage.tsx`, `client/src/components/StoryCard.tsx`, `client/src/pages/OverviewPage.tsx` | `sectionColor`; `StoryPage` passes `activity` and `markDate` to `OngoingTimeline`. |
| `.context/public-website.md`, `.context/overviews.md` ("Public"), `.context/embeddings.md` (related), `.context/ai-transparency.md` (row 17: the new elements and the open badge question), `client/.context/skeletons.md` | Behavior docs in the same change. |

## Tests

- `overviewActivity`: splits at the window edge, counts `earlier`, keeps turning flags, orders oldest first, returns an empty window for an overview with only old stories.
- `overviewPublic` (db tests): list items carry `section` (a sub-area's parent), `activity`, `recent` (≤6, newest first), `latestSummary`; `?issue` matches area or section; the story field's `activity` and count agree; `homepageOngoing` returns every open overview per section, each with `latest`.
- `relatedStories.db.test`: a related story in the source's overview is dropped and the next backup fills its place; a backup in the overview is skipped too; a source in no overview gives the same list as before.
- `activityStrip.ts`: positions within the window, the earlier stub only with older stories (including dots the 92-day window pushes out), the track spanning first to last, month ticks, the mark found or absent.
- `ongoing-blocks.ts`: homepage picks the busiest (6-week count, then newest), leaves out featured and hero developments, gives the next five by newest, an unfiltered total, no block when nothing qualifies; the issue block's six visible, its fold (with the quiet count), the quiet fallback, area-or-section matching.
- `ongoingShowsAt`: every position, including a null tone.
- `ongoing-index.ts`: leaders by 6-week count with the tie-break, group order and in-group order, gone-quiet membership.
- `sectionColor`: a sub-area gets its parent's color.
- Components: on `/ongoing` the phone "N more" button reveals the rest; `IssueOngoingBlock`'s fold toggles `aria-expanded` and shows the rest; `OngoingTimeline` rings this story, shows no "See the full timeline", and its title links the overview; `HomePage` puts the entry card in the last compact slot (Layout A's side stack and the B/C row) and hides both blocks when the dial leaves none.
- The contract snapshot test after `api:snapshot`; update `OverviewsIndexPage.test`, `OngoingTimeline.test`, `HomePage*.test`, `IssuePage.test`, `StoryPage.test` for the new shapes.

## Out of Scope

- Removing the AI badge from development titles (the owner's confirmation first; a one-constant flip plus row 17).
- The `/ongoing/<slug>` page's layout, RSS feeds, link previews, the widget and the newsletter.
- Prerendering `/ongoing` or issue-page ongoing blocks.
- Related Stories' preference for the same issue area (the S2 mockup's comment); cosine order only.
- Server-side tone filtering of `ongoing` (the dial stays client-side).
