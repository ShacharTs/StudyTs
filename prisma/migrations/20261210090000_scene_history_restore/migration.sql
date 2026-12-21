-- AlterTable
ALTER TABLE "scene_history" ADD COLUMN "editor_doc" JSONB;
ALTER TABLE "scene_history" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'ai';
