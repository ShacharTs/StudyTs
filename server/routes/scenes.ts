import { Router, Request, Response } from 'express';
import type { PrismaClient, Topic } from '@prisma/client';
import { commitScene } from '../utils/commitScene.js';
import { validateStoredScene } from '../../src/core/validation/blocks/validateStoredScene.js';
import type { ManualSceneOp, SceneNode } from '../../src/core/types/canvasScene.js';
import { snapshotScene } from './sceneHistoryManager.js';
import { sceneBlocks } from '../../src/core/canvasBlocks/sceneBlocks.js';
import { applySingleSceneOp, pruneDanglingConnectorsEverywhere, SceneMutationState } from './sceneOpsApplier.js';
import { route } from '../utils/routeHandler.js';
import { sceneIdWhere, topicOrIdWhere } from './topicCrud.js';
import { assetUploadRouter } from './assetUpload.js';

interface SceneSaveBody {
  ops?: unknown;
  nodes?: Record<string, SceneNode>;
  pages?: unknown;
  pageSize?: unknown;
  boundaryVisible?: unknown;
  margin?: unknown;
}

type SceneRecord = Record<string, unknown>;

export function resolvePagesForSave(
  opsRequested: boolean,
  reqBodyPages: unknown,
  scenePages: unknown
): Record<string, unknown>[] | undefined {
  if (!opsRequested && Array.isArray(reqBodyPages)) {
    return reqBodyPages as Record<string, unknown>[];
  }
  if (Array.isArray(scenePages)) {
    return scenePages.map((p: SceneRecord) => ({
      ...p,
      blocks: Array.isArray(p.blocks) ? (p.blocks as SceneRecord[]).map((b) => ({ ...b })) : [],
    }));
  }
  return undefined;
}

export function buildMutationState(scene: SceneRecord, reqBody: SceneSaveBody): SceneMutationState {
  const opsRequested = Array.isArray(reqBody.ops) && reqBody.ops.length > 0;
  const pages = resolvePagesForSave(opsRequested, reqBody.pages, scene.pages);
  // A paged scene keeps its blocks only in its pages; its old flat copy (files saved before that rule) is dropped here.
  const flat = pages && pages.length > 0 ? [] : sceneBlocks(scene);
  return {
    blocks: flat.map((b) => ({ ...b })),
    sceneNodes: { ...((scene.nodes as Record<string, SceneNode>) || {}), ...(reqBody.nodes || {}) },
    pages,
  };
}

export function applyOptionalSceneFields(
  scene: SceneRecord,
  reqBody: SceneSaveBody,
  mutationPages: Record<string, unknown>[] | undefined
): void {
  if (reqBody.pageSize !== undefined) scene.pageSize = reqBody.pageSize;
  if (reqBody.boundaryVisible !== undefined) scene.boundaryVisible = Boolean(reqBody.boundaryVisible);
  // Clamp defensively: the client already clamps the custom margin input to a
  // non-negative finite value (clampMarginMm in marginPresets.ts), but the
  // server is the actual trust boundary — a raw API call could send anything
  // (negative, NaN, a string, an object) into scene.margin otherwise.
  if (reqBody.margin !== undefined) {
    const margin = Number(reqBody.margin);
    scene.margin = Number.isFinite(margin) ? Math.max(0, margin) : 0;
  }
  if (mutationPages !== undefined || reqBody.pages !== undefined) {
    scene.pages = mutationPages ?? reqBody.pages;
  }
}

// A save request must name its scene.
function validateSaveRequest(req: Request): string | null {
  return typeof req.body?.sceneId === 'string' ? null : 'sceneId must be a string';
}

interface ConcurrencyMismatchResult {
  error: string;
  currentVersion?: number;
  expectedVersion?: number;
  currentUpdatedAt?: string | null;
  expectedUpdatedAt?: string;
}

function checkOptimisticConcurrency(
  scene: Record<string, unknown>,
  topic: { updatedAt?: Date | null },
  expectedVersion: number | undefined,
  expectedUpdatedAt: string | undefined
): ConcurrencyMismatchResult | null {
  return versionMismatch(scene, expectedVersion) ?? timestampMismatch(scene, topic, expectedUpdatedAt);
}

