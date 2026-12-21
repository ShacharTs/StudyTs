import type { PrismaClient, Prisma } from '@prisma/client';
import { syncTopicToFiles } from './fileSync.js';
import { cacheService } from '../cache/cacheService.js';
import { withoutBlockMirror } from '../../src/core/canvasBlocks/sceneBlocks.js';

export type SceneWriter = 'ai-ops' | 'editor' | 'undo' | 'import' | 'seed' | 'history';

/**
 * The one path every scene write takes: DB first, then the data/ file stays consistent with it.
 * The scene is the editor's only copy: the editor loads it through convertSceneToDocState.
 * A paged scene is stored with its blocks only in its pages (see sceneBlocks.ts).
 */
export async function commitScene(
  prisma: PrismaClient,
  topic: { id: number; topicId: string; scene: unknown },
  scene: Record<string, unknown>,
  writer: SceneWriter,
): Promise<void> {
  const stored = withoutBlockMirror(scene);
  await prisma.topic.update({ where: { id: topic.id }, data: { scene: stored as Prisma.InputJsonObject } });
  // GET /api/content caches a lecture for 2 minutes (keys content_<course>_<week>_<section>_<topicId>_<variant>);
  // drop it so the next read (the assistant's context, a reopened lecture) sees this write.
  await cacheService.deleteMatching((key) => key.startsWith('content_') && key.includes(`_${topic.topicId}_`));
  if (writer !== 'seed') await syncTopicToFiles(prisma, topic.id);
}
