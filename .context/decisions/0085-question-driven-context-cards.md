---
id: ADR-0085
title: "Context cards are question-driven: at most an explainer and a comparison card a story, each from one question, one search and one strong-tier draft"
status: accepted
date: 2026-11-29
deciders: ["Odin Mühlenbein", "claude-code (AI)"]
context-repo: OdinMB/actually-relevant
themes: [ai-risk, testing]
tags: ["story-context", "research-passes", "cards", "eval", "prompts"]
---

# ADR-0085 · Context cards are question-driven: at most an explainer and a comparison card a story, each from one question, one search and one strong-tier draft

## Context

Story context's cards (ADR-0061, ADR-0063, ADR-0065) were built in two broad calls: a gap list that
judged seven slots against the facts and planned up to 3 searches, the two `response` angles always
first, and one write call that wrote up to six boxes from everything found. The eval's rescore of
2026-11-29 (`.context/eval-baselines.md`; `DOCS/2026-11-29_context-rescore`) measured the cards
meeting 7.4% of the gap keys' needs and the fields bar at 59.5%: the gap list searched for what a
slot wanted rather than for what a reader of the story is left asking, and the write spread the
found facts over many thin cards.

The owner approved on 2026-11-29 replacing that pipeline with a question-driven one, built so more
card types can be added later.

## Decision

- **At most two cards a story: an explainer** ("what is X and why does it matter here", box type
  `key_term`) **and a comparison** ("how does this figure compare with last year, peers or a
  baseline", box type `compared`). The box types are slots that already exist, so the stored rows,
  the public route and the client read them as before.
- **Per card:** one call (medium tier) frames one question about the story, or decides none is
  worth asking, and gives the search that would answer it and the held facts that answer part of
  it; the search (Tavily, the cache, the opt-out and source filter, extraction, as before) runs
  once, and its facts go through the figure, record and fact checks as every fact does; one
  strong-tier call (large) drafts the card from what was found and the held facts the question
  named, citing them, or answers that the facts do not answer the question. **No card when nothing
  answers it**: no draft without a fact, none kept when the draft says it does not answer. The box
  code checks and the box check run on every card as before; no repair (ADR-0061).
- **A card type is a small declarative definition registered in one place**
  (`services/contextCardTypes.ts`: its name, box type, search hint, visuals, limits and two prompt
  blocks in `prompts/contextCards.ts`), and **one generic runner** (`runCards`,
  `services/contextCards.ts`) takes every registered type through question, search, draft and
  checks knowing none of them. Adding a type is a definition and its two blocks; the runner does not
  change. Two types never share a box type.
- **Research passes use the same runner**: a pass's cards come after its article, their questions
  framed against the new version, and the facts the cards' searches find join the pool with their
  verdicts. The article no longer reads those facts.
- Everything stays behind the existing switches: `build_story_context` and `research_pass` stay
  disabled, and the card gate stays closed.

## Amends

- **ADR-0065, "always a constructive element":** no card type looks for the response, so no
  `response` search is made and no `response` card is written; `responseNotFound` is no longer set.
  The eval's `response` bar is kept for the runs before this change and reads 0 after it.
- **ADR-0063's amendment of 2026-11-17** (each figure in its slot's box): a figure goes on the
  comparison card when it is the baseline the question asks for, or nowhere; tiles are no card's
  visual for now (the comparison draws bars or a line).
- **ADR-0067's first pass:** the gap facts no longer reach the article; the cards run after it.

## Consequences

- A story's calls change: two question calls (medium) and up to two drafts (large) replace the gap
  list (small) and the write (medium); at most two searches replace three. The draft's large tier
  costs more per call; the paid eval of 2026-11-29 measures it (`.context/eval-baselines.md`).
- The seven slots' other types (`why_now`, `build_up`, `who_affected`, `next`, `response`) stay in
  the enum and the client for stored rows, and as box types a later card type can take.
- Old run records keep their gap-list fields (`slots`, `responseInStory`, `responseFallback`,
  `responseNotFound`); new ones add `questions`.

## Alternatives considered

- **Tune the gap list and the write:** the eval showed the plan, not the wording, missing what
  readers need; a broad plan of seven slots kept producing thin cards.
- **One call that frames every question at once:** each type's call stays small and cached, and a
  new type adds a call without changing another type's prompt or version.
- **A response card type now:** not in the approved design; it can be added as a third type later.