function currentUpdatedAt(scene: Record<string, unknown>, topic: { updatedAt?: Date | null }): string | null {
  return (typeof scene.updatedAt === 'string' ? scene.updatedAt : topic.updatedAt?.toISOString()) ?? null;
}

function versionMismatch(scene: Record<string, unknown>, expectedVersion: number | undefined): ConcurrencyMismatchResult | null {
  if (expectedVersion === undefined) return null;
  const currentVersion = typeof scene.version === 'number' ? scene.version : 0;
  if (currentVersion === expectedVersion) return null;
  return {
    error: `Conflict: scene version mismatch. Expected version ${expectedVersion}, but server has version ${currentVersion}.`,
    currentVersion,
    expectedVersion,
  };
}

function timestampMismatch(
  scene: Record<string, unknown>,
  topic: { updatedAt?: Date | null },
  expectedUpdatedAt: string | undefined
): ConcurrencyMismatchResult | null {
  if (expectedUpdatedAt === undefined) return null;
  const current = currentUpdatedAt(scene, topic);
  if (!current || current === expectedUpdatedAt) return null;
  return {
    error: `Conflict: scene timestamp mismatch. Expected updatedAt ${expectedUpdatedAt}, but server has ${current}.`,
    currentUpdatedAt: current,
    expectedUpdatedAt,
  };
}

export const scenesRouter = Router();
const MAX_OPS = 1000;

scenesRouter.use(assetUploadRouter);

function executeMutationOps(req: Request, mutationState: SceneMutationState): string | null {
  const { ops } = req.body;
  if (Array.isArray(ops) && ops.length > 0) {
    if (ops.length > MAX_OPS) {
      return `Too many scene operations in request (max ${MAX_OPS})`;
    }
    for (let i = 0; i < ops.length; i++) {
      const err = applySingleSceneOp(ops[i] as ManualSceneOp, mutationState);
      if (err) return `Op ${i}: ${err}`;
    }
  }
  return null;
}

function prepareSceneObject(topic: Topic): Record<string, unknown> {
  const scene = (topic.scene as Record<string, unknown>) || {};
  if (!scene.canvasSize) scene.canvasSize = { width: 1200, height: 800 };
  return scene;
}

async function persistSceneMutation(
  prisma: PrismaClient,
  topic: Topic,
  { scene, before }: { scene: Record<string, unknown>; before: Record<string, unknown> },
  mutationState: SceneMutationState,
  req: Request,
  res: Response
): Promise<void> {
  await snapshotScene(prisma, { ...topic, scene: before }, 'ai');
  scene.version = (typeof scene.version === 'number' ? scene.version : 0) + 1;
  scene.updatedAt = new Date().toISOString();
  // Blocks are stored once: in the pages when the scene has pages (the flat list is then empty), else flat.
  const hasPages = Array.isArray(mutationState.pages) && mutationState.pages.length > 0;
  scene.blocks = hasPages ? [] : mutationState.blocks;
  scene.nodes = mutationState.sceneNodes;
  applyOptionalSceneFields(scene, req.body, mutationState.pages);

  await commitScene(prisma, topic, scene, 'ai-ops');
  res.json({ updatedIds: sceneBlocks(mutationState).map((b) => b.id), version: scene.version, updatedAt: scene.updatedAt, scene });
}

interface ConcurrencyBody {
  expectedVersion?: number;
  version?: number;
  expectedUpdatedAt?: string;
  updatedAt?: string;
}

interface SceneFetchResult {
  status: number;
  error?: string;
  conflict?: NonNullable<ReturnType<typeof checkOptimisticConcurrency>>;
  topic: Topic | null;
  scene: Record<string, unknown> | null;
}

