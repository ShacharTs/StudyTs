// Earlier versions of a lecture's canvas: list them, read one for a preview, and restore one. A restore is a normal
// scene write (version bumped, data/ file synced) that first keeps the current state as a version of its own.
import { Router, type Request, type Response } from 'express';
import type { PrismaClient, SceneHistory, Topic } from '@prisma/client';
import { route } from '../utils/routeHandler.js';
import { commitScene } from '../utils/commitScene.js';
import { sceneIdWhere } from './topicCrud.js';
import { snapshotScene } from './sceneHistoryManager.js';
import { LEGACY_CACHE_SOURCE } from '../utils/legacyEditorDocs.js';
import { convertSceneToDocState, convertDocStateToCanvasScene, type ConvertedDocState } from '../../src/core/canvasBlocks/sceneDocConverter.js';
import { sceneBlocks } from '../../src/core/canvasBlocks/sceneBlocks.js';

export const sceneHistoryRouter = Router();

type SceneRecord = Record<string, unknown>;

function sceneVersion(scene: unknown): number {
  const version = (scene as { version?: unknown } | null)?.version;
  return typeof version === 'number' ? version : 0;
}

function pagesOf(scene: unknown): SceneRecord[] {
  const pages = (scene as { pages?: unknown } | null)?.pages;
  return Array.isArray(pages) ? (pages as SceneRecord[]) : [];
}

// Pages and objects, shown in the list so versions can be told apart before opening one.
function sceneStats(scene: unknown): { pages: number; objects: number } {
  const pages = pagesOf(scene);
  return { pages: Math.max(pages.length, 1), objects: sceneBlocks(scene as Record<string, unknown> | null).length };
}

function summary(entry: SceneHistory) {
  return { id: entry.id, createdAt: entry.createdAt.toISOString(), source: entry.source, ...sceneStats(entry.scene) };
}

// The document the editor shows for a version. Versions kept before stage 6 may hold the editor's own copy, which has
// what their scene lost (arrows, formulas…); newer versions have only the scene, which holds all of it.
function docOf(entry: SceneHistory): unknown {
  return entry.editorDoc ?? convertSceneToDocState(entry.scene as SceneRecord);
}

// The scene a restore writes: an old version's editor copy is turned into a scene, so nothing it held is lost.
function sceneOf(entry: SceneHistory): SceneRecord {
  const scene = entry.scene as SceneRecord;
  return entry.editorDoc ? convertDocStateToCanvasScene(entry.editorDoc as unknown as ConvertedDocState, scene) : scene;
}

async function findTopic(req: Request, res: Response): Promise<Topic | null> {
  const sceneId = req.query.sceneId ?? req.body?.sceneId;
  if (typeof sceneId !== 'string' || !sceneId) {
    res.status(400).json({ error: 'sceneId must be a non-empty string' });
    return null;
  }
  const topic = await (req.prisma as PrismaClient).topic.findFirst({ where: sceneIdWhere(sceneId) });
  if (!topic) res.status(404).json({ error: `No topic found with scene id '${sceneId}'` });
  return topic;
}

async function findEntry(req: Request, res: Response, topic: Topic): Promise<SceneHistory | null> {
  const id = Number(req.params.historyId);
  const entry = Number.isInteger(id) ? await (req.prisma as PrismaClient).sceneHistory.findUnique({ where: { id } }) : null;
  if (entry?.topicId === topic.id) return entry;
  res.status(404).json({ error: `No earlier version ${req.params.historyId} for this lecture` });
  return null;
}

async function handleList(req: Request, res: Response): Promise<void> {
  const topic = await findTopic(req, res);
  if (!topic) return;
  const entries = await (req.prisma as PrismaClient).sceneHistory.findMany({ where: { topicId: topic.id, NOT: { source: LEGACY_CACHE_SOURCE } }, orderBy: { id: 'desc' } });
  res.json({ versions: entries.map(summary) });
}

async function handleRead(req: Request, res: Response): Promise<void> {
  const topic = await findTopic(req, res);
  const entry = topic && (await findEntry(req, res, topic));
  if (!entry) return;
  res.json({ ...summary(entry), doc: docOf(entry) });
}

// The restored scene goes out one version past the current one, so an editor holding the old version reloads
// instead of saving over it, and the data/ import (which keeps the higher version) cannot undo the restore.
async function handleRestore(req: Request, res: Response): Promise<void> {
  const prisma = req.prisma as PrismaClient;
  const topic = await findTopic(req, res);
  const entry = topic && (await findEntry(req, res, topic));
  if (!topic || !entry) return;

  await snapshotScene(prisma, topic, 'restore');
  const version = sceneVersion(topic.scene) + 1;
  const scene = { ...sceneOf(entry), version, updatedAt: new Date().toISOString() };
  await commitScene(prisma, topic, scene, 'history');
  res.json({ success: true, version, restoredId: entry.id });
}

sceneHistoryRouter.get('/canvas-editor/history', route(handleList));
sceneHistoryRouter.get('/canvas-editor/history/:historyId', route(handleRead));
sceneHistoryRouter.post('/canvas-editor/history/:historyId/restore', route(handleRestore));
