-- The summary of a researched story's outside sources that listings show (services/storySources.ts,
-- .context/public-website.md, "Sources on story cards"). Additive; written by hand (no
-- `story_embeddings_embedding_idx` drop to remove). Stories researched before it get the summary from
-- `npm run migration:backfill-source-summary --prefix server`, which reads each stored version; every
-- research write after this one writes it beside `research`.
ALTER TABLE "stories" ADD COLUMN "source_summary" JSONB;
