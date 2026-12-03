-- A research pass's Background items on its article version (.context/research-passes.md, "Background")
-- AlterTable
ALTER TABLE "article_versions" ADD COLUMN     "background" JSONB;
