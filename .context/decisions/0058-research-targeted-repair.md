---
id: ADR-0058
title: "Researched stories: repair only the items that failed their checks, in up to two rechecked rounds, and write a still-copying title, summary or blurb again from the kept story, instead of rewriting the whole draft once"
status: accepted
date: 2026-11-13
deciders: ["Odin Mühlenbein", "claude-code (AI)"]
context-repo: OdinMB/actually-relevant
themes: [ai-risk, architecture]
tags: ["story-research", "fact-check", "prompts", "copying", "repair"]
---

# ADR-0058 · Researched stories: repair only the items that failed their checks, in up to two rechecked rounds, and write a still-copying title, summary or blurb again from the kept story, instead of rewriting the whole draft once

## Context

Story research (`.context/story-research.md`) writes a cited draft from extracted facts, checks
every item in code and with one fact-check call, and until now answered any problem with one
rewrite of the whole draft, checked again in full. An item still failing after it was dropped, or,
for the first story paragraph, the title, the summary or the blurb, made the run fall back to the
single-source story (`draft_failed_check`).

The whole-draft rewrite had two faults. It could break an item that had passed, which then failed
the second check and cost the item or the run. And it gave the writer one chance: an item it did
not fix, often a title, summary or blurb flagged for copying, ended the run although the story
itself was sound. The owner approved targeted repair on 2026-11-13; the agent placed the details
marked below.

## Decision

- **After the first check, only the failing items are rewritten.** An item with no problem, from
  code or judge, is frozen: the merge (`withRepairs`, `researchRepair.ts`) takes the answer for the
  failing labels alone, and an item that passed stays as it was, byte for byte.
- **Each failing item goes to the writer with its own problems** (the judge's reason or the code's
  problem, as recorded), the ids it cites, all the facts, and the story as it stands for context.
  The answer gives a new text and fact ids per failing label, and a new key quote when the key
  quote failed.
- **The rewritten items alone are rechecked**: the code checks and one fact-check call on just those
  items. Each recheck is recorded in `result.checks` with `rechecked`, the labels it checked again;
  each rechecked item's problems become that pass's.
- **Up to two rounds** (`config.research.repairRounds`, no env override). After the last, a
  paragraph or bullet still failing is dropped, an item the draft cannot do without still failing
  ends the run, a key quote still failing is dropped, as before. `failedOn` and the fallback
  categories are unchanged.
- **A title, summary or blurb still failing on copying alone is written again once from the kept
  story paragraphs** (the `derive` step), never from the sources' words, then checked once more; one
  failing on a fact is never written again, and still failing, the run falls back.
- **Repair calls count against the run's ceiling and the month's cap.** A call the budget skips
  ends the repair, and the drops and fallbacks apply to what the last check saw.

The agent's placements within the owner's decision:

- The repair call keeps the step name `rewrite`, so stored runs, their costs and the eval's reports
  read on; the derived fields are a new step, `derive` (medium tier).
- A round whose answer changes nothing ends the rounds, since a second identical answer would cost
  a call for nothing.
- A recheck the budget skips discards that round's repaired text: an unchecked rewrite is never
  kept. A repair or derive answer that fails to parse ends the run as `technical`, as the rewrite's
  did.
- The derived fields are written only when nothing else already ends the run, so a run that falls
  back anyway spends no call on them.
- The recheck's fact-check prompt holds the rewritten items alone, without the frozen story: each
  item is judged against its own evidence, as in the first pass.

Rule: a repair never touches an item that passed; only a rechecked item's text reaches readers.

## Consequences

- A passing paragraph, bullet, title, summary, blurb or key quote can no longer be broken by a
  repair, and an item failing after one round gets a second chance with its new problems.
- A title, summary or blurb flagged for copying no longer ends a run whose story paragraphs hold:
  it is written again from them.
- Worst case per run: two repair rounds and the derived fields, three medium-tier calls and three
  fact checks, against one rewrite and one fact check before. A repair writes only the failing
  items, so each call's output is smaller than a whole draft's; `STEP_OUTPUT_TOKENS.rewrite` still
  reserves for a whole draft until `eval:research` has measured it, and the eval's per-story budget
  counts one repair round.
- Runs stored before this change keep their one or two passes, with no `rechecked`, and read and
  display as before; `problems` is the last check of each item.
