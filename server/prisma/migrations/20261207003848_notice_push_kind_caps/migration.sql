-- Push day ledger by kind (.context/admin-notices.md, "Push"): each day's pushes counted per notice
-- kind, which a kind with its own daily cap (reader feedback, newsletter signups) is held to.
-- Replaces "feedback_sent", whose count moves over here; the column stays, unused, for a later
-- deploy to drop (two-phase, .context/database-migrations.md), so this migration drops nothing.
-- Authored with db:migrate:create; its `DROP INDEX "story_embeddings_embedding_idx"` was removed,
-- and the backfill added by hand.

-- AlterTable
ALTER TABLE "notice_push_days" ADD COLUMN     "kind_sent" JSONB NOT NULL DEFAULT '{}';

-- Today's reader-feedback pushes keep counting against their cap after the deploy
UPDATE "notice_push_days" SET "kind_sent" = jsonb_build_object('reader_feedback', "feedback_sent") WHERE "feedback_sent" > 0;
