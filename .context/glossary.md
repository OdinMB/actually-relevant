# Glossary

A fully automatic glossary of the terms our stories use that a general reader may not know (ADR-0088). The `build_glossary` step names terms per story, writes an entry once a term recurs, checks each sentence against its sources, and places entries beside the stories they help. No person approves anything; an editor may remove an entry or one of its matches afterwards. The measurement that preceded it is `server/src/scripts/eval/glossary.ts` (2026-12-02).

## The switch

One switch: the `build_glossary` job's enabled flag (`services/glossarySwitch.ts`, `glossaryOn()`, kept 30 s in memory, forgotten at once by `updateJob`). **The job is enabled in production** (the owner, by 2026-12-08): the row was seeded disabled and the owner switched it on, so the step runs nightly and readers see the entries shown. Were it disabled again, everything would answer as **Off** below.

- **Off** (seeded so by `20261203005324_glossary` and `seed-jobs.ts`): a run does nothing, Run now included; every public read answers as if no entry existed (no story entries, `/glossary` says `on: false`, entry pages 404, no sitemap lines, no link previews). Switching off empties the caches that may hold an entry (`GLOSSARY_CACHES`: `sitemap`, `link-preview-pages`, `glossary-list`, `glossary-page`, `glossary-story`).
- **On:** the step runs nightly as the last step of `daily_edition_chain`. Nothing is public until an entry is shown beside at least one published story.

## The job

`jobs/buildGlossary.ts`, `runBuildGlossaryJob`. Step 7 of `daily_edition_chain`, after `link_overviews`, in `GOES_ON_PAST_FAILURE` (a failure never stops the chain), `MODEL_JOBS` and `RESUMABLE_JOBS`, $10 spending warning level. It re-reads the switch between parts and before each entry and story. Each part works off what is left, so the backfill over the archive runs through the same job, oldest first and bounded per run (`config.glossary`), and a cut-off run resumes:

1. **Naming** (small tier, low effort): published stories never named, oldest first, 12 a call, at most 600 a run. Each story's title, label, summary and relevance summary; up to 4 terms a general reader would need explained. Stored in `glossary_story_terms` with each term's normalized key (`termKey`: diacritics stripped, lower case, leading "the" dropped, last word singularized).
2. **Grouping** (medium tier, low effort): keys named in at least 2 stories that no term holds yet, most-named first, 150 a call, at most 4 calls, against the existing headwords. The call groups synonyms under one headword and marks household names (WHO, NATO, renewable energy), which never get an entry. A key named in one story only waits until a second story names it.
3. **Entries**: terms not household, without an entry, named in at least 3 published stories within 90 days, at most 40 a run (`writeEntry`, `services/glossaryEntry.ts`):
   - one search, "what is <headword>", through story context's search (cached, publisher opt-outs honored, social sites dropped), up to 4 sources;
   - research's extraction on each source, the term as its "story", up to 6 facts each;
   - the large tier writes a headword, aliases and sentences citing fact ids (`buildEntryPrompt`: what it is, how it works, why it matters; nothing current, no figure that changes within months, own words);
   - code drops a sentence that cites nothing or an unknown fact, or copies a source (`checkCopying`, 12 words); research's fact check (small tier) drops a sentence its facts do not support or that renders a source sentence closely;
   - **at least 2 sentences** passing: `active`, with a slug. Fewer: `too_few`, never shown and never written again. A failed call leaves the term for the next run.
   No "where it stands" line is written: the entry links the ongoing story instead (Public).
4. **Placement** (small tier, medium effort): the named stories not looked at since the newest active entry was written, the last two days' first, then oldest first. Candidates come from a text lookup (headword and aliases, an optional plural, short all-caps names case-sensitive) and from the story's named terms' keys; a pair judged once is never judged again. The strict "helps" call gives each candidate `helps`, `passing` or `wrong_sense`; only `helps` is shown. At most 800 calls a run.
5. **Retirement**: an entry with at least 12 judged pairs of which under 20% say `helps` becomes `retired` and is no longer shown.

The failure share counts entry sentences drafted and dropped by the checks (`recordItems`). Technical failures (a call that gave nothing) past 20% of at least 5 calls raise an `items-failing:build_glossary` notice. Spend is recorded like every model job's (the OpenAI fetch and Tavily's `recordOtherCost`).

## Records

`services/glossaryRecords.ts` is every read and write of the job and of an editor:

