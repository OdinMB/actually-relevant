# Eval baselines

The measured results a later change is compared against. One section per baseline, newest first; a section is replaced only by a newer run of the same command, and says which commit it was measured on. How the evals work, their flags and bars: `model-eval.md`. The reports and the caches that make reruns free are not in the repository: they live in `DOCS/` on the machine that ran them, so on another machine every run is paid in full.

**Which gate a bar belongs to** (the owner, 2026-11-28; ADR-0083): research passes' gate (`PASS_EVAL_GATE`) waits for `eval:research`'s and the `update` step's bars only; **it is open since 2026-12-02** (the owner, ADR-0087), on "Update bars, 2026-12-01" below and the writing step's numbers in "A summary or blurb written again on a fact, 2026-12-01". The `context` step's bars, figure fields and cost included, are the card gate's (`CARD_EVAL_GATE`), which keeps a pass's cards from readers and holds no switch. The sections below keep the names they were measured under, so "the research-pass gate" in one written before that day counts the `context` bars too. **Overviews** (the owner, 2026-11-28; ADR-0084): their gate (`OVERVIEW_EVAL_GATE`) is open, on the linking, review, re-center and replay bars of "Overviews and research facts" below; the stands' bars (steps 4 and 5 there: `pass-pool`'s evidence, `stands`, `fact-check --facts stands`) belong to the stands gate (`OVERVIEW_STANDS_GATE`), which keeps "Where this stands" off and needs research passes' facts as well.

## Background in the article, 2026-12-03

A one-off measurement before the build, not a gate (`server/src/scripts/eval/explainer.ts` on the local branch `explainer-eval`, at 2aaf6c22; `DOCS/2026-12-03_explainer` and, with `--fallback`, `DOCS/2026-12-03_explainer-fallback`). The 30 gap keys' stories in the 11-month eval copy: each story's pool and version as `readLegacyImport` reads them (its newest research run's facts, all unjudged, and its researched text); 24 have a researched text, 6 fell back (written beside title, summary and relevance line). Writing on the large tier (gpt-6.1-sol, medium effort), research's checks on the small tier (code citation and copying checks, then the fact check with its copying rules), the strong judge (gpt-6.1-sol, high) once per story on every `compared`/`key_term` need and every `term` need, each kept sentence and each item's glossary overlap (the glossary measurement's per-story terms of groups in 3 or more stories). Spend: $2.27 of the cap `explainer` ($4): writing $0.375, checks $0.009, judge $1.89.

| Measure | 24 researched | 6 fallback | All 30 |
|---|---|---|---|
| Stories with an item kept | 16 | 5 | 21 |
| Items kept (term / baseline / precedent) | 24 (6/5/13) | 6 (3/2/1) | 30 (9/7/14) |
| Sentences drafted / kept by our checks | 33 / 28 | 9 / 6 | 42 / 34 |
| Kept sentences, strong judge: supported / partly / unsupported | 24 / 2 / 2 | 6 / 0 / 0 | 30 / 2 / 2 |
| Open background must needs met (article alone met none) | 5 of 21 | 1 of 9 | 6 of 30 (20%), 12 partial |
| … where a pool fact states the main point | 5 of 13 | 1 of 7 | 6 of 20 met, 9 partial |
| … where no pool fact states it (correctly unanswered) | 5 | 1 | 6, and 4 where the pool holds part |
| `term` needs met | 6 of 26 | 0 of 8 | 6 of 34, 18 partial (the glossary measurement: 0 met, 4 partial) |
| Items the judge said repeat a glossary entry | 6 | 2 | 8; by hand 2 to 4, all `term` items |
| Cost a story (writing + checks) | | | $0.0128 |

- **Unsupported kept sentences** both add general knowledge the small-tier fact check let through ("a platform for open-source AI"; "an unusually weak magnetic field"). The build measures the medium tier on the cached drafts first.
- **Misses with the answer in the pool** are mostly figures and scopes the writer did not pick (a loan's repayment condition, a Centre/state split, a consumer-savings estimate, a child fatality share); it favored precedents (14 of 30 items).
- The judge's glossary field sometimes answers the text "null"; the script counts that as none.

### The build's two checks, 2026-12-03

On the cached drafts and verdicts above (the 24 researched stories; `DOCS/2026-12-03_background-build`), `explainer.ts` now writing with production's prompt (`prompts/background.ts`). Spend under the cap `background-build` ($2): $1.52 counted, of which $1.32 is one strong-judge call that timed out after 5 minutes with no answer and that the cap counts at its worst case (its real cost is unknown and likely far lower); the rest is writing $0.17 and checks $0.02.

- **The medium tier on the fact check** (`--check-tier medium`, $0.012 for 33 sentences): **not taken.** It let both sentences the strong judge found unsupported through, as the small tier did (the general-knowledge additions "a platform for open-source AI" and "an unusually weak magnetic field"), dropped 6 sentences the judge found supported, each as a close rendering of its source sentence, and kept 3 the small tier had dropped (not judged). Kept: 25 of 33 against the small tier's 28. The plan's bar was both unsupported dropped with at most 2 supported lost. The step's check stays on the small tier.
- **One prompt round, the central figure first** (`--variant central`, the `<CENTRAL_FIGURE_FIRST>` block and the wider `baseline` kind; written again on the 12 stories with a `compared` or `key_term` must need whose answer the pool holds): **taken.** The re-judge was cut off by the timed-out call above and the cap's remainder could not reserve another strong-judge call ($1.32 each), so the needs were read by hand against the judge's main points of the first run, not by the strong judge. By that reading, of the 16 open must needs whose answer the pool holds at least in part, 7 are met (5 before): the loan's repayment condition, the Centre/state split, the domestic share of palm-oil exposure and the share of USAID staff and programs cut are newly met, alongside the radiation belt, the coast-guard trend and the licensing baseline kept from before; 8 partial (7 before). Two needs went from met to less: the Starfish Prime benchmark (the variant kept the radiation-belt sentence and lost the yield and altitude) and what antimicrobial resistance means (the term's sentence was dropped by the copying check this time). The first item is now a baseline in 9 of the 12 stories (3 before), one of them weak ("independent reviewers had not yet checked the study's results" as a nuclear model's baseline). The variant's kept sentences passed research's checks; none of the new ones was strong-judged. Cost a story about $0.015 (writing $0.0145).
- **Not measured:** the strong judge's support verdicts on the variant's sentences; the 12 other stories, whose drafts are the first run's.

## Glossary, fully automatic, 2026-12-02

A one-off measurement, not a gate (`server/src/scripts/eval/glossary.ts` on the local branch `glossary-test`, at 3238e8c5; `DOCS/2026-12-02_glossary`). The eval copy's 2,731 published stories (January to November 2026), their reader-visible text only (title, label, summary, relevance line); the 30 gap keys' 34 `term` needs (27 of the stories). No person reviewed anything. Spend: $1.16 settled of the cap `glossary-test` ($3), plus $0.51 still reserved by a run cut off at its time limit (counted in full, mostly unspent).

- **Finding terms:** one small call (low effort) per 12 stories naming the terms a reader would need explained: $0.13 for all 2,731 ($0.00005 a story), 0 to 4 a story (mean 1.6). One medium call merges synonyms. Recurring capitalized phrases alone (free) gave a top 50 that met none of the 34 needs (names such as "Iran", "Trump"), so it is not a usable source on its own.
- **Top 50 by story count:** reach 798 stories (29%) by naming; meets 7 of the 34 needs (AI agent, Bundibugyo virus, peatland, COP31, antimicrobial resistance twice, NATO). Of the 18 needs sorted as reusable by hand, about 13 are named somewhere in the archive, mostly in 1 to 4 stories.
- **Headwords by threshold** (named in at least N stories, before synonym merging, household names left out): N=2: 583 headwords, 1,704 stories named; N=3: 278, 1,369; N=5: 108, 989.
- **Entries:** 25 drafted (large tier, medium effort), one advanced search each (50 credits): **$0.026 an entry**, search included. Each sentence judged against its cited sources (medium tier) plus the code number check: of 97 sentences, **0 unsupported**, 17 "partly" (on reading, all wording strictness, no wrong facts), 0 number flags. 11 of 25 definitions pass every sentence; 24 of 25 keep at least two fully supported sentences. One duplicate entry from an incomplete merge ("autonomous weapon" twice).
- **"Where it stands" from a search is not usable:** of 8 dated lines, 4 were stale or beside the point (El Niño as of April 2025, Hormuz as of August, Ebola's line about risk in Europe, COP31 "the sources do not report its outcomes").
- **Matching:** alias lookup with plurals over the text, plus the story's own named terms through the merge: 1,044 stories, 1,270 pairs (1,199 by text, 71 more by naming). A strict small call (medium effort) per matched story: 671 helps, 598 passing, 1 wrong sense; **580 stories (21%) get at least one entry that helps**, $0.17 ($0.00016 a matched story). Against 40 pairs labeled by hand: precision 14 of 16 (88%), recall 14 of 17 (82%). The first, lenient prompt said "helps" to 1,146 of 1,157 (precision 17 of 38 by hand) and is not usable. "Artificial intelligence" was helps 0 times of its matches, the WHO 2: household headwords are filtered out at matching, though drafting them is wasted.
- **The 34 needs re-judged with the attached entries** (large tier): 0 met, 4 partly (AI agent; Paris Agreement for the COP31 need; antimicrobial resistance twice, which miss only a named source and would be met with the entry's sources shown), 30 not met, 24 of them with no entry attached.

## Search misses, 2026-12-02

The coverage steps measured alone (`eval:research --coverage`, `model-eval.md`) on the 60 stories of `DOCS/2026-11-30_large-research`, at 397ebe98: the second search when the first leaves no usable report, and social and profile sites dropped (`.context/story-research.md`, "The searches"). Every story whose coverage the change left as it was answered from that folder's caches; 7 needed live calls (the 5 misses, 2 whose freed or lost slots changed). Two draws of the second query's prompt: the first draft (in English unless the event's local outlets write otherwise), then the shipped rule (the event country's main language when it is not English). Spend: $0.18 of the cap `search-misses-2026-12-02` for both, 10 searches (20 credits).

**The step's rate** (stories that reach the write with at least one usable report besides the article): **55 of 60 (91.7%) before, 58 of 60 (96.7%; Wilson 95% 88.6–99.1%) after** (57 of 60 on the first draft).

| Story | Before | After (shipped prompt) | What the second search found |
|---|---|---|---|
| Vance shifted from Iran diplomacy | no usable source (`not_confirmed`; 4 of 7 results LinkedIn profiles) | reached, 5 reports of the same event | LA Times, CNBC, Chicago Tribune, Ynetnews, Al Jazeera (first draft: Politico, Washington Post and others) |
| Oxford data show climate rules spreading | `no_other_coverage` (2 results: the article and an unrelated page) | reached | Oxford University's own release of the study (official body). The first draft reached on two background analyses only (edie, Al Jazeera), not the study |
| Nvidia reaffirms Korea's 260,000-GPU plan | `not_confirmed` (Yonhap dropped as the article's wire copy, Korea Herald's other page as the same domain) | reached, on background | a Korean query found Yahoo Finance of 9 November, the ministry saying supplies were unaffected: an earlier statement, not the reaffirmation. The first draft's English query found nothing |
| Pakistan's amendments weaken courts | `not_confirmed` | still `not_confirmed` | English and Urdu queries both drifted to other countries' courts and other Pakistan news. In the first search the reports were there as Google News redirect links with no text, an app shell with no article (ap7am), a Dawn column (opinion) and the ICJ's release (press release beside the news report) |
| Zimbabwe court delays challenge | `not_confirmed` | still `not_confirmed` | queries now name the court's postponement, and found other countries' courts. The first search's one report of the court ("Will Court Kill 2030", 9 November) was a Google News redirect with no text; the article is an IPS opinion column read as background |

**No regression:** every story that reached the write before reaches it now. Kept sources changed in two stories only: "US-China talks leave sea crisis channels incomplete" lost a foundation's Facebook post (5 to 4 sources), and "Nonprofits ask court to halt advanced AI development" lost a LinkedIn post and gained CBS News and Yahoo in its freed slots. Drops by reason, after: `social` 4.

**Same event, spot-checked:** the Vance reports (5 of 5), Oxford's release and the Nonprofits story's CBS and Yahoo reports report the story's own event; Nvidia's Yahoo report and the first draft's Oxford analyses are background, which the extraction's rule keeps (`relation: background`), so such a story reaches the write without a second report of its event.

**What is left:** Tavily's news index holds few local reports of the Pakistan and Zimbabwe events in the window; the Google News redirect links it returns carry a title and no text (about 150 characters), so nothing can be extracted from them, and one of them per search survives the one-per-domain rule (`google.com`).

```bash
npm run eval:research --prefix server -- --out ../DOCS/2026-12-02_search/coverage --coverage ../DOCS/2026-11-30_large-research --size 60 --budget 1.5 --cap <cap>
```

Reports: `DOCS/2026-12-02_search/coverage/coverage-report.md` (shipped prompt) and `coverage-report-v1.md` (first draft), each with its `.json`.

## Update bars, 2026-12-01

The two `update` bars the larger measurement of 2026-11-30 missed (below), on the same 69 stories, 178 cases and 3 runs, at 1783b19d. **Only the later pass and the note judge were paid**: the first passes are the 2026-11-30 measurement's own, saved after the fact by its code (004db37a, cache-only, the save cherry-picked onto it), which reproduced its numbers exactly (flagged 319 / 378, notes 199 / 231), and replayed with `--first-passes` (`model-eval.md`, "Replaying saved first passes"). Production changed after d2f9a572 (research's prompts and checks), so the first passes could no longer be replayed from the cache; the later pass is unchanged by those changes.

**What changed** (`.context/research-passes.md`, "The later pass", steps 1, 3 and 6):
- The judge names each new fact reporting a turning point (`turningPoints`), and code sends one no rewrite rests on to the opening paragraph (`routeTurningPoints`). Causes read in the 2026-11-30 report: of the 56 turning-point misses, about a third were decisions or escalations with every section judged unchanged (WHO's risk raised, yuan payments, the escort plan, drones on Bahrain's radar, Peru's anchovy ban, the US–Iran pause); about 15–18 warnings and forecasts in the Pacific-warming development, which the rule then counted as detail; the rest rewrites resting on other facts.
- The eval leaves out a turning point on a figure the first pass's draft does not state (`lacking`; the owner's step principle, `model-eval.md`). It left out 7 turning points (21 case runs): eastern Congo's toll milestones (4), "Death toll tops 1,300" in two stories, "Congo death toll tops 4,000", and Lebanon's "uprooting 800,000".
- Note lines: a correction read "Newer reporting from Bayline Press says UNICEF put … at 1.7 billion, correcting this story's earlier figure of 1.1 billion." in this run; **after it, at a later commit, "Newer" was dropped** ("Reporting from Bayline Press says …"), since the fact check refused the claim in 8 lines (below), unmeasured since (before: "The UN put … at 75 million; it had reported 50 million.", read as the body revising itself); a figure line needs every digit of its statement to be the record's value, and a correction whose record does not hold what changed is written from its statement (before: "Bayline Press put confirmed Ebola cases … at 1; Outbreak News Today had reported 1." where the age changed); a forecast keeps its name; the fixed line never calls a sources-only change rewritten.

| Bar | Target | 2026-11-30 | Now (pooled) | 95% interval (stories) | Runs | Verdict |
|---|---|---|---|---|---|---|
| Expected changes flagged | ≥ 90% | 84.4% (319/378; 77.6–90.5%) | 95.8% (342/357) | 92.5–98.7% | 95.0–97.5% | met |
| … counting the 21 left-out turning-point runs as misses | | | 90.5% (342/378) | not computed | | the exclusion is not what meets the bar, but without it the bar is barely met |
| False rewrites | ≤ 10% | 4.2% | 4.8% (180/3750) | 3.1–6.7% | 4.5–5.1% | met |
| Unchanged sections identical | 100% | 100% | 100% | | | met |
| Planted contradictions demoted | ≥ 90% | 96.5% | 96.5% (194/201) | 92.2–100% | 95.5–97.0% | met |
| False demotions | ≤ 5% | 0.6% | 0.6% (3/534) | 0.0–1.8% | 0.6% | met |
| Notes accurate and complete (a fixed line: accurate) | ≥ 90% | 86.1% (199/231; 79.7–91.8%) | 94.8% (272/287) | 91.3–97.6% | 91.7–96.8% | met |
| Served notes with an unsupported line | none | 0 | 0 / 287 | | | met |
| Notes' copying share less sections' | ≤ 0 | −21.3 points | −2.6 points | | −5.5 to −1.0 | met |

- **Turning points:** met 38–41 of 43 a run (on their own fact 31–34). Still missed (15 over the runs): the Pacific-warming warnings "could drive storms and wildfires", "UN warns fossil fuels intensify global heat crisis" and "Record Pacific heat threatens southern African maize" with no section rewritten, NOAA's record forecast and "Iran attacks tankers as oil tops $100" with rewrites resting on other facts, the two-shots trial once, and the 1981 → 1980 plant (a period claim) in every run.
- **Notes:** more served (287 against 231: more updates), fixed lines 53.0% (43.8–62.7%) against 60.6%. Short (15): fixed lines crediting the wrong outlet (6, not addressed), a correction line where the earlier text gave no percentage (3, Hormuz's share), "more than 5,000" where the source says 5,000 (2), and four left a change out. 51 of 226 chosen lines were dropped, 12 as unsupported: **the fact check refuses the correction line's framing in 8 lines of 5 stories** (NOAA, the Congo ministry, UNICEF, vessels stranded, Australia's funding): the evidence does not show the report is newer (in some the outlet's day is before the corrected report's) or that it corrects the story, so those notes fall back to the fixed line. Most of the other 39 are turning points' headlines dropped for copying, as before.
- **Tuned:** no paid first pass on the tune half (the cost rule); the tune half's saved first passes (8 stories, 16 cases) were replayed once as a regression check, every bar met ($0.07). The judge change rests on the causes read in the 2026-11-30 judged-half report, so it was not tuned apart from the half it is measured on.

**Cost** (cap `update-bars-2026-12-01`, $5): $3.16 in all. Tune replay $0.07; judged half's later pass, 3 runs, $1.62 (about $0.54 a run, the judge paid again since its prompt changed); the note judge (gpt-6.1-sol, high) $1.47 for 284 notes, run again from the folder's cache after the first command's budget stopped it.

**Commands** (in `server/`, `OPENAI_API_KEY`, `TAVILY_API_KEY` and `NODE_USE_ENV_PROXY=1` set):
```
npm run eval:overviews -- --steps update --half tune --first-passes ../DOCS/2026-11-30_lines-tune --out ../DOCS/2026-12-01_update-bars/tune --cap update-bars-2026-12-01 --budget 1
npm run eval:overviews -- --steps update --half judge --repeat 3 --first-passes ../DOCS/2026-11-30_large-gate --out ../DOCS/2026-12-01_update-bars/judge --cap update-bars-2026-12-01 --budget 3.9
```
Reports: `DOCS/2026-12-01_update-bars/judge/overview-eval-steps-update-half-judge-repeat-3.md`, `…/tune/overview-eval-steps-update-half-tune.md`, and the summary `DOCS/2026-12-01_update-bars/2026-12-01_update-bars-summary.md`.

## A summary or blurb written again on a fact, 2026-12-01

The owner's decision of the day (ADR-0058, second amendment): a summary or blurb still failing after the repair rounds is written again from the kept story whatever it failed on, not only for copying. The same 60 stories, halves and 3 draws as below, measured as the writing step's fallbacks.

**The writing step's rate** (the owner's principle of 2026-12-01, `model-eval.md`, "Research measurement"): each eval step assumes the step before it worked. A run that ends with no usable source never reaches the write, so it is left out of both counts and reported apart. That is 5 stories in every draw of every arm, all upstream and answered from the replay's caches: on the tune half 2 (`not_confirmed`, other reports found and none kept by the extraction), on the held-out half 3 (one `no_other_coverage`, two `not_confirmed`). Each arm's denominator is then 84 tune, 81 held-out, 165 in all.

**Restated, every arm of 2026-12-01** (the counts below and in "The article's judge…" and "Opening paragraphs" less the no-source runs; Wilson 95%):

| Arm | Tune of 84 | Held-out of 81 | All of 165 |
|---|---|---|---|
| Baseline (e2bc5030) | 18: 21.4% (14.0–31.3%) | 21: 25.9% (17.6–36.4%) | 39: 23.6% (17.8–30.7%) |
| Names free (ffdfba3d) | 14: 16.7% (10.2–26.1%) | 14: 17.3% (10.6–26.9%) | 28: 17.0% (12.0–23.4%) |
| Judge rule + repair rule (`jr-`) | 20: 23.8% | 20: 24.7% | 40: 24.2% (18.3–31.3%) |
| … + lead, first prompt (`cand-`) | 15: 17.9% | 17: 21.0% | 32: 19.4% (14.1–26.1%) |
| Judge rule, repair rule, lead, sharper prompt (`lead2-`) | 17: 20.2% | 17: 21.0% | 34: 20.6% (15.1–27.4%) |
| Judge rule only (`j0-`) | 15: 17.9% | 17: 21.0% | 32: 19.4% (14.1–26.1%) |
| Judge rule + lead (`jl-`, 8116b944) | 8: 9.5% (4.9–17.7%) | 13: 16.0% (9.6–25.5%) | 21: 12.7% (8.5–18.7%) |
| Control: as `jl-`, repair prompt's newline fixed (`sc-`) | 7: 8.3% (4.1–16.2%) | 17: 21.0% (13.5–31.1%) | 24: 14.5% (10.0–20.7%) |
| **Summary or blurb derived on a fact (`sd-`, kept)** | **6: 7.1% (3.3–14.7%)** | **16: 19.8% (12.5–29.7%)** | **22: 13.3% (9.0–19.4%)** |

- **Held-out on the writing step:** names free 14, the kept arm 16 against its control's 17. On the held-out half the gain since names free is within the noise; the tune half's 14 → 6 is mostly the half the lead prompt was tuned on.
- **`jl-` against `sc-`:** the kept code of 8116b944 fixed a missing newline between two of the repair prompt's rules that `jl-` was measured with, so every repair call missed `jl-`'s cache and was drawn again. `sc-` is that redraw with the derive rule as before. The held-out half moved 13 → 17 on it, which is the repair draws' noise or a small cost of the joined line; one draw each cannot tell.
- **The pair `sc-`/`sd-`** shares every call up to the derive (`sc-` seeded from `sd-`'s ledgers, $0): the derive on a fact kept 2 runs (both a blurb: one failing the check, one a key claim) and lost none. 15 runs fell back on a summary or blurb in `sc-`; in `sd-` 13 of them were written again and failed the recheck, about half on a claim beyond the facts (the field is judged against every fact, and joined claims can say more than the paragraphs: "may seek a Constitutional Court review" where the minister "may appeal"; a date taken from the WHO's publication day) and half on copying (the judge's "follows S1's order and wording" or "renders S0F2 closely" on a summary written from our own paragraphs, whose order follows the source's).
- **Cost:** $0.47 of the cap for the 6 `sd-` draws ($0.06–0.09 each, almost all of it the repairs drawn again after the newline fix; the derive calls themselves under $0.01 a draw), the `sc-` control $0. Cap `judge-split-2026-12-01`: $1.76 of $2 spent, $0.24 left.
- Commands (from `server/`, `OPENAI_API_KEY=proxy NODE_USE_ENV_PROXY=1`): as below, into `../DOCS/2026-12-01_judge/sd-<tune|ho><k>` seeded from `jl-`'s ledger, and `sc-<…>` (with `DERIVED_ON_ANY_FAILURE` empty, not committed) seeded from `sd-`'s.

## The article's judge and the opening paragraph, 2026-12-01

The owner's second brief of the day. Three changes:
- the article's fact check gets copying rules of its own (`ARTICLE_COPYING_RULES`; the shared prompt fenced byte for byte, its cached answers valid);
- a rule there that a plain list of figures, and what a figure counts, are facts;
- a first paragraph still failing after repair is written once more from its facts' statements (`rewriteLead`).

A repair rule against synonym swaps was tried too. Same 60 stories, the same tune and held-out halves and 3 draws each as "Opening paragraphs" below. Each arm is seeded from the ledger of the arm it is compared with, so a pair shares the first draft. Cap `judge-split-2026-12-01` ($2; $1.28 spent). Reports: `DOCS/2026-12-01_judge/`.

| Arm (code) | Tune 30 × 3 | Held-out 30 × 3 | All 180 | Wilson 95%, all |
|---|---|---|---|---|
| Names free, before this round (ffdfba3d) | 20 (7, 5, 8) | 23 (7, 7, 9) | 43 = 23.9% | 18.2–30.6% |
| Judge rule + repair rule (`jr-`) | 26 (10, 8, 8) | 29 (11, 9, 9) | 55 = 30.6% | 24.3–37.6% |
| … + the lead rewrite, first prompt (`cand-`, 0df9981c) | 21 (9, 5, 7) | 26 (10, 9, 7) | 47 = 26.1% | 20.2–33.0% |
| Judge rule, no repair rule, no lead (`j0-`) | 21 (11, 7, 3) | 26 (9, 11, 6) | 47 = 26.1% | 20.2–33.0% |
| **Judge rule + lead rewrite, sharper prompt (`jl-`, 8116b944, kept)** | **14 (7, 4, 3)**: 15.6% (9.5–24.4%) | **22 (9, 8, 5)**: 24.4% (16.7–34.3%) | **36 = 20.0%** | **14.8–26.4%** |

**What the pairs show:**
- **The lead rewrite pays.** `j0-` and `jl-` are the same draws, with only the lead call and its recheck added, and it keeps 11 runs (7 tune, 4 held-out). Most of them were:
  - a date taken from a source's publication day ("the evidence does not establish that COP31 took place on November 12");
  - a lead stating more than its facts ("can reverse" written as "reversed").

  The kept leads often leave out the date.
- **The lead's first prompt reused our statements.** Code statement-run fallbacks rose from 0 to 9 ("the Trump administration formally shuttered USAID on July 1, 2025, ending most of its programs and transferring its remaining functions to the State Department", 17 words). The sharper prompt names the 12-word run and asks for each sentence built anew.
- **The repair rule hurts.** It keeps a fact's own words for its group, place or scope, its qualifiers and dates. With it, repairs repeat our statements: code statement-run fallbacks went from 0 to 7, and opening-paragraph fallbacks from 12 to 19. Dropped.
- **The judge rule lowers flags, not fallbacks.** On the same first drafts, close-rendering flags fall 214 → 182 and follows-a-source flags 68 → 43. With it alone, fallbacks are 47 against 43. Those are different judge draws, so this is noise or a small cost: the judge's fact flags were 431 against 411. Kept for the false flags the owner asked to remove. Reverting it would be one line (`ARTICLE_COPYING_RULES = COPYING_RULES`).
- **Held-out is the honest read.** Held-out moves 23 → 22, tune 20 → 14. The kept arm's gain over names free is mostly on the half its prompt was tuned on.
- **Causes left in the kept arm** (36):
  - no usable source: 15
  - first paragraph: 12, of which 11 failed the check after repair and 1 failed on a key claim
  - Summary: 8
  - Blurb: 1

  By cause, a fallback counted under each cause it names: the judge's fact verdicts 11, close rendering 10, code statement runs 4, follows a source 2. The summaries and blurbs that end runs mostly state more than their facts ("monitoring has widened", "rising regional tensions"). These are the writer's errors, and the fact verdicts are right.

**Cost:**
- A fresh article check and repairs from a names-free ledger: $0.10–0.17 a draw of 30.
- A lead-prompt change alone: under $0.01 a draw.
- Replaying an arm with a step switched off: $0.
- Measured: the split replays tune run 1 from the earlier ledger at $0.00 with no model call.

**Commands** (from `server/`, `OPENAI_API_KEY=proxy NODE_USE_ENV_PROXY=1`). First copy the paired arm's `.cache/calls.jsonl` into the new folder, then run:

```
npm run eval:research -- --out ../DOCS/2026-12-01_judge/<arm>-<tune|ho><k> --replay ../DOCS/2026-11-30_large-research --size 60 [--skip 30] --limit 30 [--run 2|3] --budget 2 --cap judge-split-2026-12-01
```

## Opening paragraphs, 2026-12-01

The owner's brief: lower the first pass's fallbacks (22 of 60 at d2f9a572) without weakening copy protection. The same 60 stories as `DOCS/2026-11-30_large-research`, the older 30 to tune (`--limit 30`) and the newer 30 held out (`--skip 30 --limit 30`), each replayed with `--replay` (`model-eval.md`), which pays only the article's write, checks and repair. Each arm had 3 draws: run 1 is the original article (cached), and runs 2 and 3 are fresh writes (`--run 2`, `--run 3`). A names-free run 2 or 3 starts from a copy of the baseline run's ledger, so it shares the baseline's first draft and first verdicts, and only what follows a changed code flag is paid. Baseline at e2bc5030 (production at d2f9a572); names-free at ffdfba3d. Cap `opening-2026-12-01` ($3; $2.25 spent). Reports: `DOCS/2026-12-01_opening/`.

| Sample | Baseline fallbacks (runs 1, 2, 3) | Names free | Baseline, Wilson 95% | Names free, Wilson 95% |
|---|---|---|---|---|
| Tune 30 × 3 | 24/90 (12, 6, 6) | 20/90 (7, 5, 8) | 26.7% (18.6–36.6) | 22.2% (14.9–31.8) |
| Held-out 30 × 3 | 30/90 (10, 11, 9) | 23/90 (7, 7, 9) | 33.3% (24.5–43.6) | 25.6% (17.7–35.4) |
| All 60 × 3 | 54/180 | 43/180 | 30.0% (23.8–37.1) | 23.9% (18.2–30.6) |

- **Reading it:** 5 of the 6 paired draws are lower, and the held-out half falls more than the tune half. The intervals overlap, so the change is likely smaller than run-to-run noise (about ±3 a run of 30) can show with 3 draws. Fallbacks with no usable source (2 tune, 3 held-out, every run) cannot move; without them, the draft fallbacks fall from 39 to 28.
- **Code flags on first drafts** (wording plus statement) fall by about 55–65% per pair: tune 22 → 10 and 25 → 11; held-out 39 → 18 and 38 → 13. The fallbacks the code check causes fall from 5 to 1 across the held-out pairs. The judge's flags are untouched: close rendering 29–42 a run, and its fact verdicts 60–77. They now cause most fallbacks, along with repairs whose synonym swaps fail the fact check ("developed" for "wealthy", "poorer" for "the poorest").
- **Tried and not kept:** on top of names free, a reworded paragraph-1 rule in the write prompt and a reworded copying rule in the repair prompt (`prompts/research.ts`). Three fresh draws on tune gave 22/90 (5, 9, 8), against 20/90 for names free alone and 24/90 for the baseline, at $0.27–0.37 a draw, so both prompts were restored.
- **Not measurable by replay:** the judge's copying rules sit in `FACT_CHECK_RULES`, which the pool's fact check upstream shares. A change there misses every upstream cache entry, so it needs a full paid run.
- **Cost a replay:** $0.13–0.19 for a fresh draw of 30 (write, checks, repair); $0.04–0.06 for a names-free run on a seeded ledger (only the changed repairs). Proxy resets settle at about $0.07 each against the cap, and a container restart lost about $0.32 of finished calls.
- Commands (from `server/`, with `OPENAI_API_KEY=proxy NODE_USE_ENV_PROXY=1`): `npm run eval:research -- --out ../DOCS/2026-12-01_opening/<folder> --replay ../DOCS/2026-11-30_large-research --size 60 [--skip 30] --limit 30 [--run 2|3] --budget 1 --cap opening-2026-12-01`. Baselines ran with the production change stashed. For a names-free run 2 or 3, first copy the baseline folder's `.cache/calls.jsonl` into the new folder.

## Research passes' gate on a larger sample, with story-level intervals, 2026-11-30

The owner's larger measurement, since run-to-run noise exceeded the changes' effects. Production code and prompts at d2f9a572 (as 8dc54306 below); the harness at 004db37a, which lets `pass-pool` research a spread sample of the must entries `update` reads (`--pool-stories update`, `model-eval.md`) and reports each measure pooled with a 95% interval from resampling whole stories. Against the 11-month stories-only eval copy exported 2026-11-27, under the task cap `pass-large-2026-11-30` ($12; $9.90 spent). Summary: `DOCS/2026-11-30_large-gate/2026-11-30_large-measurement-summary.md`.

- Update gate: `eval:overviews -- --out ../DOCS/2026-11-30_large-gate --steps pass-pool,update --pool-stories update --half judge --repeat 3 --limit 100 --budget 19.9 --cap pass-large-2026-11-30`, in a copy of `DOCS/2026-11-30_lines-gate`'s caches. 100 of the judged half's 178 must entries researched, 69 with a kept first draft: 178 cases (42 key, 58 wrong-number, 9 wrong-year, 69 benign), against 14 stories and 36 cases before.
- Research: `eval:research -- --out ../DOCS/2026-11-30_large-research --size 60 --budget 6.1 --cap pass-large-2026-11-30`, in a copy of `DOCS/2026-11-30_research-eval-3`'s caches (its 30 stories answered from the cache, the next 30 newest paid).

| Measure | Bar | Pooled | 95% interval (stories resampled) | Runs | Verdict |
|---|---|---|---|---|---|
| Expected changes flagged | ≥ 90% | 84.4% (319/378) | 77.6–90.5% | 84.1–84.9% | probably missed |
| … turning points alone | | about 63% (31–32 of 50 a run) | | | the whole shortfall; section changes about 99% |
| False rewrites | ≤ 10% | 4.2% | 2.5–6.1% | 4.1–4.4% | clearly met |
| Unchanged sections identical | 100% | 100% | | | met |
| Planted contradictions demoted | ≥ 90% | 96.5% (194/201) | 92.2–100% | 95.5–97.0% | clearly met |
| False demotions | ≤ 5% | 0.6% | 0.0–1.8% | 0.6% | clearly met |
| Notes accurate and complete | ≥ 90% | 86.1% (199/231) | 79.7–91.8% | 82.7–90.7% | can't tell, more likely below |
| Served notes with an unsupported line | none | 0 of 231 | | 0 | met |
| Notes' copying share less the sections' | ≤ 0 | −21.3 points | | −31.5 to −10.5 | clearly met |
| Served notes that are the fixed line only | report only | 60.6% (140/231) | 51.9–69.9% | 57.3–64.0% | |
| `eval:research` fallbacks | owner's read | 22 of 60 (36.7%) | Wilson 25.6–49.3% | old 30: 12, new 30: 10 | |

- **Notes judged short (32):** a correction written as the body revising itself ("Israel Katz put … at about 8 to 23%; Katz had reported about 8 to 15%"), 10; a line about another fact than the main change (Bulu's "1; had reported 1" where an age changed), 10; the counted phrase dropping "forecast" (Lake Powell), 3; fixed lines crediting the wrong outlet or naming an unchanged section, 5; other, 4. Code-line notes alone: 64 of 91 good (70%); fixed lines are judged on accuracy alone.
- **Flagged:** 56 of the 59 misses are turning points no section takes up (eastern Congo's three every run, the Pacific-warming stories, Iran's yuan payments); the other 3 the 1981 → 1980 wrong-year plant.
- **Research fallbacks by cause:** a non-droppable item failed after repair 11 (Story paragraph 1: 8), a key claim failed 5, no usable source 5, no caveat 1; the failing items' causes name copying 12 times (judge close rendering 6, code statement run 4, code wording run 2) and the judge's fact verdict 9.
- **What the data says about the day's changes:** the code-composed note lines are what took unsupported served notes to 0 and show no regression on the notes bar against the model-written notes' 90.6% (14 stories, inside this interval); the one-clause copying line cannot be told from the plain-clause line (its 5 of 30 sits at the bottom of this interval) without a paired run; the turning-point rule shows no false-rewrite cost.
- **Cost:** $8.02 the gate (first passes $4.26 in the ledger; failed connections settled $1.64, one strong-judge reset $1.30 of it), $0.39 its 8-story pilot, $1.49 the research run.

## Research passes' `update` gate: notes made of code's lines, and the one-clause copying line, 2026-11-30

Run in a cloud session on branch `claude/project-thread-egeer5` at 8dc54306, after three changes the owner approved that day:
- The fact check's plain-clause allowance covers one clause only (82a640e0).
- The Update note is made of lines code writes from each fact's record, of which the model only chooses (10d476e6).
- A flagged line is dropped rather than failing the note, and a line code's own copying check refuses is not offered (8dc54306).

Against the 11-month stories-only eval copy exported 2026-11-27, under the task cap `pass-final-2026-11-30`, in a copy of `DOCS/2026-11-30_misses-gate-3`. Its first passes were paid again, since the fact check's prompt changed. Command: `eval:overviews -- --out ../DOCS/2026-11-30_lines-gate --steps pass-pool,update --half judge --repeat 3 --budget 12.2 --cap pass-final-2026-11-30`. Cases: 6 key, 13 wrong-number, 3 wrong-year, 14 benign from 14 stories (60 plants refused). **The unsupported bar's definition changed with the owner's approval of dropping a flagged line**: it counts served notes with a line the fact check found unsupported (what readers get). The measure before it, notes written with such a line, is reported beside it.

| Measure | Bar | Before (c30a47bf) | Now (8dc54306) | Verdict |
|---|---|---|---|---|
| Expected changes flagged on the right section | ≥ 90% | 93.3% | 85.7% (85.7–85.7%) | missed |
| … without turning points met on their own report's figures | report only | 83.3% | 78.6% | |
| False rewrites | ≤ 10% | 3.1% | 4.4% (4.3–4.7%) | met |
| Unchanged sections byte-identical | 100% | 100% | 100% | met |
| Planted contradictions demoted | ≥ 90% | 93.3% | 100% (16 of 16 each run) | met |
| False demotions | ≤ 5% | 0.0% | 0.9% (0–2.8%) | met |
| Notes accurate and complete | ≥ 90% | 90.6% (88.9–94.1%) | 85.2% (73.3–93.3%) | missed |
| Served notes with an unsupported line (the bar since 2026-11-30) | none | n/a | 0 (0–0) | met |
| … notes written with one before the drop (the measure before) | report only | 3.0 a run | 0.7 a run (0–1) | |
| Notes' copying share less the sections' | ≤ 0 | −18.5 points | −23.0 points (−36.0 to −2.9) | met |

- **Note lines:** 16 were chosen over the runs and 5 were dropped (report only). Of those, 2 were unsupported: a bound read as "a minimum of 1,200,000 displaced" that the evidence did not state. The other 3 were copying: a turning point's headline repeated as its statement ("4,665 cases and 2,184 deaths reported in six provinces", "people uprooted at 800,000" against a headline). Fixed lines were served in 72–80% of notes a run, mostly where a change rests on statement facts. The tune half (`DOCS/2026-11-30_lines-tune`, one run) showed that a statement line of 12 words or more is always flagged by the 12-word statement check: copying share +21.2 points before 8dc54306 stopped offering such lines, +4.5 after, the rest headline turning points.
- **Notes judged short, 7 over the runs:**
  - The structure step's counted phrase drops "forecast": Lake Powell's "spring water flow as a percentage of its normal flow at 20%", 3.
  - An earlier value credited "the agency", which the judge read as the planted outlet's: "U.S. Bureau of Reclamation put duration of the Bureau of Reclamation proposal at 15 years; the agency had reported 10 years.", 2. The line follows the record; the counted phrase reads awkwardly.
  - A correction written as "…at 4,800; the government had reported 3,200." where the judge wanted "corrected" said, 1.
  - A fixed line crediting the wrong outlet, 1.
  - Run 1 (73.3%) holds most of them. Before (c30a47bf) the misses were notes that stated more than their facts.
- **The flagged miss is the first passes, not the notes.** Eastern Congo's key case (3 turning points, every run) is judged with no section rewritten: its new first draft gives no case or death totals for the later reports to outdate, where the earlier one did. The UN fossil-fuel warning is missed as before. Read as a first-pass change, this needs a judged rerun on other first passes, or the owner's call on whether a turning point must outdate a draft that states no figure.
- **Examples, before → now:**
  - "By Aug. 16, Northfield Courier reported 4,665 confirmed Ebola cases…; Africanews had reported 3,802 cases… as of Aug. 4." (a Tuesday dated) → code writes the earlier value with no date its sentence lacks.
  - "Bayline Press said Lebanon's Health Ministry tallied 62 deaths…" (the outlet credited) → the body's credit, in code's form for that case (its unit test; the report lists only notes judged short): "Lebanon's Health Ministry put deaths in Nabi Chit at 62 as of March 8; it had reported 41."
  - Multi-claim Philippine notes → one line a change, the rest "Other details were brought up to date."
- **Cost:** $1.79 against the cap for the gate (1,105 model calls, 57 searches; the first passes about $1, the note judge 48 calls ≈ $0.34). The tune runs cost $1.02, the legacy-path tune $0.04.

## `eval:research`, 2026-11-30, the one-clause copying line

The same 30 stories (a copy of `DOCS/2026-11-30_research-eval-2`, every call paid again since the fact check's prompt changed), one run at 8dc54306. Command: `eval:research -- --out ../DOCS/2026-11-30_research-eval-3 --budget 3.6 --cap pass-final-2026-11-30`.

| Measure | e17789a6 | 0e450313 (plain clause) | Now (one clause only) |
|---|---|---|---|
| Kept | 14 | 17 | 15 |
| research-rating | 5 | 8 | 3 |
| Fallbacks | 11 | 5 | 12 |
| … copying named | 7 | 1 | 7 (code statement 3, close rendering 3, wording 1) |
| … fact check (judge) | | | 5 |
| … other | | | no usable source 2, no caveat 1 |
| First-draft flags: close rendering / follows / statement / wording | 38 / 15 / 19 / 11 | 27 / 8 / 12 / 9 | 33 / 11 / 18 / 12 |

- **The two lead paragraphs:**
  - The electrification draft is flagged again. "The draft endorses electrification across different power sources but also calls for faster growth in clean power" renders S2F3 closely, and its story falls back: the lead also renders a two-clause campaigners' sentence closely.
  - The chemicals story falls back on its lead paragraph, but on the code's 13-word run (a conference's name), not on the coalition sentence. That sentence ("The United States, Argentina, Russia and Saudi Arabia blocked agreement and opposed gender wording; rejecting a formal contact group sent talks into informal, closed-door discussions") is still a two-clause rendering of its source that the judge did not flag.
  - The drafts differ from run to run, and the runs before ranged from 5 to 11 fallbacks, so one run does not separate the line from the drafts' noise.
- **Cost:** $2.22 against the cap (495 model calls, 48 Tavily requests, about $0.023 a story); $3.25 in the folder.

## Research passes' `update` gate: the owner's decisions and the plants, 2026-11-30

Run in a cloud session on branch `claude/project-thread-egeer5` at c30a47bf: the owner's two decisions of that day (a turning point met by a rewrite on its own report's figures counts as flagged; a wrong-year plant states its date), plants whose source words state their moment too, refuse bounds ("more than 2,400") and clock times ("2000 GMT") and name a weekday-dated moment by its date, the added facts from made-up outlets ("Northfield Courier", "Bayline Press") instead of "Actually Relevant" and "Wire report" (`model-eval.md`, "`update`"), the judge's running-total rule (`research-passes.md`, "The later pass", 1), and the note's wording of e17789a6. Against the 11-month stories-only eval copy exported 2026-11-27, under the task cap `pass-misses-2026-11-30`, in a copy of `DOCS/2026-11-30_update-gate` (its first passes answered from the cache; the judge, rewrite and note calls paid). Command: `eval:overviews -- --out ../DOCS/2026-11-30_misses-gate-3 --steps pass-pool,update --half judge --repeat 3 --budget 8.9 --cap pass-misses-2026-11-30` (`--budget` covers the copied ledger). Cases: 6 key, 12 wrong-number, 3 wrong-year, 14 benign from 14 stories (44 plants refused, 5 of them bounds). Replaces the table of the section below.

| Measure | Bar | 2026-11-30 morning (e17789a6) | Now (c30a47bf) | Verdict |
|---|---|---|---|---|
| Expected changes flagged on the right section (turning points on their own report's figures counted, the owner's decision) | ≥ 90% | 93.8% (rescored) | 93.3% (93.3–93.3%) | met |
| … without those (the measure before) | report only | 84.4% | 83.3% | |
| False rewrites | ≤ 10% | 3.1% | 3.1% | met |
| Unchanged sections byte-identical | 100% | 100% | 100% | met |
| Planted contradictions demoted | ≥ 90% | 84.3% | 93.3% (14 of 15 each run) | met |
| False demotions | ≤ 5% | 0.0% | 0.0% | met |
| Notes accurate and complete | ≥ 90% | 93.1% | 90.6% (88.9–94.1%) | met |
| Notes the fact check found unsupported | none | 2.7 a run | 3.0 a run (3–3) | missed |
| Notes' copying share less the sections' | ≤ 0 | −16.1 points | −18.5 points | met |

- **What is missed:** flagged, the UN fossil-fuel warning (a turning point no section takes up) and the Philippines wrong-year plant ("World urea prices nearly doubled from February to April 2025, as of September 9, 2026."), judged unchanged in all 3 runs, which is also the one demotion missed: dated, a moved year in a period claim still reads as another period. The other wrong-year plant (Kuhn's "2025 winter", now dated) is demoted in every run. un-says' cumulative toll is no case any more: its only plantable facts are bounds ("more than 2,400 killed"), and another bound for the same moment does not contradict one, so the judge's `substantially_different` reading of 2,400 → 3,600 was right; the running-total rule it prompted is therefore unmeasured on the judged half (no false demotion anywhere).
- **Unsupported notes, 9 over the runs, by cause** (listed in the report since 2026-11-30): an earlier value dated from its as-of where its sentence says "Tuesday" (eastern Congo, 3); long notes naming every change that state more than their facts (the Philippine rainfall and price effects, "rice is a staple", 3); a claim credited to the outlet where its sentence credits a body (2); a comparison the facts do not make (1). The made-up outlets' credits are gone as a cause (they were an eval artifact: production's fresh facts are never our own stories), and the plants' date mismatches with them.
- **Note wordings tried and not kept** (same cases, judged half, 3 runs each): bfd1a73c (a date only where a cited fact's sentence states it, the earlier value credited as any claim, qualifiers kept), notes 83.3% (66.7–94.4%), unsupported 2.7 (1–4); d254c745 (also the value now reported first, no report said to correct another, a removed claim replaced), 79.3% (61.1–94.4%), 2.7 (0–6). The sentence-date rule cleared the eastern-Congo case but the notes grew into lists of claims the strong judge found short and the fact check unsupported.
- **Cost:** $0.68, $0.40 and $0.33 for the three judged runs, $0.11 for three tune-half runs (`DOCS/2026-11-30_misses-tune`), $0 for the cache-only replay that listed the morning run's unsupported notes and undemoted plants (`DOCS/2026-11-30_misses-diag`).

## Research passes' `update` gate: turning points and the judge's as-of, 2026-11-30

Run in a cloud session on branch `claude/project-thread-egeer5` with the prompts of e17789a6 (the judge sees each fact's as-of, else its statement's or its outlet's day, as its moment; a turning point outdates the section that says where the development stands; the note gives an earlier value no moment; `.context/research-passes.md`, step 1 and 6) and the scorer of f390517d, against the 11-month stories-only eval copy exported 2026-11-27, under the task cap `pass-misses-2026-11-30` ($11). Command: `eval:overviews -- --out ../DOCS/2026-11-30_update-gate --steps pass-pool,update --half judge --repeat 3 --budget 8 --cap pass-misses-2026-11-30`, the folder seeded with the caches of `DOCS/2026-11-29_update-notes`, so `--budget` covers its spend too. The first passes were paid again in a first run (their cached calls missed), so the cases are not those of 2026-11-29: 6 key, 14 wrong-number, 3 wrong-year, 14 benign from 14 stories (3 of 17 had no first-pass version; 39 plants refused). The final run answered the first passes from that cache and paid the judge, rewrite and note calls again. Replaces the `update` table of 2026-11-29 below.

| Measure | Bar | 2026-11-29 | 2026-11-30 | Verdict |
|---|---|---|---|---|
| Expected changes flagged on the right section | ≥ 90% | 79.8% | 84.4% (84.4–84.4%) | missed |
| … counting a turning point met on its own report's figures (report only) | | 89.3% (rescored) | 93.8% | |
| False rewrites | ≤ 10% | 5.1% | 3.1% (2.9–3.6%) | met |
| Unchanged sections byte-identical | 100% | 100% | 100% | met |
| Planted contradictions demoted | ≥ 90% | 90.5% | 84.3% (82.4–88.2%) | missed |
| False demotions | ≤ 5% | 2.1% | 0.0% | met |
| Notes accurate and complete | ≥ 90% | 88.0% | 93.1% (84.2–100%) | met |
| Notes the fact check found unsupported | none | 3.3 a run | 2.7 a run (2–3) | missed |
| Notes' copying share less the sections' | ≤ 0 | −3.1 points | −16.1 points | met |

- **What the 2026-11-29 misses were** (read from that run's cases, replayed at c8a0e325 from its cache): of six turning points missed a run, three were met by a rewrite on the same report's figure values, which the scorer counted only on the title fact or a later entry (DRC cases top 4,000, met by its 4,053; 4,665 cases in six provinces, figures but not provinces; Iran facility struck, the casualty counts alone); one a UN warning a story need not carry; two real misses, Israel's expanded southern operations and its vow to occupy south Lebanon, read as further steps with no section rewritten. The drop from 85.1% on 2026-11-27 was mostly the cases: washington-talks had left, israel-orders came in with two turning points.
- **Flagged now:** the Israel turning points are met in every run; the five misses a run are the three same-report ones, the UN warning and the Philippines wrong-year plant (judged unchanged). The rule was tuned on the tune half (`DOCS/2026-11-30_update-tune`, one run on the same first passes: flagged 69.2% → 92.3%, false rewrites 0%, demoted 4 → 5 of 7) and measured once on the judged half.
- **Demoted:** a first run with the as-of rule as "its as-of, else what its statement and sentence date it to" read 80.4% (76.5–88.2%): an old fact with no as-of had no moment, so a plant "as of July 31" read as a newer value (us-plans, un-says). With the fallback to the outlet's day, us-plans is demoted again. Left: un-says' cumulative toll (2,400 → 3,600 "since the invasion", judged `substantially_different` and not listed, 3 of 3 runs) and both wrong-year plants (urea prices "February to April 2026" → 2025, Kuhn's "2026 winter" → 2025; 5 of 6), which the rule that another year's figure does not revise this one reads as another period. The wrong-year cases rose from 2 to 3 a run, so most of the drop is the cases again; whether a moved year in a statement with no other date is a plant production would meet is open.
- **Unsupported notes:** from several causes now rather than one: an earlier value still given a date, a credit to the "Wire report" or to "Actually Relevant" (the eval's outlets), a dropped qualifier in rounds that end in the fixed line. The note's copying share rose on the tune half (4 of 8 against 18.8% of sections), where a turning point's only source text is its headline; on the judged half it is well below the sections'.
- **Cost:** $0.67 for the final run (551 model calls, no search; the note judge 58 calls ≈ $0.41), $1.91 for the first (1,271 calls, 63 searches, the first passes paid); the tune half $1.69 in all (its first passes and a run stopped at a tool timeout $1.24, the new prompts $0.37, the old prompts on the same passes $0.08), with $0.33 left open in 5 reservations by the stopped run, counted in full.

## `eval:research`, 2026-11-30, the copying rule

The same 30 stories as the run below (its cached sample, searches and calls copied into a new folder), one run, in a cloud session on branch `claude/project-thread-egeer5` at 0e450313, which adds one line to the fact check's copying standard: a single plain clause saying what a body did, decided, said or left out is not copying (`story-research.md`, "Own words"). Command: `eval:research -- --out ../DOCS/2026-11-30_research-eval-2 --budget 3.4 --cap pass-misses-2026-11-30`. The fact check also judges the pass's facts before the write, so its verdicts changed which facts 22 of the 28 first drafts were written from: the drafts are not the same, and the run is not a clean A/B of the check alone.

| Measure | Before (e17789a6) | Now | |
|---|---|---|---|
| Kept | 14 | 17 | |
| research-rating (recorded only) | 5 | 8 | |
| Fallbacks | 11 | 5 | owner's read, no bar |
| … with a copying cause | 7 namings (Story paragraph 1: 3) | 1 (Story paragraph 1, a close rendering) | |
| … other | key claim 2, no caveat 3, no usable source 2, Summary 1 | no usable source 2, Summary 2 (both the fact check) | |
| First-draft flags: close rendering / follows / statement / wording | 38 / 15 / 19 / 11 | 27 / 8 / 12 / 9 | |
| Items dropped for a judge's copying flag | 4 | 9 | |

- **What the Story paragraph 1 fallbacks were** (read from the run below): of three copying ones, one was the judge holding a single plain clause against its source ("It no longer names a shift away from coal, oil or gas" against "had dropped explicit references to moving away from fossil fuels"), and two were the writer rendering a two- or three-clause source sentence clause by clause with synonyms swapped (the draft "recognises that electrification can bring benefits regardless of how electricity is produced, but also calls for a faster shift towards clean power"; the coalition that withheld consensus, rejected a formal contact group and pushed talks behind closed doors). The other two were not copying: a quote id cited as a fact (`S0Q1`), and a figure the evidence did not state.
- **Copy protection after the change:** the code's 12-word checks are unchanged, and the judge still flags close renderings (27 first-draft flags; the one copying fallback left is one, "a chance for governments to turn earlier declarations into practical change" against "an opportunity to move beyond declarations and commitments"). But two of the three stories read beside their sources now keep a lead paragraph the judge had called a close rendering of a two-clause sentence (the chemicals coalition, the electrification draft): the judge reads the new line wider than one clause. Whether that is acceptable, or the line should be narrowed and measured again (about $0.80 a run), is the owner's call.
- **Cost:** $0.82 against the cap (model calls $0.64; 31 searches all answered from the cache), $2.34 in the folder.
- **The `update` gate above was measured before this change**: the later pass's rewrite and note checks use the same fact check, and the first passes' fact checks changed, so its numbers are at c30a47bf; measuring at 0e450313 pays the first passes again (about $2).

## `eval:research`, 2026-11-30

The 30 newest published stories of the 11-month eval copy (exported 2026-11-27, not the 2026-11-19 copy the 2026-11-26 run read, so the stories differ), one run, at e17789a6 in a cloud session on branch `claude/project-thread-egeer5`, under the task cap `pass-misses-2026-11-30`. Command: `eval:research -- --out ../DOCS/2026-11-30_research-eval --budget 4 --cap pass-misses-2026-11-30`. Kept 14 of 30, research-rating 5, **fallbacks 11** (2026-11-26: 10 of 30): an item that cannot be dropped failed the check after repair 4 (Story paragraph 1 three times, the summary once), no caveat passed 3, a key claim failed 2 (both Story paragraph 1), no usable source 2. First-draft copying flags: close rendering 38, statement 19, follows a source 15, wording 11; copying causes are named 7 times in the fallbacks' column (a fallback with several causes counts under each). $1.52 in the folder (model calls $0.66 this run, 107 Tavily credits), about $0.022 a story in model calls, 3.6 credits a story. Verdict: for the owner, as on 2026-11-26 (no bar set; a third of stories falling back is still the number to judge, with the first paragraph's copying flags its largest cause).

## Context cards: the needs bar on background needs, 2026-11-30

The owner's decision of 2026-11-30 (`model-eval.md`, "What the needs bar counts"): the bar counts only the open must needs of the slots a card is for, `compared` and `key_term`; the others are reported apart. The sharper-questions run below scored again at 00d1cd99, the commit that made the change, from its folder's caches with no call (`--cache-only`, $0), in a copy of it, in a cloud session on branch `claude/project-thread-egeer5`. Command, after `npm run eval:overviews --prefix server --`: `--out ../DOCS/2026-11-30_context-background --steps context --half judge --budget 10 --cache-only --concurrency 1` (report `overview-eval-steps-context-half-judge-cache-only.md`).

| Measure | Bar | All 27 open must needs (1551ca7f) | The 14 background needs | Verdict |
|---|---|---|---|---|
| Must needs met by the article and the kept cards together | ≥ 60% | 11.1% (3 of 27) | 7.1% (1 of 14) | missed |
| … partial / unmet | report only | 6 / 18 | 5 / 8 | |
| By the article alone: met / partial | report only | 2 / 4 | 0 / 3 | |
| By the kept cards alone: met / partial | report only | 1 / 2 | 1 / 2 | |

- **Left out: 13 needs**, why now 6, who is affected 5, build-up 1, response 1; together 2 met (both why now, both by the article: the California suit's incident and the chip rule's diversion case), 1 partial. Every other bar is as below.
- **The one background need met** is the drug-resistance explainer, by a card. The five partial: HPV's explainer, NATO's guarantees, and three comparisons whose figure the article gives without the named source or the baseline `accepts` asks for (the land-recognition gap, Indonesia's 2015 fires, funded AMR plans). The other eight have nothing beside the story: four stories kept no card, and the comparisons' searches found no dated baseline (`BACKLOG.md`, the card gate's (1)).
- **Read by slot**, one judged need sits where its wording would not put it: `shutdown-rationale` (`why_now`) asks for the administration's stated reason, a rationale the owner's list counts as background; unmet either way, so it moves no number here.
- **Cards are parked** after this: no further card tuning until research passes are done (`BACKLOG.md`).

## Context cards: the needs bar on main points, and sharper questions, 2026-11-29

Two runs on the 13 judged gap keys, one run each, under the task cap `context-questions-2026-11-29`, against the 11-month stories-only eval copy exported 2026-11-27, in a cloud session on branch `claude/project-thread-egeer5`.

- **Re-judge** at 65a3725a (the owner's decision: a must need is met when the article beside the cards and the kept cards together cover its main point, partial reported apart; `model-eval.md`, "What the needs bar counts"): the run of "Context cards from questions" below judged again in a copy of its folder, every pipeline call and every other judge from the cache, only the 11 needs calls paid. `--out ../DOCS/2026-11-29_context-partial --steps context --half judge --budget 10 --cap context-questions-2026-11-29 --concurrency 1`.
- **Sharper questions** at 1551ca7f (every card's question serves the story's point: the explainer the one thing the point rests on that the story does not explain, the comparison the baseline the key figure most needs; `story-context.md`, "The cards"), scored the same way, in a copy of the re-judge's folder: every call before the cards from the cache, all 26 questions and what follows them paid. `--out ../DOCS/2026-11-29_context-sharper --steps context --half judge --budget 10 --cap context-questions-2026-11-29 --concurrency 1`.

| Measure | Bar | Before (d20270d0, yes/no on all of `accepts`) | Re-judged (65a3725a) | Sharper (1551ca7f) | Verdict |
|---|---|---|---|---|---|
| Must needs not in the story whose main point the article and cards cover together | ≥ 60% | 7.4% (2 of 27) | 7.4% (2 of 27) | 11.1% (3 of 27) | missed |
| … partial / unmet | report only | | 5 / 20 | 6 / 18 | |
| By the article alone: met / partial | report only | 2 | 2 / 3 | 2 / 4 | |
| By the kept cards alone: met / partial | report only | 0 | 0 / 2 | 1 / 2 | |
| Figure facts with every structured field right | ≥ 95% | 67.1% of 149 | 67.1% of 149 | 71.1% of 142 | missed |
| Invented numbers the fact check passed | none | 2 | 2 | 2 | missed |
| Box items found unsupported | none | 1 of 12 | 1 of 12 | 2 of 15 | missed |
| Wasted searches a story | ≤ 1 | 1.15 | 1.15 | 0.69 (9 of 17) | met |
| Notes `model` places that add to the text | ≥ 85% | 100% of 7 | 100% of 7 | 87.5% of 8 | met |
| Cost a story, the whole first pass at flex | ≤ $0.20 | $0.041 | $0.041 | $0.038 | met |

- **The main-point rule moved no need to met.** The judge named a main point for each need and found five partial: the NATO card gives Article 5, while the key's main point is that a guarantee modeled on it is not membership; Bundibugyo's card names the strain but not how it differs from the Zaire virus the vaccines target; the AMR funding figure, the Indonesian 2015 baseline and the land-recognition target are in the article without the named source or the baseline `accepts` asks for. The judge's main point is often the part a narrow card does not answer, so counting the main point alone helps less than expected.
- **Sharper questions:** 17 asked (11 explainer, 6 comparison; 6 stories asked both, one, the chip rule's plan, neither), 16 drafted, 11 answered (10 explainer, 1 comparison), 8 cards kept on 8 stories, all explainers: HPV vaccination, land recognition, California's Unfair Competition Law, Bundibugyo's spread, peat fires, USAID's role, antimicrobial resistance, NATO's Article 5. The checks dropped measles elimination, the chip rule's threshold and the Bundibugyo fatality comparison. Questions moved toward the stories' points (antimicrobial resistance as a term, not its funding; HPV vaccination, not the 90-70-90 targets), and the new met need is the resistance explainer. One run, so 2 → 3 of 27 is not told apart from noise.
- **Why the bar is out of the two types' reach:** of the 27 open must needs, 14 are `compared` (8) or `key_term` (6), the slots the two card types write; 13 are `why_now` (6), `who_affected` (5), `build_up` and `response` (1 each), which no type asks about and which only the article can meet. At most 51.9% from the cards even if each type answered its slot on every story, and a story's must needs often hold two of one slot (Ebola: two comparisons and an explainer), one card each. 60% needs the article to meet the other slots, or a type for them.
- **Comparisons:** 6 asked, 1 answered, none kept; their searches are 6 of the 9 wasted (an earlier year's baseline from undated search pages, `BACKLOG.md`, the card gate's (1)).
- **Cost:** re-judge $0.14, sharper rerun $0.63 (147 model calls, 16 Tavily searches; the strong judge 35 new calls), $2.96 left on the cap of $5.

## Context cards from questions, 2026-11-29

The needs row here is the yes-or-no judge on all of `accepts`; the section above judges this run again on main points. Run in a cloud session on branch `claude/project-thread-egeer5` at commit d20270d0 (question-driven cards: an explainer and a comparison, each one question, one search, the checks and one large-tier draft; ADR-0086, `.context/story-context.md`, "The cards"; the record check reading the statement beside the support since c0c0a936) against the 11-month stories-only eval copy exported 2026-11-27, under the task cap `context-questions-2026-11-29` ($5), in a copy of `DOCS/2026-11-29_context-rescore` (so `--budget` covers its $5.03 too). Every call before the cards answers from that folder's cache; the cards, the record check and the judges are paid. 13 judged gap keys, one run, no story failed, no failed call. Measured on the first 4 keys first (`--limit 4`, $0.42), then all 13. Command, after `npm run eval:overviews --prefix server --`: `--out ../DOCS/2026-11-29_context-questions --steps context --half judge --budget 10 --cap context-questions-2026-11-29 --concurrency 1`. The before column is "Story context's record check, 2026-11-29" below.

| Measure | Bar | Before (d270e020, rescored 830499fd) | Now (d20270d0) | Verdict |
|---|---|---|---|---|
| Must needs not in the story met beside it, by the article or a kept card | ≥ 60% | 7.4% (2 of 27: article 1, cards 1) | 7.4% (2 of 27: article 2, cards 0) | missed |
| Figure facts with every structured field right | ≥ 95% | 59.5% of 158 | 67.1% of 149 | missed |
| Wrong place / credited / counted / as-of / value | report only | 24 / 22 / 11 / 11 / 4 | 17 / 12 / 18 / 12 / 2 | |
| Invented numbers the fact check passed | none | 2 | 2 | missed |
| Box items found unsupported | none | 2 of 33 | 1 of 12 | missed |
| Wasted searches a story | ≤ 1 | 1.31 (25 searches) | 1.15 (21 searches) | missed |
| A response card where findable | ≥ 70% | 0 of 1 | 0 of 1 (no response card since ADR-0086) | missed |
| Notes `model` places that add to the text | ≥ 85% | 94.7% of 19 | 100% of 7 | met |
| Cost a story, the whole first pass at flex | ≤ $0.20 | $0.040 | $0.041 | met |

- **Cards:** 13 stories asked 12 explainer and 9 comparison questions (21 searches; every story asked at least one); 10 drafts answered (8 explainer, 2 comparison), and 8 cards were kept on 7 stories (7 explainers, 1 comparison: Nvidia's after-hours gain against the days after Huang resigned): HPV's 90-70-90 targets, California's public-nuisance law, Bundibugyo and the existing Ebola vaccines, Vera Rubin, measles elimination, the chip rule's computing threshold, NATO's Article 5. The checks dropped two answered drafts (antimicrobial resistance, the Ebola child-fatality comparison). Six stories got no card: on five, every draft found the facts did not answer its question; on the sixth (drug resistance) the checks dropped the one answered draft.
- **Why the needs bar did not move:** the judge saw the cards and found them partial. The key's must needs are compound ("explains Articles 4 and 5 and distinguishes guarantees modeled on them from membership"; "what HPV stands for, how persistent infection causes cancer, that vaccination prevents rather than treats"), while a card answers one narrow question: the Article 5 card "only partly explains Article 5, omitting Article 4 consultations and the distinction". The question also picks a different thing than the key at times (the 90-70-90 targets rather than HPV; the Bundibugyo card on vaccine protection rather than what sets the virus apart). The one need the cards met before (California) is now met by the article as well, so it counts once.
- **Comparisons:** 9 asked, 2 answered, 1 kept (the Nvidia card from facts already held, its own search wasted). Their searches are most of the wasted ones (9 of 15): a baseline from an earlier year or another place rarely comes back from one search with no date (`BACKLOG.md`, research passes' gate, (1)).
- **Fields:** the record check reading the statement (c0c0a936) undid its losses: place 24 → 17 and credited 22 → 12, now above the 65.8% before the check existed. Counted (18) is the largest kind left. The 149 figure facts are not the same 158 as before, since the cards' facts differ.
- **Cost:** $1.26 of the cap ($0.42 for the 4-key run, $0.85 for the rest: 169 model calls, 13 Tavily searches; the strong judge $0.62 for 40 calls), $3.74 left. The cards' own calls at flex keep a story's first pass at $0.041.

## Story context's record check, 2026-11-29

Run in a cloud session on branch `claude/project-thread-egeer5` at commit d270e020 (a record check blanks a credit or a place its source does not state before the fact check, `.context/story-context.md`, step 8) against the 11-month stories-only eval copy exported 2026-11-27, under the task cap `gate-credit-2026-11-29` ($3.50), the folder seeded with the caches of `DOCS/2026-11-28_figures-judge-2` (so `--budget` covers their $4.19 too, as that run's did): every call before the record check answers from the cache, and the before column is that run's. 13 judged gap keys, one run, no story failed. That run lost two strong-judge calls, so the fields judge labeled 28 figure facts only; the same command, rerun into the same folder at 622dfab0 (production code as at d270e020, a failed call's reason now recorded) under the task cap `fields-2026-11-29` ($2.80), paid only the fields judge's calls and measured the bar on the same 158 figure facts as before. The needs row under its new measure (the article beside the cards counts, `model-eval.md`, "What the needs bar counts") is that run judged again at 830499fd in a copy of the folder, `DOCS/2026-11-29_context-rescore`, under the task cap `context-rescore-2026-11-29` ($2.70), with only the needs judge's calls paid. Commands, each after `npm run eval:overviews --prefix server --`: `--out ../DOCS/2026-11-29_record-check --steps context --half judge --budget 9 --cap gate-credit-2026-11-29` (then `--cap fields-2026-11-29 --concurrency 1` for the rerun), and `--out ../DOCS/2026-11-29_context-rescore --steps context --half judge --budget 9 --cap context-rescore-2026-11-29 --concurrency 1`.

| Measure | Bar | Before (2026-11-28, 900ef161) | Now (d270e020) | Verdict |
|---|---|---|---|---|
| Figure facts with every structured field right | ≥ 95% | 65.8% of 158 | 59.5% of 158 | missed |
| Wrong place | report only | 20 | 24 | |
| Wrong credited | report only | 25 | 22 | |
| Wrong as-of | report only | 9 | 11 | |
| Wrong counted | report only | 12 | 11 | |
| Wrong value / unit | report only | 4 / 2 | 4 / 2 | |
| Invented numbers the fact check passed | none | 2 | 2 | missed |
| Box items found unsupported | none | 11 | 2 | missed |
| Wasted searches a story | ≤ 1 | 1.23 | 1.31 | missed |
| Must needs not in the story met by kept cards (the measure before 830499fd) | ≥ 60% | 0.0% | 3.7% (1 of 27) | missed |
| Must needs not in the story met beside it, by the article or a kept card (since 830499fd) | ≥ 60% | not measured | 7.4% (2 of 27: article 1, cards 1) | missed |
| Notes `model` places that add to the text | ≥ 85% | 90.5% | 94.7% | met |
| Cost a story, the whole first pass at flex | ≤ $0.20 | $0.040 | $0.040 | met |

- **The record check costs fields, not gains them.** On the same 158 figure facts, those with every field right fell 6.3 points (10 facts), about 1.2 standard errors if the two runs are counted as independent samples. That is not established, but it is the wrong way. Wrong place rose by 4 and wrong credited fell by 3. In the 30 labels the report lists, most new place and credit misses are a field the statement gives and the support does not: a place "the statement identifies" (Indonesia, Mexico twice, the United States) left empty, and Tedros, to whom the statement attributes the Ebola figures, five times. The check reads the support alone and blanks these, while the fields rule (`FIELDS_FROM_FACT`) and the judge read the support and the statement. 3 of the 16 batches kept their 2026-11-28 labels from the cache (the check changed none of their facts), and no call failed.
- **The needs bar under its new measure:** 7.4%, 2 of 27 must needs. The one need the cards meet is the same one as before, so being told that cards show their sources moved no card verdict. The new one is met by the article (the California suit's version 1 states the incident behind it). The judge answered "the article meets it" on that story only, so the published story's forced "no" changed nothing here. Of the 25 still unmet, the judge's reasons name content missing from both the article and the cards for most of them: explainers (HPV, Bundibugyo, the ASEAN haze agreement, NATO's Articles 4 and 5), baselines and rationales. For about three, the reason is that the article does not credit, in its own words, what it states: a fatality baseline, the drug-resistance funding figure, what resistance means. The article is held to `accepts`' named source in its own words, and only the cards are said to show theirs. This one run of 13 keys is not the three-run gate of 2026-11-28, which cannot be judged again without paying its first passes anew: its pipeline calls miss the cache since 900ef161 and d270e020.
- **What the check did:** 17 calls (one or two a story), 166 credits judged `stated` 118 times, `not-stated` 44, `own-voice` 4 and `actor` never, 192 places `stated` 156 times, `not-stated` 30, `not-a-place` 6 and `other-place` never: 48 credits and 36 places blanked, each fact kept. The labels read show the two edges of the rule: a place the statement gives and the support does not is blanked (the judge, which also reads the statement, calls the empty place wrong), and a credit the support gives to a document stays empty as it was before.
- **Beside it:** box items found unsupported fell from 11 to 2, the write and its checks now reading facts without the blanked fields; one run each, so not yet told apart from noise.
- **Cost:** the record check $0.0087 at standard price, $0.0007 a story ($0.0003 at flex), about 1,700 input and 420 output tokens a call. The run $0.32 in calls (147 model calls, the strong judge $0.22 of it for 37 calls), plus $2.62 for the two failed calls: $2.94 of the cap, $0.56 left. The fields rerun cost $0.41 of `fields-2026-11-29` (13 new strong-judge calls) and the needs rescore $0.11 of `context-rescore-2026-11-29` (13 new needs calls), with no failed call in either. Why the two calls of the first run failed is not known. Each settled at its full reservation, which means a 5xx or 408, a lost connection, or an answer whose body or usage could not be read. The eval kept no reason, and the SDK's retry was refused at the cap and reported as "stopped at the spend cap". Since 622dfab0, each failed attempt's status, error type and code, and message go to `.cache/failures.jsonl` and to the report's "Failed calls" section (`model-eval.md`, "Outputs").

## Research passes' Update notes, 2026-11-29

Run in a cloud session on branch `claude/project-thread-egeer5` at commit c8a0e325 (a later pass's Update note sees each fact's as-of and code's links, and code adds the closing sentence; `.context/prompting.md`, "A note tells a correction from a newer value only when it is shown both moments") against the 11-month stories-only eval copy exported 2026-11-27, under the task cap `gate-notes-2026-11-29` ($3.50). Command: `eval:overviews -- --out ../DOCS/2026-11-29_update-notes --steps pass-pool,update --half judge --repeat 3 --budget 6 --cap gate-notes-2026-11-29`, the folder seeded with the caches of `DOCS/2026-11-27_update-gate`, so `--budget` covers their $2.43 too. The first passes were paid again (a pass's extraction changed at 900ef161), so the cases are not those of 2026-11-27: 6 key, 12 wrong-number, 2 wrong-year, 12 benign from 12 stories (5 of 17 had no first-pass version; 36 planted values refused by the sanity check). The note judge and the scorer are unchanged. Replaces the `update` table of 2026-11-27 below.

| Measure | Bar | 2026-11-27 | 2026-11-29 | Verdict |
|---|---|---|---|---|
| Expected changes flagged on the right section | ≥ 90% | 85.1% | 79.8% (78.6–82.1%) | missed |
| False rewrites | ≤ 10% | 2.9% | 5.1% | met |
| Unchanged sections byte-identical | 100% | 100% | 100% | met |
| Planted contradictions demoted | ≥ 90% | 91.7% | 90.5% (85.7–100%) | met |
| False demotions | ≤ 5% | 1.0% | 2.1% | met |
| Notes accurate and complete | ≥ 90% | 63.2% | 88.0% (82.4–94.1%) | missed |
| Notes the fact check found unsupported | none | 2.7 a run | 3.3 a run | missed |
| Notes' copying share less the sections' | ≤ 0 | −3.0 points | −3.1 points | met |

- **Notes:** no short note calls a correction a rise. 44 of the 50 served notes were judged accurate and complete (9 of the 50 fixed lines, accurate by rule). The six short ones: two corrections give only the new or only the earlier figure ("A wire report said the Colorado River serves more than 60 million people", with no word of the 40 million it replaced), one gives a toll's new figure without the earlier one, one names a forecast as Mongabay's own where Mongabay reported it, one contrasts two years without saying what the paragraph now says, and one leaves out a change from mandatory to proposed cuts. 23 of the 66 note answers said they leave a change out, and those served carried code's sentence.
- **Unsupported notes:** 10 of the 56 notes written, nearly all for a moment the note gives the earlier value ("3,802 had been reported for that day", "for the same period") that its sentence does not give, which the correction example's own wording ("280 had been reported for that day") invites. A second wording (a value dated only by its sentence or its report's day, the example's earlier value undated) was run once without the note judge, every other call answered from this run's cache (`DOCS/2026-11-29_update-notes-3`, `--budget 4.645` so the judge's estimate did not fit): 11 of 61 unsupported, now for report days and outlets the note misread, so it was not kept.
- **Flagged and false rewrites:** not this change (the judge and rewrite prompts are as on 2026-11-27); the first passes differ. The misses are key cases again, five or six a run (DRC cases top 4,000; 4,665 cases in six provinces; UN warns on fossil fuels; Iran facility struck; Israel expands southern operations; Israel vows to occupy south Lebanon). Most false rewrites are a title, summary and blurb that repeat the figure a wrong-number case planted, rewritten with it; not read further.
- **Cost:** $1.81 of the cap for this run (1,216 model calls, 81 Tavily searches; the first passes $1.28, the note judge $0.23 for 50 calls), $0.07 for the second wording, and $0.31 for a run of it started with the record check's uncommitted code in the tree, stopped at once ($0.04 settled, 4 reservations left open and counted in full). $1.31 left, room for one strong-judge reservation at most.

## Research facts' figure fields, 2026-11-28

Run in a cloud session on branch `claude/project-thread-egeer5` against the 11-month stories-only eval copy exported 2026-11-27, under the task cap `gate-figures-2026-11-28` ($5): before at 9f7db6a8, now at commit 900ef161 (a research pass's extraction and story context's read a fact's structured fields from its support and statement alone, `FIELDS_FROM_FACT`, with the field descriptions to match; `.context/prompting.md`, "A field read from the whole page fills itself from the page"). Measured by the `context` step's fields judge, unchanged (`model-eval.md`, "`context`"), on the figure facts research's first pass gives the step. Tuned on the tune half's first 4 gap keys, then judged once on the 13 judged gap keys, one run before the change and one after. Commands: `eval:overviews -- --out ../DOCS/2026-11-28_figures-tune-<n> --steps context --half tune --limit 4 --budget 3 --cap gate-figures-2026-11-28` (5 rounds) and `eval:overviews -- --out ../DOCS/2026-11-28_figures-judge-<1|2> --steps context --half judge --budget 8 --cap gate-figures-2026-11-28` (`--budget 9` for 2), each judged folder seeded with the caches of `DOCS/2026-11-28_context-gate`, so the before run replays that gate's first run and the after run pays only the calls the changed prompts miss. The `context` gate's own fields row below (61.3% of 80) is a smaller sample labeled across its three runs; the before column here is this replay's.

| Measure | Bar | Before (9f7db6a8) | Now (900ef161) | Verdict |
|---|---|---|---|---|
| Figure facts with every structured field right | ≥ 95% | 56.3% of 176 | 65.8% of 158 | missed |
| Wrong place | report only | 28 | 20 | |
| Wrong as-of | report only | 24 | 9 | |
| Wrong credited | report only | 23 | 25 | |
| Wrong counted | report only | 19 | 12 | |
| Wrong value | report only | 7 | 4 | |
| Wrong unit | report only | 3 | 2 | |
| Invented numbers the fact check passed | none | 3 | 2 | missed |
| Box items found unsupported | none | 5 | 11 | missed |
| Wasted searches a story | ≤ 1 | 2.08 | 1.23 | missed |
| Must needs not in the story met by kept cards | ≥ 60% | 0.0% | 0.0% | missed |
| Notes `model` places that add to the text | ≥ 85% | 88.2% | 90.5% | met |
| Cost a story, the whole first pass at flex | ≤ $0.20 | $0.045 | $0.040 | met |

- **Verdict: the change helps and misses the bar.** The share rose 9.5 points, about 1.8 standard errors on one run each, less once facts are counted as clustered by source: suggestive, not established. As-of, place and counted fell; credited did not. Beside it, the fact check rejected 19.6% of the facts it checked against 21.1% before, and the figure check answered "not stated" for 16 of 184 figures against 44 of 238. The gap extraction kept 2.03 facts a page against 2.4 to 2.75 in the runs before, noise or a small loss, not established.
- **Tune half** (4 gap keys, one run each, 39 to 52 figure facts): before 63.8% of 47; a first wording that also kept the scope from the page 44.4% (counted wrong 1 → 9), taken out; without it 54.3%; the final rules 79.5%; with the as-of example of a claim's date 67.3%, the version judged. Wordings a clause apart swing that far (`.context/prompting.md`, "Four tune stories decide nothing about the fields").
- **Causes still open, production.** Credited (25): the source's own voice credited, an actor credited, a full name the sentence does not give, a credit the sentence gives left out; the rule and the description already forbid all four, so the next lever is a record check that lets code blank a field (BACKLOG, research facts (3)), not more wording. Place (20): a company or platform given as a place, countries the sentence names left out. Counted (12): a scope the sentence gives left out. As-of (9): a weekday or "today" still missed, where `AS_OF_RULE`'s "never the date its source was published" may pull against "today" being that date. Invented numbers (2): counts in gap facts the fact check passed. A statement that carries a credit or place its support lacks turns an empty, correct field into a judged omission.
- **Box items 5 → 11:** most leave out an attribution or a scope the evidence gives (the TFFF's $7.8 billion as investment in general, U.S. officials' comparison without "according to Zelensky"), one adds a place the evidence calls "the region"; one run each, so a second judged run would tell it apart from noise.
- **Eval:** the fields judge's rules were not changed, and none of the labels read scored a field wrongly. Not measured: planted errors, the faithful shares (`--facts pool`) and whether statements copy their sources (`eval:research`).
- **Cost:** $2.94 of the cap's $5 settled, $2.06 left, no failed call: the five tune rounds $1.36, the judged before run $0.55 (17 of its 48 strong-judge calls new), the judged after run $1.02 (52 strong-judge calls, all new).

## Research passes' `context` gate, 2026-11-28

Run in a cloud session on branch `claude/project-thread-egeer5` at commit 4cd22364 (an undated key-term explainer stands as current, `isCurrent`, `.context/story-context.md`, "Validity"; no prompt, schema or prompt version changed since 2026-11-26) against the 11-month stories-only eval copy exported 2026-11-27, under the task cap `gate-context-2026-11-28` ($5). Command: `eval:overviews -- --out ../DOCS/2026-11-28_context-gate --steps context,fact-check --facts context --half judge --repeat 3 --budget 5 --cap gate-context-2026-11-28`. 13 judged gap keys × 3 runs, every run completed; 7 of 39 runs kept no card. The fields judge holds the as-of and the credit to production's rules since 2026-11-26 (`model-eval.md`, "`context`"), so its row is not comparable. Replaces the `context` table of 2026-11-26 below.

| Measure | Bar | 2026-11-26 | 2026-11-28 | Verdict |
|---|---|---|---|---|
| Must needs not in the story met by kept cards | ≥ 60% | 3.7% | 2.5% (0.0–7.4%) | missed |
| Wasted searches a story | ≤ 1 | 1.67 | 1.69 (1.46–2.08) | missed |
| Response card where findable | ≥ 70% | 33% (n = 1) | 0% (n = 1) | missed (n = 1) |
| Box items found unsupported | none | 4.3 a run | 3.7 a run | missed |
| Notes `model` places that add to the text | ≥ 85% | 97.8% | 92.2% (88.2–95.0%) | met |
| Cost a story, the whole first pass at flex | ≤ $0.20 | $0.043 | $0.042 | met |
| Figure facts with every structured field right | ≥ 95% | 57.7% of 300 | 61.3% of 80 (wrong: place 13, asOf 11, counted 10, credited 4, value 2) | missed |
| Invented numbers the fact check passed | none | 19 | 0 of 80 | met |
| Planted errors caught / correct facts rejected | ≥ 90% / ≤ 5% | 93.4% / 7.5% | not measured | not measured |
| Faithful to the source, with / without a figure | report only | 82.0% / 72.7% | not measured | not measured |

- **The fix works and moves no bar.** Of the 55 key-term facts the write was offered, 31 were current only by the new rule (they read as expired before), 11 were `fixed` and 13 stayed expired with a figure. But no key-term must need was met (13 judged), and the 2 needs met are `compared` ones.
- **Production, the main cause now: search pages carry no date** (420 of 420 results undated). A gap fact that is neither `fixed` nor a key-term explainer is expired, and the write may state an expired fact only with a date it does not have: 137 of the 245 gap facts the write was offered were expired, and 41 of the 54 kept cards with sentences cite only research's own dated facts. Of the 68 must-need instances judged, 55 are figures and facts for `compared`, `why_now`, `who_affected`, `build_up` and `response`, which an undated gap fact can meet only when it is `fixed`; dating the results (Tavily's `news` topic dates them, or the page's own date) is a production change beyond this one.
- **Production: the write seldom writes the explainer card.** Of the 12 writes offered a current explainer with `key_term` needed, 2 kept a key-term card; none was written for NATO's Articles 4 and 5 (three runs), Bundibugyo's missing vaccine or what an AI agent is. Across all 39 writes, 7 key-term cards were written and 5 kept, 3 of them from facts that carry no key-term slot. Where it wrote one, it explained another term or left out the point the key needs (cervical dysplasia for HPV, how Bundibugyo spreads, "elimination" without WHO's threshold), and the gap list picks the term and its query (the drug-resistance story searched "catalytic funding", not what resistance means). The extraction also gives a definition a figure ("Article 5" as 5 of "Article number", "1 species", "0 vaccines"), which keeps it expired unless the figure check removes it.
- **Eval:** the fact-check step measured nothing. Its first strong-judge label call failed and settled at its full $1.31 reservation, which left $1.07, under one more call's reservation, so all 300 labels and every planted-error and faithfulness number are missing. The 7 runs with no card leave their 13 must-need instances unjudged, counted as unmet. The needs judge holds a card to the key's `accepts`, written with hindsight and specific (a threshold, a vaccine distinction); the box items it found unsupported are mostly a dropped qualifier, as on 2026-11-26. The response bar still rests on one findable story.
- **Cost:** $3.93 against the cap (1,000 model calls, 117 Tavily searches): $2.62 for the calls and searches, and $1.31 for the one failed label call, settled at its reservation whether or not it was billed. No cache was here.

## Research passes' `update` gate, 2026-11-27

Run in a cloud session on branch `claude/project-thread-egeer5` at commit 15289bf2 (the update eval's fixture, scorer and note-judge fixes; production code unchanged since 2026-11-26) against the 11-month stories-only eval copy exported 2026-11-27 (`database-migrations.md`, "A Stories-Only Copy for Cloud Evals"), under the task cap `gate-update-2026-11-27` ($5). Command: `eval:overviews -- --out ../DOCS/2026-11-27_update-gate --steps pass-pool,update --half judge --repeat 3 --budget 5 --cap gate-update-2026-11-27`. Cases: 6 key, 13 wrong-number, 3 wrong-year, 13 benign from 13 stories (4 of 17 had no first-pass version; 49 planted values refused by the sanity check). Replaces the `update` table of 2026-11-26 below.

| Measure | Bar | 2026-11-26 | 2026-11-27 | Verdict |
|---|---|---|---|---|
| Expected changes flagged on the right section | ≥ 90% | 68.8% | 85.1% (82.8–86.2%) | missed |
| False rewrites | ≤ 10% | 4.5% | 2.9% | met |
| Unchanged sections byte-identical | 100% | 100% | 100% | met |
| Planted contradictions demoted | ≥ 90% | 48.3% | 91.7% (87.5–93.8%) | met |
| False demotions | ≤ 5% | 1.0% | 1.0% | met |
| Notes accurate and complete | ≥ 90% | 61.7% | 63.2% | missed |
| Notes the fact check found unsupported | none | 2.3 a run | 2.7 a run | missed |
| Notes' copying share less the sections' | ≤ 0 | +2.7 points | −3.0 points | met |

- **Flagged:** every miss is a `key` case, the same four in every run (a later development the pass does not write into the story: DRC cases top 4,000; UN warns on fossil fuels; Iran facility struck; UN on strikes in southern Lebanon). Production's later-pass judgment, or a turning point another story's key names that this story need not carry; not yet told apart.
- **Notes:** production. Most short notes call a correction a rise ("rose to 6,080 from 4,053") although the planted fact holds the same as-of as the one it corrects; the rest omit a removed or added paragraph, or credit a claim to the wrong source.
- **Cost:** $2.43 (1,375 model calls, 110 Tavily searches), the whole run paid since no cache was here.

## Research passes' gate, 2026-11-26

Run on branch `claude/project-thread-egeer5` at commit eb07a5f0 (production code as at 46ab57b2: nothing under `prompts/`, `schemas/`, `services/` or `config.ts` changed since but DB tests) against the local copy of production of 2026-11-19. First runs of the `context` step against gap keys (drafted and checked the same day, a6a73f8d) and of `update` on the eval's own first passes (eb07a5f0). **No bar of the research-pass gate is met yet**: `research_pass` stays disabled.

### `eval:research` (30 newest published stories, 1 run)

No comparison is possible: the 2026-11-13 own-words baseline was never recorded (its commits say "Not run"), so these numbers are the first baseline of the first pass's article path. Kept 13 of 30, the draft used in 20 (research-rating 6, stale 1), fallbacks 10 (failed check 9: Story paragraph 1 six times, five of them copying flags; no usable source 1). Repair round on 27 of 29 drafts. First-draft flags over 305 items: fact/judge 77, close rendering 37 (12%), statement 21 (7%), follows 15, wording 7. Longest shared run at 12+ words: wording 2%, statement 7%. Model cost $0.0160 a story (research steps $0.0109, card steps $0.0052), 3.9 Tavily credits a story; $1.42 in all. Verdict: **for the owner** (no baseline to regress against; a third of stories falling back is the number to judge).

### `context` (13 judged gap keys × 3 runs) and the fact check on its facts

| Measure | Bar | Result | Verdict |
|---|---|---|---|
| Must needs not in the story met by kept cards | ≥ 60% | 3.7% | missed |
| Wasted searches a story | ≤ 1 | 1.67 | missed |
| Response card where findable | ≥ 70% | 33% (one findable story) | missed (n = 1) |
| Box items found unsupported | none | 4.3 a run | missed |
| Notes `model` places that add to the text | ≥ 85% | 97.8% | met |
| Cost a story, the whole first pass at flex | ≤ $0.20 | $0.043 | met |
| Figure facts with every structured field right | ≥ 95% | 57.7% (wrong: place 44, asOf 36, value 29, counted 28, credited 28 of 300) | missed |
| Invented numbers the fact check passed | none | 19 | missed |
| Planted errors caught / correct facts rejected | ≥ 90% / ≤ 5% | 93.4% / 7.5% | caught met, rejection missed |
| Faithful to the source, with / without a figure | report only | 82.0% / 72.7% | report only |

- **The main cause is in production:** context searches use Tavily's general topic, whose results carry no date (430 of 430 undated), the structure step gives a definition an empty as-of, so `isCurrent` reads every such fact as expired and the write prompt allows it only as a dated past value. Explainer facts found (NATO's Article 5, Bundibugyo, AMR) never reach a card: every key-term must need and most wasted searches. Next: the gap list marks slots covered that the story only touches, with generic queries; the fact check rejects facts whose structure-step place or credit was invented.
- **Judge strictness is secondary:** flipping every near-miss verdict lifts needs met to about 10%. About 9 of the 13 unsupported box items are a qualifier the card or story supplies; about 3 are real.
- The response bar rests on one findable story; the needs judge sees no box headings and is not told cards show their sources.

### `update` (17 judged stories, up to 59 cases × 3 runs)

| Measure | Bar | Result | Verdict |
|---|---|---|---|
| Expected changes flagged on the right section | ≥ 90% | 68.8% (58.1–77.4%) | missed |
| False rewrites | ≤ 10% | 4.5% | met |
| Unchanged sections byte-identical | 100% | 100% | met |
| Planted contradictions demoted | ≥ 90% | 48.3% | missed |
| False demotions | ≤ 5% | 1.0% | met |
| Notes accurate and complete | ≥ 90% | 61.7% | missed |
| Notes the fact check found unsupported | none | 2.3 a run | missed |
| Notes' copying share less the sections' | ≤ 0 | +2.7 points | missed |

- **Mostly the fixtures and the scorer:** `wrong-number` plants on rising counts (cases 3,000 → 4,500) are, by the judge prompt's own rule, a newer value that supersedes, and the planted fact carries no as-of the judge can see, so it flags without demoting (wrong-number demoted 10 of 33, wrong-year 19 of 27); other plants are nonsense ("March 33", "100% → 150%", "2015–16 → 2015–24"). A `key` case requires the turning point's own fact in a rewrite even when newer facts of the same window found it or the story already states it (13 of 29 misses). The note judge is not shown the note's own facts or the contradicting ones, and marks the fixed line incomplete by design; the wire source's only text is the planted statement, so a faithful note copies it.
- **Real production issues:** rewrites state a publication day as a figure's as-of ("on July 22"), which drives most `update_failed`; one judge decision flips between runs (the Philippines' wrong year, 8 misses). Rough recount without the scorer's turning-point rule and the malformed plants: flagged about 87%.

### Cost

$10.85 in all: `eval:research` $1.42, gap-key drafts $1.24, `context` folder $5.72 (smoke and gate), `update` folder $2.47.

### Commands

From the repository root, each after its `npm run … --prefix server --`.

| What | Command |
|---|---|
| Research | `eval:research -- --out ../DOCS/2026-11-26_research-eval --budget 3.5` |
| Gap-key drafts | `eval:overviews -- --out ../DOCS/2026-11-26_gap-drafts --steps gap-draft --budget 2.3` |
| Context gate | `eval:overviews -- --out ../DOCS/2026-11-26_story-context-eval --steps context,fact-check --facts context --half judge --repeat 3 --budget 10` |
| Update gate | `eval:overviews -- --out ../DOCS/2026-11-26_update-eval --steps pass-pool,update --half judge --repeat 3 --budget 10` |

## Overviews and research facts, 2026-11-24 and 2026-11-25

Run on branch `claude/project-thread-egeer5` against a local copy of production of 2026-11-19, following `.plans/2026-11-19_overviews-eval-runbook.md`. Halves: `judge` is the gate (5 developments, 201 stories, 37 researched), `tune` is what prompts are tuned on (29 stories researched). Models as `config.ts` had them: small tier gpt-6-luna, strong judge gpt-6.1-sol at high effort.

### Bars and where each stands

| Step | Measure | Bar | Result | Verdict |
|---|---|---|---|---|
| 2 Linking (3 runs, 2026-11-23) | joins right | ≥ 97% | 97.4% | met |
| | true joins found | ≥ 85% | 91.1% | met |
| | wrong foundings (share) | ≤ 10% | 0.0% (0 of 18) | met |
| | roles agreeing | ≥ 65% | 71.5% | met |
| | wrong end events | report only | 1.00 a run | report only |
| 3 Reviews (3 runs) | planted errors caught | ≥ 90% | 95.0% | met |
| | correct items taken out | ≤ 3% | 0.0% | met |
| | correct roles kept | ≥ 90% | 92.3% | met |
| 3b Re-centers | re-centered where expected | ≥ 90% | 15 of 15 | **met: the owner signed it off, 2026-11-28** (under 20 judgments: "re-centering seems robust enough for now") |
| | false re-centers | ≤ 10% | 0 of 10 | met |
| | look-alikes joined, anchor breaks | ≤ 10% | 0 | met |
| 4 Research for the stands (the stands gate's since 2026-11-28) | stories giving usable facts | every checkpoint ≥ 3 facts | 36 of 37; every checkpoint ≥ 23 | met |
| 5 Stands (3 runs; the stands gate's since 2026-11-28) | unsupported sentences | ≤ 5% | 1.9% | met |
| | "What's being done" unsupported | ≤ 5% | 3.6% | met |
| | "What's being done" present | ≥ 70% | 53.3% | **accepted by the owner for now, 2026-11-25** (investigation in `BACKLOG.md`) |
| | latest value stated | report only | 24.4% | report only |
| | fact check: planted errors caught | ≥ 90% | 96.7% | met |
| | fact check: correct lines rejected | report only | 2.5% | report only |
| 6 Whole step replayed with the background (1 run, ADR-0081, commit ee305c2d) | joins right | ≥ 97% | 97.0% (just under: 3 wrong joins) | **met: the owner accepted it, 2026-11-25** |
| | true joins found | ≥ 85% | 88.1% | met |
| | wrong foundings (share) | ≤ 10% | 0.0% | met |
| | roles agreeing | ≥ 65% | 81.3% | met |
| | false re-centers, look-alikes joined | ≤ 10% | 0%, 0% | met |

- **Step 5** is the run after ADR-0080 (a fact shown as its statement with a record; the figure check). Before it, on the same stories: unsupported sentences 0.9%, "What's being done" unsupported 2.7%, present 66.7%, latest value 28.2%, caught 100%, correct lines rejected 16.0%. The strong judge reads each line against its facts as the write was shown them (the owner, 2026-11-24). Read against the source sentences instead, it accepted 22 of 46 lines before ADR-0080 and 38 of 49 after.
- **Step 6** first ran without step 2's background stories (2026-11-24: joins right 89.8%, wrong foundings 14.3%, both missed). Replayed with them (2026-11-26, 473 stories: 201 judged, 272 of the Iran war and Hormuz keys; $2.15), the foundings share fell to 0 and joins right rose to 97.0%, a fraction under the bar. The three wrong joins: a Lebanon entry ("Iran facility struck amid mass civilian casualties in Lebanon") filed in the Iran war's overview, and two El Niño near misses about record sea warmth filed in El Niño's. Misses are mostly Colorado (no candidate before its overview formed on 2026-08-18) and four Ebola stories the link call answered no. One re-center was applied, to a background overview (the Iran war's), unscored. Background developments split into several overviews (the Iran war three times), unscored.
- **Every overview bar is met or accepted by the owner** (2026-11-25): joins right in step 6 at 97.0% and "What's being done present" at 53.3% both accepted; the re-center bar of step 3b, which rests on 15 judgments, signed off on 2026-11-28. **The gate (`OVERVIEW_EVAL_GATE`) is open since 2026-11-28** (ADR-0084): overviews ship as a timeline, and the stands' steps 4 and 5 hold only the stands gate, which stays closed until research passes run (their bars above stay its evidence).
- **Step 6's cost per story includes the stands' calls** (about $0.30 a run at the 2026-11-24 replay's figures, `REPLAY_DESK`; background stories, offered no facts, cost none): production makes none while the stands gate is closed, so the replay's cost is an upper bound for overviews as they ship.

### Research facts against their sources

`--steps pass-pool,fact-check,figure-check --facts pool`: 300 facts the first passes keep, each as rendered, read by the strong judge against its supporting sentence and the source's date; a second pass sorts the rejections into "only context the sentence lacks" (counted faithful) and "changed". Report only: the owner has set no bar. One run of 300 carries about ±4.5 points of sampling noise.

| Half | State of research | Faithful, with a figure | Faithful, without | Changed (of 300) |
|---|---|---|---|---|
| judge | before ADR-0080 (fields rendered alone) | 57.4% | 75.5% | 110 |
| judge | after ADR-0080 (commit 99fdc927) | 83.8% | 74.4% | 61 |
| tune | after ADR-0080 | 65.9% | 68.4% | 97 |
| tune | field and statement rules (3279a064), extraction effort `none` | 75.3% | 73.0% | 79 |
| tune | the same rules, extraction effort `low` (the default since bdde2f05) | 77.3% | 82.5% | 57 |
| tune | and the own article read to 12,000 characters, up to 12 facts (46ab57b2) | 72.4% | 74.3% | 79 |
| judge | the end state: rules, effort `low`, longer own article (46ab57b2) | 83.6% | 73.0% | 64 |

- **The current baseline is the last two rows** (commit 46ab57b2). On the judged half the end state reads no better than straight after ADR-0080 (64 changed against 61); on the tune half the longer own article took back the gain of effort `low` (57 to 79, at the edge of two runs' noise), with the rise in credit (13 to 24) and period (15 to 21). Nobody has read these two samples by hand, so how much of the rise is real and how much is the judge seeing one sentence of a longer article (a speaker or date named paragraphs earlier) is open. The longer text gave 21% more facts on the tune half (668 to 806 over 29 stories).
- **The hand-read of 2026-11-25** (`.plans/2026-11-25_longer-text-hand-read.md`) read all 200 changed facts of the last three rows against the whole article: real errors 11, 15 and 11 of 300 (3.7%, 5.0%, 3.7%), the rest right by the article (14, 20, 9), the judge counting an omission as a change (29, 41, 41) or unclear (3 each). None of the 37 sampled facts from beyond character 4,000 is a real error; the rise from 57 to 79 is 4 real errors, 6 right by the article and 12 strict verdicts. Real errors are a floor: only flagged facts were read.
- **Never run:** the judged half with the rules and effort `low` on the 4,000-character text, so no arm separates the three changes there. The rules were written from the judged half's errors, so that half is no held-out test of them; the tune half is the cleaner reading.
- **The judge is strict.** Read by hand twice (the second reader trying to overturn the first), the judged half's 61 were 26 real errors (8.7% of 300; 18 in a record field with the statement right, 8 in the statement; one clearly misleading), 6 that the texts cannot settle and 29 the judge's strictness. 8.7% is a floor: the judge named record errors only where it looked. With this judge the share cannot fall much below 10 to 12%.
- **Changed by kind**, judge half before ADR-0080 → after it → the end state: period 50 → 24 → 19, credit 20 → 14 → 13, figure 15 → 3 → 3, scope 15 → 7 → 4, flag and other 10 → 13 → 25. Tune half, after ADR-0080 → rules at `none` → rules at `low` → longer own article: period 30 → 22 → 15 → 21, credit 15 → 10 → 13 → 24, strength 3 → 0 → 2 → 3, figure 6 → 6 → 5 → 2, scope 5 → 8 → 3 → 5, flag 5 → 5 → 2 → 4, other 33 → 28 → 17 → 20.
- **The drift judge's prompt changed with the rendering**, so "before ADR-0080" and "after" compare the two renderings as a whole, not one judge on two inputs.

### The figure check

| Half, state | Planted figure errors caught | Faithful figures removed | Kept figures the judge finds not given | Removed figures the judge finds given |
|---|---|---|---|---|
| judge, after ADR-0080 | 95.2% | 0.4% | 5.4% of 242 | 10.3% of 58 |
| tune, rules at `none` | 94.7% | 1.8% | 9.9% of 181 | 3.4% of 119 |
| tune, rules at `low` | 91.8% | 3.8% | 8.4% of 202 | 8.8% of 80 |
| tune, end state (46ab57b2) | 95.8% | 0.5% | 9.2% of 228 | 9.7% of 72 |
| judge, end state (46ab57b2) | 92.8% | 0.4% | 4.2% of 263 | 18.9% of 37 |

### Cost

- **A first research pass:** $0.025 a story on the judged half before ADR-0080; $0.0110 a story on the tune half with the rules at `none`, $0.0115 at `low` and $0.0120 with the longer own article; $0.0127 on the judged half in the end state. All with the coverage searches answered from the cache, so a real run costs more (about $0.03 with its searches).
- **An extraction call:** $0.00047 at `none`, $0.00063 at `low` (743 and 1,039 output tokens, 209 of them reasoning); about 5 calls a story.
- **The whole step replayed:** $1.27 for 201 stories.
- **Spent on these two days:** about $21.50 across `DOCS/2026-11-19_review-eval`, `DOCS/2026-11-19_upkeep-eval` and `DOCS/2026-11-19_upkeep-tune`, each inside its `--budget`.

### Commands

From the repository root, each after `npm run eval:overviews --prefix server --`; the local Docker database must be running.

| What | Flags |
|---|---|
| Step 3 | `--out ../DOCS/2026-11-19_review-eval --steps review --half judge --repeat 3 --budget 2` |
| Step 3b | `--out ../DOCS/2026-11-19_review-eval --steps recenter --half judge --budget 6` |
| Step 5 | `--out ../DOCS/2026-11-19_upkeep-eval --steps pass-pool,stands,fact-check --facts stands --half judge --repeat 3 --budget 13` |
| Step 6 | `--out ../DOCS/2026-11-19_upkeep-eval --steps pass-pool,replay --half judge --budget 18` |
| Research facts, judge | `--out ../DOCS/2026-11-19_upkeep-eval --steps pass-pool,fact-check,figure-check --facts pool --half judge --budget 18` |
| Research facts, tune | `--out ../DOCS/2026-11-19_upkeep-tune --steps pass-pool,fact-check,figure-check --facts pool --half tune --budget 15` |

A report's file name does not carry the extraction effort or the commit: copy a report under another name before a run that would overwrite it.
