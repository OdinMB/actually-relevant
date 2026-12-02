---
id: ADR-0087
title: "Research passes' eval gate opens: the owner switches the step on by enabling its job; a pass's cards stay behind the card gate"
status: accepted
date: 2026-12-02
deciders: ["Odin Mühlenbein", "claude-code (AI)"]
context-repo: OdinMB/actually-relevant
themes: [ai-risk, testing]
tags: ["research-passes", "eval", "gate", "ai-transparency"]
---

# ADR-0087 · Research passes' eval gate opens: the owner switches the step on by enabling its job; a pass's cards stay behind the card gate

## Context

Research passes (ADR-0067, ADR-0068) were wired and held off by a code constant, `PASS_EVAL_GATE`
(`services/researchPassGate.ts`): while it held a reason, enabling `research_pass` was refused, the
step did not work, the publish gate held nothing for it and every editor's pass was refused. Since
2026-11-28 (ADR-0083) it waited for `eval:research`'s bars (no regression against research's
baseline, read by the owner) and the `update` step's, and no longer for the cards' bars, which hold
the card gate (`CARD_EVAL_GATE`) instead.

On 2026-12-01 the `update` bars were met on the larger sample (`.context/eval-baselines.md`, "Update
bars, 2026-12-01": expected changes flagged 95.8%, 92.5–98.7% over stories, against 90%; notes
accurate and complete 94.8%, 91.3–97.6%, against 90%; false rewrites 4.8%; planted contradictions
demoted 96.5%; false demotions 0.6%; unchanged sections identical 100%; no served note with an
unsupported line). The 7 turning points on figures the first draft never stated are left out by the
owner's step principle; counted as misses, flagged would be 90.5%. Research's writing step, measured
on the runs that reached the write, fell back in 13.3% (9.0–19.4%) of 165 runs over 3 draws of 60
stories, against 23.6% at the baseline of that day (`.context/eval-baselines.md`, "A summary or
blurb written again on a fact, 2026-12-01").

The owner approved on 2026-12-02 merging the branch to `main` and activating research passes in
production.

## Decision

- **`PASS_EVAL_GATE` is open** (null). No job row changes: `research_pass` stays seeded disabled,
  and the owner switches the step on by enabling it on the Jobs page, which needs the Tavily key and
  priced models (research's switch) and switches `research_stories` and `build_story_context` off in
  the same write. Until then nothing in production runs a pass.
- **The card gate stays closed.** A pass writes its cards, the admin lists them marked "Hidden from
  readers", and readers get no card on a passed story until the `context` bars hold (ADR-0083).
- **"Where this stands" stays off** behind `OVERVIEW_STANDS_GATE` (ADR-0084); opening it needs a few
  nights of passes' pools and the stands' bars measured again on them.
- The tests that read the real gate as closed close it themselves (`vi.mock` of the gate module), so
  the constant's value is free to change either way.

## Consequences

- Once the job is enabled, each night's selected stories get a first pass between selection and
  publishing, the publish gate holding each up to 120 minutes after its selection; the pass applies
  its researched version as research's step did, rejects on a stale or contradicted verdict, and on a
  published story records an Update. Editors' Research and Gather context give way to "Research
  again", and a later pass may rewrite a published story in part with an Update note, which readers
  see in the story's Updates section and the API's `updates`.
- Passes share research's monthly cap (`RESEARCH_MONTHLY_CAP_USD`, default $30) and reserve up to
  $0.40 a first pass; a pass also pays for its cards, which readers do not see yet. Once the cap is
  spent, stories publish without a pass.
- The quality residue of the `update` bars (the correction line's wording unmeasured since its
  change, fixed lines crediting the wrong outlet, a period claim never flagged) and research's
  remaining fallbacks become follow-ups on a running step (`BACKLOG.md`), not reasons to hold it.
- The methodology page describes research before publishing and not Updates; whether to add a
  sentence on them is the owner's wording call (`.context/ai-transparency.md`, §11).
- Rollback: disable `research_pass` and enable the two old jobs; setting a reason in the gate again
  refuses enabling it whatever the row says.

## Alternatives considered

- **Keep the gate closed until the `update` residue is measured too:** none of it is a bar, and the
  correction line's new wording can only be read on real updates or another paid run; the job's
  switch and "Undo this update" keep a bad night recoverable.
- **Open the card gate with it:** the `context` bars are still missed (needs met, wasted searches),
  so readers would get cards the evals do not support.

## Amendment 2026-12-02

The owner, the same day: no money on cards that do not work yet. While the card gate is closed a pass
builds no cards at all (`cards: gated`), so the decision's "a pass writes its cards" and the
consequence that it pays for them no longer hold; it builds them again once the gate opens (ADR-0083,
"Amendment 2026-12-02").
