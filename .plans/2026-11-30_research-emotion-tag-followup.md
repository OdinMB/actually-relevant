# Follow-up: research never decides a story's emotion tag

No plan file: the caller's task description (the owner's decision of 2026-11-30) was the plan. One commit on `main`, not pushed. Decision record: ADR-0085.

## Controversial Decisions

- **The docs and ADR-0085 were written although the `ashoka-engineering` skills (`plan-decisions`, `adr`, `project-context`, `arch-overview`) were not loaded in this run.** The caller asked for them, and the repository's `CLAUDE.md` asks for `.context/` to change in the same change as behavior. They follow the repository's own formats: ADR-0083 and ADR-0084's frontmatter and sections, and the index line in `.context/decisions.md`. No `adr` report was produced, so whether a person has reviewed ADR-0085 is not checked by the skill (its deciders name the owner and the agent).
- **The fences (the caller asked for a judgment).**
  - The classifiers' rows lose their fence on the research snapshot (`sameSnapshot`): pre-assessment, Reclassify and the emotion-only tagging. That fence existed only to send their tag into the snapshot an apply or a revert would read. None of the fields they write is one an apply or a revert writes, so with the tag gone from the swap no race is left. Their rows now carry no `where` of their own (`updateFields` keeps the `updateMany` by id). A story deleted meanwhile is still skipped and logged.
  - **A re-assess keeps its fence** beside the status. It clears `research` and `pre_research`, so an apply or a revert during its model call would otherwise be undone unread. For an apply a research pass made, it would also leave the pass's article versions current on a single-source story.
- **Article versions still record the tag** (`article_versions.emotion_tag`), for the admin only. An update records its article's tag, else the version before's; `versionValues` never puts it on the story. The legacy import (`legacyPool.ts`) records the story's column tag for a legacy version, which is harmless.
- **`appliedDraftSchema` keeps `emotionTag` optional**: the draft still carries it and the run view shows it. Only the snapshot's schema dropped it, and zod drops the unknown key, so an old snapshot parses.
- **The migration's choices:**
  - It sets the column only from a snapshot tag that is one of the four enum values (`= ANY (enum_range(NULL::"EmotionTag")::text[])`), so an unexpected value cannot fail the cast and the deploy.
  - It strips the key only from object snapshots (`jsonb_typeof = 'object'`).
  - Like any raw SQL here, it leaves `updated_at` alone (Prisma's `@updatedAt` is client-side). The public caches catch up within their TTLs.
  - It runs before the new server starts, so no apply is in flight against it.
- **The run view's wording** is "Research's emotion: calm (recorded; the story keeps its own: uplifting)". It shows "…: none" when the story has no tag, and no tag at all when the view is not given the story. The prop was renamed `singleSourceEmotion` to `storyEmotion` in `ResearchRunView`, `ResearchDraftView`, `ResearchPassView` and `WhatChanged`.
- **Admin copy changed (not AI label copy):**
  - The apply dialog: "The story keeps its own rating and emotion tag."
  - The revert dialog: "Its rating and emotion tag stay as they are."
  - The bulk apply confirmation.
  - The 409 "Revert to single-source first: …" text, which no longer names the emotion tag.

## Decisions to Review

- **ADR-0085: Research never decides a story's emotion tag.** A story keeps the tag its single-source analysis or an editor gave it. Research's tag stays in the run, and the classifiers write the column on researched stories too. A migration gives the stories that research's apply had swapped their single-source tag back. Plan: none (the caller's task, the owner's decision of 2026-11-30). Review optional: the owner made the decision. The agent placed the fence split, the versions' recording and the migration's enum filter.

## DB Migrations

- `server/prisma/migrations/20261130120000_story_keeps_emotion_tag/migration.sql` contains two plain UPDATEs, with no DROP and no `-- reviewed-destructive` needed (`check:migrations` passes). It applies at the next deploy and on a local `predev`. **It changes public emotion tags at deploy**: every researched story whose tag research swapped gets its single-source tag back. The mood filter, the homepage's mood sections, the API, social posts made afterwards and the next Actually Uplifting picks all see the change. I did not apply it to any project database. I checked it on a throwaway local PostgreSQL 16 cluster against a 9-row fixture, then dropped the cluster: the first run updated 2 and 5 rows, a rerun updated 0 and 0.

## Implementation Issues

- **The PostgreSQL integration tests did not run.** This sandbox has no `TEST_DATABASE_URL`. pgvector cannot be installed here: apt over plain HTTP hangs behind the HTTPS-only proxy, and the server headers to build it are missing. So `npm run test:db` and the server's `npm run test:coverage` (unit plus DB) did not run. The changed and new DB tests are type-checked and linted but not executed:
  - `researchApply.db.test.ts`: it runs the migration's SQL over 7 cases, and an editor changes a researched story's tag, which then survives a revert.
  - `researchWrites.db.test.ts`.
  - `storyLifecycle.db.test.ts`: re-screen and reclassify write the column, and a re-assess keeps the tag.

  Run `npm run test:db --prefix server` and `npm run test:coverage --prefix server` before pushing.

## Suggested Follow-Up Work

- Research's write step still spends a few tokens tagging a story nothing applies. Dropping it is a prompt change and the owner's call; the owner asked for the prompt to stay for now.

## User Input Needed

- **Optional, before the deploy:** a researched story whose snapshot held a *null* tag keeps research's tag. The task's rule sets back only non-null tags. Once the migration has stripped the key, these stories can no longer be found. To find them first, a read-only query on production lists them: `SELECT id FROM stories WHERE jsonb_typeof(pre_research) = 'object' AND pre_research ? 'emotionTag' AND pre_research -> 'emotionTag' = 'null'::jsonb`. An emotion-only tagging run over them would then give them a single-source tag.

## Records to Refresh

- `.context/ai-transparency.md` was updated in place: rows 2, 13, 14 and 15. The changes:
  - The tag of a researched story is row 2's.
  - Research's tag is recorded only.
  - The tag is editable on a researched story.
  - A revert restores text only.

  No model, label, feature or destination changed, and this was no reassessment, so the "Last assessed" line is unchanged.

## Landing Queue

- Push `main` to `origin` with the commit named in the hand-off. The push deploys to production and applies the migration above, which changes public tags at once. It needs the owner's word, after `test:db` and the server's `test:coverage` pass on a machine with pgvector.
