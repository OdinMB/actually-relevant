-- CreateEnum
CREATE TYPE "GlossaryEntryStatus" AS ENUM ('active', 'too_few', 'retired', 'removed');

-- CreateEnum
CREATE TYPE "GlossaryVerdict" AS ENUM ('helps', 'passing', 'wrong_sense');

-- CreateTable
CREATE TABLE "glossary_story_terms" (
    "story_id" TEXT NOT NULL,
    "terms" JSONB NOT NULL DEFAULT '[]',
    "keys" JSONB NOT NULL DEFAULT '[]',
    "model" TEXT NOT NULL,
    "named_at" TIMESTAMP(3) NOT NULL,
    "placed_at" TIMESTAMP(3),

    CONSTRAINT "glossary_story_terms_pkey" PRIMARY KEY ("story_id")
);

-- CreateTable
CREATE TABLE "glossary_terms" (
    "id" TEXT NOT NULL,
    "headword" TEXT NOT NULL,
    "household" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "glossary_terms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "glossary_keys" (
    "key" TEXT NOT NULL,
    "term_id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "glossary_keys_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "glossary_entries" (
    "id" TEXT NOT NULL,
    "term_id" TEXT NOT NULL,
    "slug" TEXT,
    "headword" TEXT NOT NULL,
    "aliases" JSONB NOT NULL DEFAULT '[]',
    "sentences" JSONB NOT NULL DEFAULT '[]',
    "sources" JSONB NOT NULL DEFAULT '[]',
    "record" JSONB NOT NULL DEFAULT '{}',
    "status" "GlossaryEntryStatus" NOT NULL,
    "writer_model" TEXT NOT NULL,
    "check_model" TEXT NOT NULL,
    "prompt_version" TEXT NOT NULL,
    "cost_usd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "checked_at" TIMESTAMP(3) NOT NULL,
    "retired_at" TIMESTAMP(3),
    "removed_at" TIMESTAMP(3),
    "removed_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "glossary_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "glossary_matches" (
    "id" TEXT NOT NULL,
    "entry_id" TEXT NOT NULL,
    "story_id" TEXT NOT NULL,
    "verdict" "GlossaryVerdict" NOT NULL,
    "via" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "judged_at" TIMESTAMP(3) NOT NULL,
    "removed_at" TIMESTAMP(3),
    "removed_by" TEXT,

    CONSTRAINT "glossary_matches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "glossary_story_terms_placed_at_idx" ON "glossary_story_terms"("placed_at");

-- CreateIndex
CREATE INDEX "glossary_keys_term_id_idx" ON "glossary_keys"("term_id");

-- CreateIndex
CREATE UNIQUE INDEX "glossary_entries_term_id_key" ON "glossary_entries"("term_id");

-- CreateIndex
CREATE UNIQUE INDEX "glossary_entries_slug_key" ON "glossary_entries"("slug");

-- CreateIndex
CREATE INDEX "glossary_entries_status_idx" ON "glossary_entries"("status");

-- CreateIndex
CREATE INDEX "glossary_matches_story_id_idx" ON "glossary_matches"("story_id");

-- CreateIndex
CREATE UNIQUE INDEX "glossary_matches_entry_id_story_id_key" ON "glossary_matches"("entry_id", "story_id");

-- AddForeignKey
ALTER TABLE "glossary_story_terms" ADD CONSTRAINT "glossary_story_terms_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "stories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "glossary_keys" ADD CONSTRAINT "glossary_keys_term_id_fkey" FOREIGN KEY ("term_id") REFERENCES "glossary_terms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "glossary_entries" ADD CONSTRAINT "glossary_entries_term_id_fkey" FOREIGN KEY ("term_id") REFERENCES "glossary_terms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "glossary_matches" ADD CONSTRAINT "glossary_matches_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "glossary_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "glossary_matches" ADD CONSTRAINT "glossary_matches_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "stories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The step, disabled (the owner enables it on the Jobs page), and its warning level
INSERT INTO "job_runs" ("id", "job_name", "enabled", "cron_expression", "created_at", "updated_at")
VALUES (gen_random_uuid(), 'build_glossary', false, '30 1 * * *', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;

INSERT INTO "spend_warnings" ("scope", "level_usd") VALUES ('build_glossary', 10)
ON CONFLICT DO NOTHING;
