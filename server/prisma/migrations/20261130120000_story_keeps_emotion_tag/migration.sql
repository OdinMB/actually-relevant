-- Research no longer decides a story's emotion tag (owner decision 2026-11-30, ADR-0085): a story
-- keeps the tag its single-source analysis gave, as it keeps its own rating. While applies swapped
-- the tag (2026-11-14 to this change), the column held research's tag and the single-source tag lived
-- in the research snapshot, which pre-assessment, Reclassify and the emotion-only tagging kept up to
-- date. So the snapshot's tag is the latest single-source one: give it back to the column, then take
-- the key out of every snapshot, so no stale copy remains. This changes the public tag of published
-- researched stories at deploy, as intended. Written by hand (no schema change, no
-- `story_embeddings_embedding_idx` drop to remove).

-- 1. The snapshot's non-null single-source tag back on the story, where the column differs. Compared
-- as text, so a value no tag has (none is expected) is left alone instead of failing the cast
UPDATE "stories"
SET "emotion_tag" = ("pre_research" ->> 'emotionTag')::"EmotionTag"
WHERE "pre_research" ->> 'emotionTag' = ANY (enum_range(NULL::"EmotionTag")::text[])
  AND "emotion_tag"::text IS DISTINCT FROM "pre_research" ->> 'emotionTag';

-- 2. No snapshot keeps a tag: a revert no longer restores one
UPDATE "stories"
SET "pre_research" = "pre_research" - 'emotionTag'
WHERE jsonb_typeof("pre_research") = 'object'
  AND ("pre_research" -> 'emotionTag') IS NOT NULL;
