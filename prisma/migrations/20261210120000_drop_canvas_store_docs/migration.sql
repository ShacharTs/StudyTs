-- The editor no longer keeps its own copy of a lecture: it loads topics.scene, which now holds everything.
-- Before the table goes, each cached doc is kept as a scene_history row (source "cache") of the lecture it belongs to.
-- On the next start the server turns it into the lecture's scene when it holds more than the scene does
-- (server/utils/legacyEditorDocs.ts), so nothing that lived only in the cache is lost.
INSERT INTO "scene_history" ("topic_id", "scene", "editor_doc", "source", "created_at")
SELECT
    (SELECT MIN(t."id") FROM "topics" t WHERE t."topic_id" = c."key" OR json_extract(t."scene", '$.id') = c."key"),
    COALESCE((SELECT t."scene" FROM "topics" t WHERE t."id" = (SELECT MIN(t2."id") FROM "topics" t2 WHERE t2."topic_id" = c."key" OR json_extract(t2."scene", '$.id') = c."key")), '{}'),
    c."doc",
    'cache',
    strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')
FROM "canvas_store_docs" c
WHERE EXISTS (SELECT 1 FROM "topics" t WHERE t."topic_id" = c."key" OR json_extract(t."scene", '$.id') = c."key");

-- DropTable
DROP TABLE "canvas_store_docs";
