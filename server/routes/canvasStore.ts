import { Router, Request, Response } from 'express';
import type { PrismaClient } from '@prisma/client';
import { route } from '../utils/routeHandler.js';
import { sceneIdWhere } from './topicCrud.js';
import { convertSceneToDocState, convertDocStateToCanvasScene } from '../../src/core/canvasBlocks/sceneDocConverter.js';
import { isEmptyPageBody, isPageBodyShape, type PageBody } from '../../src/core/canvasBlocks/pageBody.js';
import { commitScene } from '../utils/commitScene.js';
import { stableStringify } from '../../src/core/shared/stableJson.js';
import { checkpointManualEdit } from './sceneHistoryManager.js';
import { sceneBlocks, withoutBlockMirror } from '../../src/core/canvasBlocks/sceneBlocks.js';

export const canvasStoreRouter = Router();

function sceneVersion(scene: Record<string, unknown>): number {
  return typeof scene.version === 'number' ? scene.version : 0;
}

// A page body counts as content for the empty-document guard, so a body-only scene is not mistaken for an empty one.
function sceneBlockCount(scene: Record<string, unknown>): number {
  const pages = Array.isArray(scene.pages) ? (scene.pages as Array<{ body?: unknown }>) : [];
  const bodies = pages.filter((page) => !isEmptyPageBody(page.body as PageBody | undefined)).length;
  return sceneBlocks(scene).length + bodies;
}

function docObjectCount(doc: Record<string, unknown>): number {
  const objects = doc.objects;
  const objectCount = !objects || typeof objects !== 'object' ? 0
    : Array.isArray(objects) ? objects.length : Object.keys(objects).length;
  const pages = Array.isArray(doc.pages) ? (doc.pages as Array<{ body?: PageBody }>) : [];
  return objectCount + pages.filter((page) => !isEmptyPageBody(page.body)).length;
}

// Rejects a malformed page body before it reaches the stored scene, where it would be silently dropped on load.
function invalidPageBody(doc: Record<string, unknown>): string | null {
  const pages = Array.isArray(doc.pages) ? (doc.pages as Array<{ id?: unknown; body?: unknown }>) : [];
  for (const page of pages) {
    if (page.body !== undefined && !isPageBodyShape(page.body)) {
      return `Page "${String(page.id)}" has a body that is not a TipTap document`;
    }
  }
  return null;
}

function docRequestError(doc: unknown): string | null {
  if (!doc || typeof doc !== 'object') return 'doc must be an object';
  return invalidPageBody(doc as Record<string, unknown>);
}

// The editor may only overwrite the scene it actually loaded; anything else would silently discard newer (AI) content.
function editorSaveConflict(scene: Record<string, unknown>, doc: Record<string, unknown>, baseVersion: unknown): string | null {
  if (typeof baseVersion === 'number' && baseVersion !== sceneVersion(scene)) {
    return `Conflict: the scene changed since it was loaded (editor had version ${baseVersion}, server has ${sceneVersion(scene)}). Reload the scene.`;
  }
  // With a matching baseVersion an empty document is a deliberate clear; without one it is most likely a never-loaded editor.
  if (baseVersion === undefined && docObjectCount(doc) === 0 && sceneBlockCount(scene) > 0) {
    return 'Refusing to replace a non-empty scene with an empty document. Reload the scene.';
  }
  return null;
}

// The scene's content, without the bookkeeping fields every conversion bumps. An old file's flat copy of a paged
// scene's blocks is not content either, so opening such a lecture does not count as a change.
function sceneContent(scene: Record<string, unknown>): string {
  return stableStringify({ ...withoutBlockMirror(scene), version: null, updatedAt: null });
}

function requestError(key: unknown, doc: unknown): string | null {
  if (typeof key !== 'string' || !key) return 'key must be a non-empty string';
  return docRequestError(doc);
}

// The lecture's stored scene, or null when the key names no lecture (the scene is the only copy, so there is nothing else).
async function findScene(prisma: PrismaClient, key: string) {
  const topic = await prisma.topic.findFirst({ where: sceneIdWhere(key) });
  if (!topic) return null;
  const scene = topic.scene && typeof topic.scene === 'object' ? (topic.scene as Record<string, unknown>) : {};
  return { topic, scene };
}

export async function handleSave(req: Request, res: Response): Promise<void> {
  const prisma: PrismaClient = req.prisma;
  const { key, doc, baseVersion } = req.body;
  const error = requestError(key, doc);
  if (error) return void res.status(400).json({ error });

  const found = await findScene(prisma, key);
  if (!found) return void res.status(404).json({ error: `No lecture found for key '${key}'` });
  const { topic, scene: existingScene } = found;
  const conflict = editorSaveConflict(existingScene, doc, baseVersion);
  if (conflict) return void res.status(409).json({ error: conflict, currentVersion: sceneVersion(existingScene) });

  const normalizedDoc = Array.isArray(doc.objects) ? { ...doc, objects: {} } : doc;
  const updatedScene = convertDocStateToCanvasScene(normalizedDoc, existingScene);
  // A save that changes nothing (e.g. an editor that only opened the lecture) writes no scene and no data/ file.
  if (sceneContent(updatedScene) === sceneContent(existingScene)) {
    return void res.json({ success: true, version: sceneVersion(existingScene), unchanged: true });
  }
  await checkpointManualEdit(prisma, topic);
  await commitScene(prisma, topic, updatedScene, 'editor');
  res.json({ success: true, version: sceneVersion(updatedScene) });
}

export async function handleLoad(req: Request, res: Response): Promise<void> {
  const key = req.query.key;
  if (typeof key !== 'string' || !key) {
    return void res.status(400).json({ error: 'key query parameter must be a non-empty string' });
  }
  const found = await findScene(req.prisma as PrismaClient, key);
  if (!found?.topic.scene) return void res.status(404).json({ error: `No scene found for key '${key}'` });
  res.json({ doc: convertSceneToDocState(found.scene), version: sceneVersion(found.scene) });
}

canvasStoreRouter.post('/canvas-store/save', route(handleSave));
canvasStoreRouter.get('/canvas-store/load', route(handleLoad));
