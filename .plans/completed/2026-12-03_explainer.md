# Background inside the researched article (Direction 2)

Source: the owner's yes of 2026-12-03 to the explainer after the glossary; Direction 2 of `2026-12-02_cards-timelines-sources.md`; measured with `server/src/scripts/eval/explainer.ts` (results: owner file `2026-12-03_explainer-plan.md`, `.context/eval-baselines.md`, "Background in the article, 2026-12-03"). Binding: no extra AI tag; no required editor approval; no new search; nothing ever holds an article back.

## Shape

- **A pass step after the article**, in the slot of the parked card step (step 6 of `.context/research-passes.md`, "The steps"): `background`. It runs on the version the pass just made (a first pass's version 1, a later pass's update) and reads the pool's **supported** page facts and the offered earlier-story facts the article reads, never searches.
- **Write** (large tier, the measured prompt `EXPLAINER_RULES` moved to `prompts/background.ts`, schema to `schemas/background.ts`): at most 3 items (`term`, `baseline`, `precedent`), 1 to 2 sentences each, each sentence citing fact refs. An empty list is a valid answer.
- **Check** each sentence as an article item: cites at least one known fact, `checkCopying` at `config.research.copiedRunWords`, research's fact-check prompt with its copying rules (`buildFactCheckPromptParts`), in one call. **Tier: medium** unless the measurement below says small suffices (two unsupported sentences of 34 passed the small tier). A failing sentence is dropped; an item with none left is not stored.
- **Glossary**: an item of kind `term` whose subject matches (lookup + the glossary's alias matchers) an active entry placed on the story is not stored; the page links the entry instead (the glossary's own placement shows it). Skip the check when the glossary job is off.
- **Storage**: on the article version (`article_versions`), a `background` JSONB column (items with their sentences and fact refs) so undo/revert and `withFrozen` carry it as a section group; served through the version's projection (`research.background`, cited like paragraphs, sources mapped through the projection's source ids). Additive migration.
- **Later passes**: rewrite the background only when the pool changed (a supported page fact gained or a fact demoted), as the cards' rule; an item citing a demoted fact is dropped (or rewritten in the same call). Otherwise keep it byte for byte.
- **Failure**: a technical failure or budget stop of this step records `background: failed|budget` and completes the pass with its article; nothing waits for it (as "Cards never fail a pass").
- **Fallback stories** (no version): no background unless the owner decides otherwise (label question in the owner file).
- **Switch**: part of the research pass; a code constant `BACKGROUND_ON` (default on once merged, since the owner approved the direction) so it can be turned off without touching passes. No new job.

## Public

- Story page: a "Background" section inside the researched article, after the story paragraphs and before "Why This Matters", same citation markers, no extra badge (the article's "Researched and written by AI" label covers it). Hidden when empty.
- Public story API: additive `research.background` on the researched story shape (openapi + `api:snapshot`, additive).
- Updates: a changed background is a change like a section ("Background 1 rewritten").
- Methodology: one sentence naming the Background section, drafted for the owner's approval (`landing-pages.test.tsx` pattern); `.context/ai-transparency.md` inventory row for the researched article updated.

## Measure before merging (cheap, cache-backed)

1. Fact-check tier: rerun step 2 of the eval on the cached drafts with the medium tier; the strong judge's verdicts on the same sentences are cached, so only the check calls are paid (under $0.05). Ship the tier that drops both unsupported sentences without dropping more than 2 supported ones.
2. One prompt round putting the story's central figure's baseline and scope first (the misses: repayment condition, Centre/state split, consumer savings, child fatality share): rewrite only, re-judge only stories whose items changed (about $1).

## Steps (TDD for logic)

- Pure: background prompt builder, item checks (reuse `researchChecks`/`researchCopying`), glossary skip, later-pass keep/rewrite rule, version projection with `background`.
- Pass wiring in `researchPass.ts` / `researchPassLater.ts` (step after the article; `passCaller` step name `background`, tier map, `PASS_STEPS`), record field `background`.
- Migration, `articleVersions.ts` (`withFrozen`, `versionChanges`, undo), public projection, openapi.
- Client: `ResearchedStory` rendering of the section; tests.
- Docs: `.context/research-passes.md` (step and rules), `.context/story-research.md` (projection field), `.context/ai-transparency.md`, `.context/public-website.md`; retire the card step's docs only when the card code is removed (Direction 6, separate).
- Eval: keep `scripts/eval/explainer.ts` as the measurement (add a `--check-tier` flag for step 1 above).

## Outcome (2026-12-03)

Built as above (`.context/research-passes.md`, "Background"), with these choices made in the build:

- **Check tier: small**, research's own. The medium tier missed both unsupported sentences and dropped 6 supported ones (`.context/eval-baselines.md`, "The build's two checks").
- **Prompt: the central figure first, taken** on a hand reading of the needs (the strong re-judge was cut off by a timed-out call the cap counted in full).
- **The glossary skip is decided when the story is read**, not when the pass writes: `build_glossary` runs after the pass in the daily edition, so a first pass would rarely see the entry. The story route drops a `term` item an entry beside the story covers.
- **No Update for a changed background**: cards never carried one, and an Update names article sections. The plan's "Background 1 rewritten" change was left out.
- **Limit kept**: a later pass that makes no version leaves the background as it is, also when it demoted a fact a sentence cites.
- **Fallback stories**: none (owner, 2026-12-03). **Methodology sentence**: drafted in `.context/ai-transparency.md`, §11, for the owner; not on the page.