- The methodology page says a failing paragraph or point "is rewritten once"; that understates the
  rounds and is the owner's wording to change (`.context/ai-transparency.md`, §11).

## Alternatives considered

- **Keep the whole-draft rewrite, with more rounds.** Each round could still break items that had
  passed, and each would cost a full draft's output.
- **Rewrite each failing item in its own call.** More calls for the same work; one call per round
  sees all the failing items and keeps them consistent with each other.
- **Recheck the whole draft after each round.** Rejudging frozen items costs input and can only
  turn a passed item into a failed one by the judge's own variance, not by any change.
- **Write a failing title, summary or blurb again from the facts.** It would put the sources'
  wording back in front of the writer for the very fields that copied it; the kept story paragraphs
  have already passed the copying checks.

## Amendment 2026-12-01: the opening paragraph written again

The owner's brief of 2026-12-01 asked two things of this decision:
- write a first story paragraph that still fails after repair again, as the title, summary and
  blurb are, checked like the rest, instead of falling back;
- consider a cheap fix for repairs whose synonym swaps made a repaired item fail the fact check.

- **A first paragraph still failing after the rounds is written again once** (`rewriteLead`), by a
  `derive` call of its own (`buildLeadPrompt`, `leadSchema`), before the derived fields. It runs
  only when nothing but it and the derivable fields ends the run. It is checked once more like any
  rewritten item; still failing, the run falls back as before.
- **Its input is the facts it cited, as their statements give them, and the kept later
  paragraphs.** It never sees the sources' sentences, unlike a repair round. Unlike the derived
  fields it must cite facts, so it gets its facts, and its answer keeps only their ids. Its prompt
  names the code check's 12-word run against statements. Without that line, the first measured
  version reused our statements' wording and the code check ended 9 runs on it.
- The agent's placement, owner-confirmed 2026-12-01 (second amendment below): **it covers a
  paragraph failing for any reason**, a fact or a key claim included. Its input is the facts' own statements, so a claim the facts do not make has nothing to
  stand on. A failed or unparseable answer leaves the draft as it was, with no `technical`
  fallback, since this step is a second chance and not part of the run's path.
- **Measured** on 180 paired story-draws (`.context/eval-baselines.md`, "The article's judge and
  the opening paragraph, 2026-12-01"): it kept 11 runs that fell back without it, 7 on the tuned
  half and 4 on the held-out half. Most were a date taken from a source's publication day, or a
  lead stating more than its facts. The rewritten leads often leave out the date.
- **Not kept: a repair rule to keep a fact's own words** for its group, place or scope, its
  qualifiers and its dates. Repairs then repeated our statements, and the code check's statement
  runs ended 7 runs, against none without it.

Rule: an opening paragraph gets one more try from its own facts before the run falls back.

## Amendment 2026-12-01 (second): a summary or blurb failing on a fact is written again too

The owner's decision of 2026-12-01, after the measurement above:

- **A summary or blurb still failing after the repair rounds, for any reason**, a fact or a key
  claim included, is written again once from the kept, checked story paragraphs (the `derive`
  step, unchanged), then checked once more like every rewritten item; still failing, the run falls
  back as before (`derivableLabels`, `researchRepair.ts`). This replaces, for these two fields, the
  rule above that one failing on a fact is never written again: the kept paragraphs have passed
  the fact check, so a field written from them alone can state only what they state.
- **A title failing on a fact is still never written again.** The owner's decision names the
  summary and blurb; a title keeps the first decision's copying-only rule.
- **The opening paragraph's rewrite for any failure reason** (the first amendment's placement) is
  part of the same owner-approved direction: owner-confirmed 2026-12-01.
- **Measured** on the same 60 stories in 3 paired draws each (`.context/eval-baselines.md`, "A
  summary or blurb written again on a fact, 2026-12-01"): it kept 2 of the 15 runs that fell
  back on a summary or blurb and lost none, writing-step fallbacks 24 → 22 of 165. The other 13
  were written again and failed the recheck, about half on a claim beyond the facts (the field is
  judged against every fact, and the kept paragraphs' claims can still be joined into one they do
  not make) and half on following a source's order or a fact's wording.

Rule: a failing summary or blurb gets one more try from the kept story before the run falls back.
