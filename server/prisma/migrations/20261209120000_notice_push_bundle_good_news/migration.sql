-- Owner push in line with the add-ntfy skill (.context/admin-notices.md, "Push"): a per-kind
-- delivery switch (now, or the week's one digest), the weekly digest's ledger, the good-news
-- thresholds each kind reached, and the Monday job that publishes the digest of each ended week, on
-- from the deploy, and the old page's unchosen priorities reset to the new defaults. Nothing is
-- dropped. Written in the shape db:migrate:create gives, without its
-- `DROP INDEX "story_embeddings_embedding_idx"`; the CHECK and the job row added by hand.

-- AlterTable
ALTER TABLE "notice_push_settings" ADD COLUMN     "delivery" TEXT;

-- One by one, or in the week's digest; null is the kind's default
ALTER TABLE "notice_push_settings" ADD CONSTRAINT "notice_push_settings_delivery_check" CHECK ("delivery" IN ('now', 'bundled'));

-- CreateTable
CREATE TABLE "notice_push_weeks" (
    "week" DATE NOT NULL,
    "bundle" JSONB NOT NULL DEFAULT '{}',
    "priority" INTEGER NOT NULL DEFAULT 0,
    "published_at" TIMESTAMP(6),

    CONSTRAINT "notice_push_weeks_pkey" PRIMARY KEY ("week")
);

-- CreateTable
CREATE TABLE "notice_push_milestones" (
    "kind" TEXT NOT NULL,
    "reached" INTEGER NOT NULL,
    "reached_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notice_push_milestones_pkey" PRIMARY KEY ("kind","reached")
);

-- Overrides from the old settings page, which saved the priority it showed with every on/off toggle:
-- a row still at its kind's old default (ADR-0089: critical 5, warning 4, info 3; reader_feedback 3,
-- newsletter_signup 2) was never a chosen priority, so it takes the kind's new default
-- (lib/noticeKinds.ts) and keeps its on/off. Any other priority was chosen and stays, but 5 becomes 4:
-- nothing pushes at 5 on this side project. Run in this order; noticePush.db.test.ts runs these.
UPDATE "notice_push_settings" SET "priority" = 3 WHERE "priority" = 5 AND "kind" IN ('scheduler_start_failed', 'process_crash', 'plunk_complaint');

UPDATE "notice_push_settings" SET "priority" = 2 WHERE "priority" = 4 AND "kind" IN ('job_failed', 'job_interrupted', 'spend_warning', 'step_failing', 'overview_frozen', 'research_update_failed', 'newsletter_not_sent', 'newsletter_no_stories', 'podcast_missed_week', 'podcast_config_incomplete', 'signup_cap', 'signup_queue_stalled', 'signup_queue_expired', 'signup_queue_refused', 'signup_returning_check_failed', 'signup_confirm_plunk_failed', 'edition_switch_link_broken', 'plunk_bounce');

UPDATE "notice_push_settings" SET "priority" = 1 WHERE "priority" = 4 AND "kind" IN ('scheduler_recovered');

UPDATE "notice_push_settings" SET "priority" = 2 WHERE "priority" = 3 AND "kind" IN ('chain_review_waiting', 'podcast_ready', 'podcast_waiting');

UPDATE "notice_push_settings" SET "priority" = 1 WHERE "priority" = 3 AND "kind" IN ('cleanup_result', 'overview_recentered', 'newsletter_sent', 'newsletter_already_sent', 'newsletter_uplifting_no_stories', 'podcast_published', 'podcast_short_week', 'reader_feedback');

UPDATE "notice_push_settings" SET "priority" = 1 WHERE "priority" = 2 AND "kind" IN ('newsletter_signup');

UPDATE "notice_push_settings" SET "priority" = 4 WHERE "priority" = 5;

-- The weekly digest's publish (services/noticePushDigest.ts), Monday 08:00 on Berlin's clock
-- (jobs/jobTimeZones.ts), seeded enabled
INSERT INTO "job_runs" ("id", "job_name", "enabled", "cron_expression", "created_at", "updated_at")
VALUES (gen_random_uuid(), 'publish_push_digest', true, '0 8 * * 1', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;
