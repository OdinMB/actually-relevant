-- Eleven researched stories, published 2026-11-15 to 2026-12-27, show notes the writer model left
-- itself at the end of a paragraph ("[No inline IDs]", "[factIds omitted]", "[Actually no IDs in
-- prose—remove]"). Research now takes any square-bracketed span out of the written prose before its
-- checks (`withoutWriterNotes`, .context/story-research.md, "What a run does"); this takes the notes
-- already stored out of what readers are served (`stories.research`) and out of the article versions
-- a later research pass reads and rewrites (`article_versions.research` and `.draft`), so a pass
-- cannot carry them on. Each note is matched word for word, only in these stories (found by a scan
-- of every story published since research began, 2026-12-28), and nothing else in them changes.
-- The run records (`story_research_runs.result`, `research_passes`) keep them as history. Written by
-- hand (no schema change, no `story_embeddings_embedding_idx` drop to remove).

-- The JSON's text without the notes. None holds a quotation mark or a backslash, so the JSON stays
-- whole. One note ran on past its bracket ("[No bracket text] Actually plain. "): its words go with it.
CREATE FUNCTION pg_temp.without_writer_notes(doc jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT regexp_replace(
    regexp_replace(
      doc::text,
      ' \[No bracket text\] Actually plain\. ?',
      '',
      'g'
    ),
    ' \[(No fact IDs in text|Citations are provided separately\.|Fact citations are provided separately\.|Fact IDs are provided separately\.|factIds omitted|fact ids omitted|No citations in reader text\.|But bracket\? no fact IDs in text, no Markdown; should avoid artifacts|Actually no IDs in prose—remove|No inline ids|No inline IDs)\]',
    '',
    'g'
  )::jsonb
$$;

UPDATE "stories"
SET "research" = pg_temp.without_writer_notes("research")
WHERE "id" IN (
    '8e7770f8-c189-48de-9ba0-aca469499cad', -- zelensky-says-u-s-asked-about-donbas-exit-for-nato
    'cf6bb720-04e5-4647-8ccc-7c47b81f3545', -- brussels-puts-2027-ukraine-loan-plan-to-eu-member-states
    '14e7bf41-54a3-44f1-8586-7b645de7dd09', -- hormuz-crisis-reshapes-global-energy-markets
    'f178845f-606d-426c-9e35-432b9e394936', -- iea-forecasts-record-global-coal-demand-in-2026
    'd4b6993b-79dd-4a39-9bf3-a9f61fd9a5e7', -- china-tests-improvised-landing-route-off-fujian
    '1c5ea6c9-f7f4-4bcc-841c-5c77c3fc18fd', -- south-korea-expands-ai-and-research-funding-for-2027
    '108658df-693a-48ad-b4e6-a64f9b4350a5', -- trump-moves-to-repeal-limits-on-roads-in-national-forests
    'b4d622d5-9fe6-4c4c-ad6f-34b28ca330cf', -- india-and-canada-complete-talks-on-major-trade-pact
    '393b384a-f197-4dde-86b6-eb9894459a48', -- india-and-us-advance-trade-agreement-toward-500-billion-goal
    '437e7b4d-4e75-4201-92b0-e18a65d8b27b', -- korean-drugmakers-deepen-work-with-chinese-partners
    '11ef2de4-0876-49ca-9b50-c2aae1e50b33'  -- uk-charity-weighs-court-action-over-brownfield-exemption
  )
  AND "research" IS NOT NULL
  AND "research" IS DISTINCT FROM pg_temp.without_writer_notes("research");

UPDATE "article_versions"
SET "research" = pg_temp.without_writer_notes("research"),
    "draft" = CASE WHEN "draft" IS NULL THEN NULL ELSE pg_temp.without_writer_notes("draft") END
WHERE "story_id" IN (
    '8e7770f8-c189-48de-9ba0-aca469499cad',
    'cf6bb720-04e5-4647-8ccc-7c47b81f3545',
    '14e7bf41-54a3-44f1-8586-7b645de7dd09',
    'f178845f-606d-426c-9e35-432b9e394936',
    'd4b6993b-79dd-4a39-9bf3-a9f61fd9a5e7',
    '1c5ea6c9-f7f4-4bcc-841c-5c77c3fc18fd',
    '108658df-693a-48ad-b4e6-a64f9b4350a5',
    'b4d622d5-9fe6-4c4c-ad6f-34b28ca330cf',
    '393b384a-f197-4dde-86b6-eb9894459a48',
    '437e7b4d-4e75-4201-92b0-e18a65d8b27b',
    '11ef2de4-0876-49ca-9b50-c2aae1e50b33'
  )
  AND ("research" IS DISTINCT FROM pg_temp.without_writer_notes("research")
    OR ("draft" IS NOT NULL AND "draft" IS DISTINCT FROM pg_temp.without_writer_notes("draft")));

-- reviewed-destructive: drops only the session's own helper function defined above, no data
DROP FUNCTION pg_temp.without_writer_notes(jsonb);
