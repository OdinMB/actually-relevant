---
id: ADR-0088
title: "The glossary is fully automatic, and its job's enabled flag is its one switch for writing and for readers"
status: accepted
date: 2026-12-03
deciders: ["Odin Mühlenbein", "claude-code (AI)"]
context-repo: OdinMB/actually-relevant
themes: [ai-risk, product]
tags: ["glossary", "automation", "ai-transparency", "switch"]
---

# ADR-0088 · The glossary is fully automatic, and its job's enabled flag is its one switch for writing and for readers

## Context

The glossary measurement of 2026-12-02 (`server/src/scripts/eval/glossary.ts`) showed that a small model can name the terms readers need explained, that entries written from one search hold up sentence by sentence against their sources, and that a strict per-story call keeps entries off stories they do not help. The owner decided the glossary runs with no person in the loop: nothing waits on an editor, who may remove an entry or a match afterwards.

## Decision

- **Fully automatic.** The `build_glossary` step names terms per story, groups synonyms, writes an entry once a term reaches 3 stories within 90 days (household names excluded), checks each sentence with research's fact check and code's copying check, drops failing sentences, and shows an entry only with at least 2 passing. Placement is a text lookup plus the story's named terms, then a strict "helps" call. Entries that rarely help are retired. An editor's removal is final for the automation.
- **One switch.** The job's enabled flag decides both whether the step writes and whether readers see any entry, as `link_overviews`' does for overviews. The job is seeded disabled; while it is off every public read answers as if no entry existed, and switching it off empties the caches that may hold one.
- **No current-status line.** An entry states what a term is, never where it stands; it links the ongoing story's timeline instead.
- **A `too_few` entry is final.** An entry with fewer than 2 passing sentences is never shown and never written again, so a term's cost is bounded at one attempt.

## Consequences

- AI-written text reaches readers with no review before publication once the owner enables the job; the label is a placeholder reusing the researched-story wording until he confirms it (`.context/ai-transparency.md`, row 19).
- A term whose sources are phrased so that most drafted sentences fail the copying check stays without an entry; changing that means deleting its `too_few` row or adding a retry rule.
- Reversal is cheap: disabling the job hides everything at once; the tables can be dropped by a later migration.
