import type { PrismaClient, SceneHistory, Topic } from '@prisma/client';
import { convertDocStateToCanvasScene, convertSceneToDocState, type ConvertedDocState } from '../../src/core/canvasBlocks/sceneDocConverter.js';
import { stableStringify } from '../../src/core/shared/stableJson.js';
import { isRecord } from '../../src/core/shared/valueHelpers.js';
import { snapshotScene } from '../routes/sceneHistoryManager.js';
import { commitScene } from './commitScene.js';

// scene_history rows the drop-canvas_store_docs migration filled with the editor's cached doc of a lecture.
export const LEGACY_CACHE_SOURCE = 'cache';

type SceneRecord = Record<string, unknown>;

// The scene's content, without the bookkeeping fields every conversion bumps.
function sceneContent(scene: SceneRecord): string {
  return stableStringify({ ...scene, version: null, updatedAt: null });
}

// Writes the cached doc as the lecture's scene when it holds more than the scene (an arrow, a formula, a colour the
// scene lost before it could store them). The scene it replaces is kept as a version, so the step can be undone.
async function applyCachedDoc(prisma: PrismaClient, row: SceneHistory & { topic: Topic }): Promise<boolean> {
  if (!isRecord(row.editorDoc)) return false;
  const current = isRecord(row.topic.scene) ? row.topic.scene : {};
  // Most cached docs are just the scene as the editor loaded it; rewriting those would only churn the data/ files.
  if (stableStringify(convertSceneToDocState(current)) === stableStringify(row.editorDoc)) return false;
  const scene = convertDocStateToCanvasScene(row.editorDoc as unknown as ConvertedDocState, current);
  if (sceneContent(scene) === sceneContent(current)) return false;
  await snapshotScene(prisma, row.topic, 'restore');
  await commitScene(prisma, row.topic, { ...scene, updatedAt: new Date().toISOString() }, 'history');
  return true;
}

/**
 * Runs once after the update that dropped the editor cache: every cached doc the migration kept becomes its lecture's
 * scene where it differs, then its row is removed. Returns how many lectures changed.
 */
export async function applyLegacyEditorDocs(prisma: PrismaClient): Promise<number> {
  const rows = await prisma.sceneHistory.findMany({ where: { source: LEGACY_CACHE_SOURCE }, include: { topic: true }, orderBy: { id: 'asc' } });
  let changed = 0;
  for (const row of rows) {
    if (await applyCachedDoc(prisma, row)) changed += 1;
    await prisma.sceneHistory.delete({ where: { id: row.id } });
  }
  return changed;
}
