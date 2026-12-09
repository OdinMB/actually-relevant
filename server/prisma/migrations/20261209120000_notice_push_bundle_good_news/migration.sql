-- Owner push in line with the add-ntfy skill (.context/admin-notices.md, "Push"): a per-kind
-- delivery switch (now, or the day's one bundle), the day's bundle on the push day ledger, the
-- good-news thresholds each kind reached, and the hourly job that publishes the bundle, on from the
-- deploy. Nothing is dropped or rewritten. Written in the shape db:migrate:create gives, without its
-- `DROP INDEX "story_embeddings_embedding_idx"`; the CHECK and the job row added by hand.

-- AlterTable
ALTER TABLE "notice_push_settings" ADD COLUMN     "delivery" TEXT;

-- One by one, or in the day's bundle; null is the kind's default
ALTER TABLE "notice_push_settings" ADD CONSTRAINT "notice_push_settings_delivery_check" CHECK ("delivery" IN ('now', 'bundled'));

-- AlterTable
ALTER TABLE "notice_push_days" ADD COLUMN     "bundle" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "bundle_changed_at" TIMESTAMP(6),
ADD COLUMN     "bundle_priority" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "bundle_published_at" TIMESTAMP(6);

-- CreateTable
CREATE TABLE "notice_push_milestones" (
    "kind" TEXT NOT NULL,
    "reached" INTEGER NOT NULL,
    "reached_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notice_push_milestones_pkey" PRIMARY KEY ("kind","reached")
);

-- The hourly bundle publish (services/noticePushBundle.ts), seeded enabled
INSERT INTO "job_runs" ("id", "job_name", "enabled", "cron_expression", "created_at", "updated_at")
VALUES (gen_random_uuid(), 'publish_push_bundle', true, '50 * * * *', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;
