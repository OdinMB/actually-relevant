# Question-driven context cards

_Owner-approved 2026-11-29. Diagnosis: `/mnt/project-files/eval-notes/2026-11-29_context-cards-diagnosis.md` (option D with B's strong drafting call)._

## Why

The must-needs bar is 7.4% (2 of 27) against 60%. Needs vanish in two model judgments: the gap list (19 of 81 instances: the wrong term or question searched, a slot marked covered by facts that do not meet it) and the write's selection over every fact (15: an explainer or a baseline offered but other content written).

## Design

- **Card types** (`services/contextCardTypes.ts`): a small declarative definition each, registered in one list (`CARD_TYPES`): name, the box slot it writes (`key_term`, `compared`), its question rules, search hints (recent or not), drafting rules, the visuals it may carry and its sentence and tile limits. Two at first: `explainer` and `comparison`. Their prompt text lives beside the generic prompts (`prompts/contextCards.ts`).
- **One generic runner** (`runCards`, `services/contextCards.ts`), per story, the types in parallel where they are independent:
  1. **Question** (medium tier, one call per type): one specific question about this story for that type, or none worth asking; a search query; the facts already held that bear on it.
  2. **Search** (context's Tavily search, cache, opt-out and source filter, `pickNewSources`), one query per question; a query an earlier run or pass made is not made again.
  3. **Extract** (context's extraction, wanted = the question), then **checks** on the new facts (figure, record and fact check: `checkFacts`, injected).
  4. **Draft** (large tier, one call per asked type): the card from the facts found and the held facts the question named, each item citing them, or `answered: false`. No card when nothing answers the question. No facts to draft from: no call.
  5. **Box code checks and box check** as before (`structuralBoxes`, `resolveVisuals`, the box check, copying), no repair.
- Adding a type: one definition plus its prompt text; no runner change. The card's box type is an existing slot, so the stored shape, the route and the client stay as they are.
- **The context step** (`buildStoryContext`): structure, fact check of research's facts, then the runner. The gap list, its seven-slot plan, the two `response` searches and the six-box write go.
- **Research passes**: the cards move after the article: the runner frames its questions against version 1 (else the story as readers see it), its search facts join the pool with their verdicts after their check, and a check failure fails only the cards. Before, the gap facts joined the pool before the article and the article could cite them; now the article is written from research's coverage alone (behavior change, reported). A later pass runs the runner only when it writes its cards again.
- **Record check fix**: it reads the fact's statement beside its support, so a credit or place the statement gives is not blanked.
- No editor approval anywhere; every switch and gate stays as it is.

## Steps

- Tests first: runner (question none -> no search; search -> extract -> check -> draft; nothing found -> no card; not answered -> no card; a query made before skipped; visual kinds a type lacks dropped), pass (cards after article, gap facts in the pool with verdicts), record check prompt shows the statement.
- Implement; remove the gap list, the boxes write, `planSearches`, `gapSearches`.
- Docs: `.context/story-context.md`, `research-passes.md`, `model-eval.md`, `ai-transparency.md` (model of the card text: large tier), ADR-0086, BACKLOG.
- Measure once with `eval:overviews --steps context --half judge` into `DOCS/2026-11-29_context-questions` seeded with the rescore's caches, under cap `context-questions-2026-11-29` ($5).