async function fetchTopicAndScene(prisma: PrismaClient, sceneId: string, reqBody: ConcurrencyBody): Promise<SceneFetchResult> {
  const topic = await prisma.topic.findFirst({ where: sceneIdWhere(sceneId) });
  if (!topic) return { status: 404, error: `No topic found with scene id '${sceneId}'`, topic: null, scene: null };

  const scene = prepareSceneObject(topic);
  const conflict = checkOptimisticConcurrency(scene, topic, reqBody.expectedVersion ?? reqBody.version, reqBody.expectedUpdatedAt ?? reqBody.updatedAt);
  if (conflict) return { status: 409, conflict, topic: null, scene: null };

  return { status: 200, topic, scene };
}

// A failed fetch carries an error message or a conflict body; with neither, nothing is sent.
function respondFetchFailure(res: Response, fetched: { status: number; error?: string; conflict?: ConcurrencyMismatchResult }): void {
  if (fetched.error) res.status(fetched.status).json({ error: fetched.error });
  else if (fetched.conflict) res.status(fetched.status).json(fetched.conflict);
}

async function saveScene(req: Request, res: Response): Promise<void> {
  const prisma: PrismaClient = req.prisma;
  const initialError = validateSaveRequest(req);
  if (initialError) return void res.status(400).json({ error: initialError });

  const sceneFetch = await fetchTopicAndScene(prisma, req.body.sceneId, req.body);
  if (sceneFetch.status !== 200) return void respondFetchFailure(res, sceneFetch);

  const { topic, scene } = sceneFetch;
  if (!topic || !scene) return void res.status(500).json({ error: 'Internal server error' });
  // The ops below change the scene in place; the version kept for undo is the scene as it was.
  const before = structuredClone(scene);

  // The UI save button (canvasHistoryApi.ts's saveCanvasChanges) sends no `ops` — it
  // computes the full updated pages client-side and sends them as req.body.pages.
  // Preferring the stale scene.pages here meant
  // the client's actual edited page content was silently discarded on every UI save for
  // any topic that already had pages: the response looked like a success (write did
  // happen, just to the wrong/old pages), but the edit never reached what the editor
  // reads back. Ops-based callers (the AI assistant) mutate mutationState.pages in place
  // via sceneOpsApplier.ts, so still start from the DB's current scene.pages, not the
  // (potentially absent) req.body.pages.
  const mutationState = buildMutationState(scene, req.body);

  const opErr = executeMutationOps(req, mutationState);
  if (opErr) return void res.status(400).json({ error: opErr });

  pruneDanglingConnectorsEverywhere(mutationState);
  // A lecture the editor saved holds arrows, nodes and lines the AI may not insert; those are held to a looser check.
  const validationError = validateStoredScene({ blocks: mutationState.blocks, pages: mutationState.pages, nodes: mutationState.sceneNodes });
  if (validationError) return void res.status(400).json({ error: `Invalid scene state after operations: ${validationError}` });

  await persistSceneMutation(prisma, topic, { scene, before }, mutationState, req, res);
}

scenesRouter.post('/canvas-editor/save', route(saveScene));

async function findTopicForTarget(prisma: PrismaClient, targetId: string) {
  return await prisma.topic.findFirst({ where: topicOrIdWhere(targetId) });
}

function formatSceneResult(topic: Topic, scene: Record<string, unknown>) {
  return {
    scene,
    topicId: topic.topicId,
    version: typeof scene.version === 'number' ? scene.version : 0,
    updatedAt: currentUpdatedAt(scene, topic),
  };
}

async function handleGetScene(req: Request, res: Response): Promise<void> {
  const prisma: PrismaClient = req.prisma;
  const rawTarget = req.query.sceneId || req.query.topicId || req.query.path;
  if (typeof rawTarget !== 'string' || !rawTarget) {
    return void res.status(400).json({ error: 'sceneId, topicId, or path query parameter must be a string' });
  }

  const topic = await findTopicForTarget(prisma, rawTarget);
  if (!topic) return void res.status(404).json({ error: `No topic found with scene id '${rawTarget}'` });

  const scene = topic.scene as Record<string, unknown> | null;
  if (!scene || Object.keys(scene).length === 0) return void res.status(404).json({ error: `Topic '${rawTarget}' has no canvas scene data` });

  res.json(formatSceneResult(topic, scene));
}

scenesRouter.get('/canvas-editor/scene', route(handleGetScene));

