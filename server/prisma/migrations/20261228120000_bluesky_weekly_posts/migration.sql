-- The weekly Bluesky posts of newsletter issues and podcast episodes (.context/bluesky.md, "Weekly
-- posts"): one row per item, claimed before posting, and the job that posts them, seeded disabled so
-- the owner switches it on. Nothing is dropped. Written by hand in the shape db:migrate:create gives
-- (no database was at hand); the CHECKs and the job row added by hand.

-- CreateTable
CREATE TABLE "bluesky_weekly_posts" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "post_uri" TEXT,
    "post_cid" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "post_text" TEXT NOT NULL,
    "error" TEXT,
    "published_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bluesky_weekly_posts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bluesky_weekly_posts_post_uri_key" ON "bluesky_weekly_posts"("post_uri");

-- CreateIndex
CREATE UNIQUE INDEX "bluesky_weekly_posts_kind_item_id_key" ON "bluesky_weekly_posts"("kind", "item_id");

ALTER TABLE "bluesky_weekly_posts" ADD CONSTRAINT "bluesky_weekly_posts_kind_check" CHECK ("kind" IN ('newsletter', 'podcast'));

ALTER TABLE "bluesky_weekly_posts" ADD CONSTRAINT "bluesky_weekly_posts_status_check" CHECK ("status" IN ('draft', 'published', 'failed'));

-- Saturday 07:30 UTC, after the newsletter chain (04:00 UTC) and the podcast's 07:00 Berlin publish
-- (06:00 UTC in winter, 05:00 in summer); seeded disabled: it posts publicly
INSERT INTO "job_runs" ("id", "job_name", "enabled", "cron_expression", "created_at", "updated_at")
VALUES (gen_random_uuid(), 'bluesky_weekly_post', false, '30 7 * * 6', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;
