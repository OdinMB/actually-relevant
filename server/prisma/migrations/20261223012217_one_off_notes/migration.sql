-- One-off notes (.context/newsletter-podcast.md, "One-off notes"): a person's short note for the
-- next issue or episode of up to four places (the full and the Actually Uplifting newsletter, the
-- main and the Actually Uplifting podcast), one placement row per place. A placement waits while it
-- links nothing, is taken by the issue or episode it links, and is used for good once that one is
-- published (`used_at`). Deleting a draft issue or episode returns its note to waiting (SET NULL).
-- Additive: nothing is dropped. Written in the shape db:migrate:create gives, without its
-- `DROP INDEX "story_embeddings_embedding_idx"`; the CHECK added by hand.

-- CreateEnum
CREATE TYPE "OneOffNoteTarget" AS ENUM ('newsletter_full', 'newsletter_uplifting', 'podcast_full', 'podcast_uplifting');

-- CreateTable
CREATE TABLE "one_off_notes" (
    "id" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "signed_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "one_off_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "one_off_note_placements" (
    "id" TEXT NOT NULL,
    "note_id" TEXT NOT NULL,
    "target" "OneOffNoteTarget" NOT NULL,
    "newsletter_id" TEXT,
    "podcast_id" TEXT,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "one_off_note_placements_pkey" PRIMARY KEY ("id")
);

-- A newsletter place links only an issue, a podcast place only an episode
ALTER TABLE "one_off_note_placements" ADD CONSTRAINT "one_off_note_placements_link_matches_target" CHECK (
    ("target" IN ('newsletter_full', 'newsletter_uplifting') AND "podcast_id" IS NULL)
    OR ("target" IN ('podcast_full', 'podcast_uplifting') AND "newsletter_id" IS NULL)
);

-- CreateIndex
CREATE UNIQUE INDEX "one_off_note_placements_newsletter_id_key" ON "one_off_note_placements"("newsletter_id");

-- CreateIndex
CREATE UNIQUE INDEX "one_off_note_placements_podcast_id_key" ON "one_off_note_placements"("podcast_id");

-- CreateIndex
CREATE UNIQUE INDEX "one_off_note_placements_note_id_target_key" ON "one_off_note_placements"("note_id", "target");

-- AddForeignKey
ALTER TABLE "one_off_note_placements" ADD CONSTRAINT "one_off_note_placements_note_id_fkey" FOREIGN KEY ("note_id") REFERENCES "one_off_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "one_off_note_placements" ADD CONSTRAINT "one_off_note_placements_newsletter_id_fkey" FOREIGN KEY ("newsletter_id") REFERENCES "newsletters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "one_off_note_placements" ADD CONSTRAINT "one_off_note_placements_podcast_id_fkey" FOREIGN KEY ("podcast_id") REFERENCES "podcasts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
