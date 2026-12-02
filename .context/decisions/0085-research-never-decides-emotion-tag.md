---
id: ADR-0085
title: "Research never decides a story's emotion tag: a story keeps the tag its single-source analysis gave, and research's tag is recorded in the run only"
status: accepted
date: 2026-11-30
deciders: ["Odin Mühlenbein", "claude-code (AI)"]
context-repo: OdinMB/actually-relevant
themes: [ai-risk, product, data]
tags: ["story-research", "research-passes", "emotion-tag", "actually-uplifting", "migration"]
---

# ADR-0085 · Research never decides a story's emotion tag: a story keeps the tag its single-source analysis gave, and research's tag is recorded in the run only

## Context

On 2026-11-14 the owner decided that research's write step tags the story it writes with one of the
four emotion tags, in the same call, and that applying a run swaps that tag into the story's
`emotion_tag` column with the researched texts (`emotionTag` among `SWAPPED_FIELDS`). The
single-source tag went into the `pre_research` snapshot: a revert restored it, a re-assess took it
back from there, and pre-assessment, the bulk Reclassify and the emotion-only tagging wrote their tag
of a researched story into the snapshot, fenced on it, leaving the column to research's tag. The edit
form locked the Emotion select on a researched story. The rating had stayed out of the swap since
2026-11-12. That decision was recorded in `.context/story-research.md`, not in an ADR.

Measured on production data on 2026-11-30: research tagged none of about 95 researched stories
"uplifting", and turned every single-source uplifting story it was applied to into "calm". Its drafts
carry caveats (a Caveats part is required), and the tag rules call anything mixed "calm", so a
researched story is almost never uplifting under them. The tag picks the stories of the Actually
Uplifting newsletter and podcast, and feeds the mood filter, the homepage's mood sections, the social
posts' metadata line and the selection prompts. In week 48, 33 of the 71 published stories were
researched, none of them uplifting, and 1 of the 71 was uplifting: that week's Actually Uplifting
newsletter went out with one story.

## Decision

The owner decided on 2026-11-30: **research no longer decides a story's emotion tag.** A story keeps
the tag its single-source analysis gave (pre-assessment, Reclassify, the emotion-only tagging) or an
editor set, as it keeps its relevance rating (owner decision 2026-11-12).

- **No apply, revert, version or undo writes the tag.** `emotionTag` leaves `SWAPPED_FIELDS`, the
  snapshot's schema and `researchedValues` (`services/researchSwap.ts`). Research's write step still
  tags its draft, with its prompt and the tag definitions unchanged; the tag stays in the run
  (`result.draft.emotionTag`) for evaluation, as the draft's rating does, and the admin's run view
  shows it as "Research's emotion: calm (recorded; the story keeps its own: uplifting)". A research
  pass's version records its draft's tag in `article_versions.emotion_tag` and never puts it on the
  story (`versionValues` leaves it out).
- **The classifiers always write the column**, on a researched story as on any other
  (`runBatchClassification`); `classifiedTag` and `snapshotEmotionTag` are gone. A re-assess reads
  the story's own tag for its uplifting-headline `<TONE>` block and writes no tag.
- **The tag is editable on a researched story again**: the server's edit lock and the form's lock
  (`useResearchLock`) leave it out. The apply and revert dialogs and the bulk apply's confirmation say
  the story keeps its rating and emotion tag.
- **A snapshot stored with the key still parses**: its schema drops unknown keys, so a revert from it
  leaves the tag as it is.
- **A data migration gives the swapped stories their tag back**
  (`20261130120000_story_keeps_emotion_tag`, two plain UPDATEs): it sets `emotion_tag` from the
  snapshot's `emotionTag` wherever that is one of the four tags and differs from the column, then
  takes the key out of every snapshot.

The agent placed these, within the owner's decision:

- **Which writes keep a fence on the snapshot.** The classifiers' rows lose theirs (`sameSnapshot`):
  it existed only to send the tag into the snapshot an apply or a revert would read, and no field they
  write is one an apply or a revert writes. A re-assess keeps its fence beside the status: it clears
  `research` and `pre_research`, so an apply or a revert during its model call would otherwise be
  undone unread and, for an apply a research pass made, leave its article versions current on a
  single-source story.
- **Versions keep recording the tag** (the column stays, admin only), so the pass view can still
  compare research's judgment with the story's.
- **A snapshot whose `emotionTag` is null changes nothing in the migration** (as the owner's task
  said: only a non-null tag is set back).

## Amends

- **The owner decision of 2026-11-14** recorded in `.context/story-research.md` ("What a run does",
  "Applying a run"): its swap of the emotion tag. The write step's tagging stands, recorded only;
  everything else decided that day stands.

## Consequences

- **Public tags change at deploy.** The migration gives every researched story whose tag an apply
  swapped its single-source tag back, so stories research turned "calm" read "uplifting" again (others
  "frustrating" or "scary"): in the mood filter, the homepage's mood sections, the API and the next
  Actually Uplifting picks. Issues and episodes already sent keep what they had. The migration's
  UPDATEs leave `updated_at` alone, so the public caches catch up within their TTLs.
- Actually Uplifting's pool again holds every single-source uplifting story, researched or not.
- A researched story's tag judges its original article, not the researched text readers read, which
  may carry caveats the original did not. The rating already works this way.
- A researched story whose snapshot held no tag keeps research's tag until a classifier or an editor
  sets one.
- Research's write step keeps spending a few tokens on a tag nothing applies; the run's tag and the
  version's stay measurements for evaluation.

## Alternatives considered

- **Change the tag rules so a researched story with caveats can be uplifting:** changes the
  definitions every classifier shares and asks for a recalibration; the owner kept them as they are.
- **Keep the swap and have Actually Uplifting read the snapshot's tag:** two tags with different
  meanings on one story, and every other reader of the tag left on research's.
- **Drop the tag from research's write step:** loses the measurement that showed the problem, and the
  owner asked for the write prompt to stay as it is.
- **Fix forward only, with no migration:** leaves the stories already swapped on research's tag and
  out of Actually Uplifting.
