-- Owner alerts pushed to phone and desktop through ntfy.sh (.context/admin-notices.md, "Push"):
-- when each notice last went out, the owner's per-kind overrides, and the pushes per UTC day.
-- Authored with db:migrate:create; its `DROP INDEX "story_embeddings_embedding_idx"` was removed,
-- and the priority CHECK added by hand.

-- AlterTable
ALTER TABLE "admin_notices" ADD COLUMN     "pushed_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "notice_push_settings" (
    "kind" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "priority" INTEGER NOT NULL,
    "updated_by_id" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notice_push_settings_pkey" PRIMARY KEY ("kind")
);

-- ntfy's priorities: 1 (min) to 5 (urgent)
ALTER TABLE "notice_push_settings" ADD CONSTRAINT "notice_push_settings_priority_check" CHECK ("priority" BETWEEN 1 AND 5);

-- CreateTable
CREATE TABLE "notice_push_days" (
    "day" DATE NOT NULL,
    "sent" INTEGER NOT NULL DEFAULT 0,
    "feedback_sent" INTEGER NOT NULL DEFAULT 0,
    "pause_sent" BOOLEAN NOT NULL DEFAULT false,
    "last_failure_at" TIMESTAMP(3),
    "last_failure" TEXT,

    CONSTRAINT "notice_push_days_pkey" PRIMARY KEY ("day")
);

-- AddForeignKey
ALTER TABLE "notice_push_settings" ADD CONSTRAINT "notice_push_settings_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