- `glossary_story_terms`: one row per named story (terms, keys, model, `named_at`, `placed_at`).
- `glossary_terms` and `glossary_keys`: a term (headword, household) and its keys; a key belongs to one term at most (`headword`, `merge` or `alias`).
- `glossary_entries`: at most one per term; status `active`, `too_few`, `retired` or `removed`; the sentences with their source ids, the sources, the `record` (search query, each sentence drafted with its problems), models, prompt version, cost, `checked_at`.
- `glossary_matches`: one judged pair per entry and story (verdict, `via` text or named, model), `removed_at`/`removed_by` for an editor's removal.

## Public

`services/glossaryPublic.ts`, SELECT only. An entry is shown while the glossary is on, it is `active`, and it has at least one `helps` match not removed on a published story (`SHOWN_ENTRY_WHERE`).

- **A researched story's Background** (`.context/research-passes.md`, "Background") leaves out a `term` item that one of the entries beside the story explains (`coveredByEntry`: the same key as the headword or an alias, or one of them in the item's subject), read from the same cache as the entries (`servedStoryGlossaryNames`), so the entry shows instead. The aliases stay on the server.
- **Beside a story**: `GET /api/stories/:slug/glossary`, at most 3 entries, most widely shown first; the story page shows them after the body (`StoryGlossary`): headword, the AI label, the sentences with their source numbers, the sources, "Checked Dec 2026 · Explains N stories", the ongoing story's timeline, and a link to the entry's page. Not waited for: the cards sit below the text.
- **`/glossary`**: `GET /api/glossary`, every entry shown by headword. "Page Not Found" (`noindex`) while off or while no entry is shown.
- **`/glossary/<slug>`**: `GET /api/glossary/:slug` (404 with `no-store` when not shown), the entry plus its 20 newest stories and the `aiGenerated` marker (`headword`, `sentences`, `storyList`; the writer model). The page ends with the inline newsletter signup, "Follow stories like this: one email a week", after "Stories it explains" (after the sources when it lists none) and outside the AI-marked story list (`.context/public-website.md`, "Signup inside the content").
- **Timeline link**: while ongoing stories are public, the public ongoing story whose timeline holds the most of the entry's stories, when it holds at least 3 (`timelineFor`).
- These are site routes, not in the OpenAPI contract, as the story's `/context` and `/timeline`. Kept in memory 300 s (list) and 60 s (page and story entries), emptied as The switch says and after an editor's removal; a placement that shows an entry or a retirement empties them too. The page and story entries, which hold the timeline link, are also emptied when a write takes an ongoing story's link away (`OVERVIEW_LINK_CACHES`, `.context/overviews.md`, "Caches").
- **SEO**: neither page is prerendered or in `shared/routes.json`. The sitemap lists `/glossary` while any entry is shown and each shown entry's page (`lastmod` its check). Link previews: `/glossary/*` rewrites to `/api/page/glossary/*` (`render.yaml`, `linkPreviewPaths.ts`, `pagePreviews.ts`), with the "Glossary" section image and its "AI" badge (`.context/seo.md`).
- **AI label**: "Researched and written by [AI]." on every card and page, the researched-story label, confirmed by the owner for this surface on 2026-12-03 (`.context/ai-transparency.md`, row 19).
- **Methodology**: a "Glossary" section after "Ongoing Stories" (`GlossaryMethod.tsx`), shown only while the glossary is on (`useGlossaryOn`, the index's `on`; never while prerendering), so switching it on needs no change there. Its wording is owner-approved (2026-12-03).

## Admin

`/admin/glossary` (`GlossaryAdminPage`, `routes/admin/glossary.ts`, `services/glossaryAdmin.ts`): whether the glossary is on, how many stories are named and terms wait, and every entry newest first with its status, helps of judged, the drafted sentences and why each was dropped, sources, model and cost, and its judged stories. **Remove entry** (`POST /api/admin/glossary/:id/remove`) hides it everywhere and it is never written again; **Remove from this story** (`POST /api/admin/glossary/matches/:id/remove`) takes it off that story only. Both are final for the automation and empty the public caches.

## Cost

Measured on the local eval copy on 2026-12-03 (`glossary-build` cap, $0.20 spent): naming about $0.00004 a story, an entry about $0.012 in model calls plus one Tavily search ($0.008), a placement call about $0.0001. Filling the six-month archive (about 2,700 stories) is estimated at $2-4, and a month of new stories at well under $1.
