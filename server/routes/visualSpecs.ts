/**
 * Saved VisualSpecs for the standalone authoring page. The database row is the source of truth; every save also
 * mirrors data/_shared/visual-specs/<key>.json, and load falls back to that file when the row is missing.
 */
import { Router, Request, Response } from 'express';
import type { Prisma, PrismaClient } from '@prisma/client';
import { route } from '../utils/routeHandler.js';
import { visualSpecFiles } from '../utils/visualSpecFiles.js';
import { checkVisualSpec } from '../../src/core/validation/visualSpec/visualSpecJson.js';
import { VISUAL_SPEC_KEY_PATTERN, isVisualSpecKey } from '../../src/core/validation/visualSpec/visualSpecKey.js';
import { savableAsDraft } from '../../src/core/validation/visualSpec/visualSpecValidation.js';
import { isRecord } from '../../src/core/shared/valueHelpers.js';

export const visualSpecsRouter = Router();

const invalidKeyBody = { error: `key must match ${VISUAL_SPEC_KEY_PATTERN}` };

// The name a project was given, else its key.
const titleOf = (spec: unknown, key: string): string => (isRecord(spec) && typeof spec.title === 'string' && spec.title.trim() ? spec.title.trim() : key);

/** Every saved project with its name and last save time, newest first. A project only in the mirror folder has no time. */
export async function handleList(req: Request, res: Response): Promise<void> {
  const prisma: PrismaClient = req.prisma;
  const rows = await prisma.visualSpecDoc.findMany({ select: { key: true, spec: true, updatedAt: true } });
  const known = new Set(rows.map((row) => row.key));
  const fromRows = rows.map((row) => ({ key: row.key, title: titleOf(row.spec, row.key), updatedAt: row.updatedAt.toISOString() }));
  const fromFiles = visualSpecFiles.listKeys()
    .filter((key) => !known.has(key))
    .map((key) => ({ key, title: titleOf(visualSpecFiles.read(key)?.spec, key), updatedAt: null }));
  const projects = [...fromRows, ...fromFiles].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '') || a.key.localeCompare(b.key));
  res.json({ projects });
}

export async function handleLoad(req: Request, res: Response): Promise<void> {
  const prisma: PrismaClient = req.prisma;
  const key = req.params.key;
  if (!isVisualSpecKey(key)) return void res.status(400).json(invalidKeyBody);

  const row = await prisma.visualSpecDoc.findUnique({ where: { key } });
  if (row) return void res.json({ spec: row.spec });

  const mirrored = visualSpecFiles.read(key);
  if (mirrored) return void res.json({ spec: mirrored.spec });
  return void res.status(404).json({ error: `No visual spec found for key '${key}'` });
}

export async function handleSave(req: Request, res: Response): Promise<void> {
  const prisma: PrismaClient = req.prisma;
  const key = req.params.key;
  if (!isVisualSpecKey(key)) return void res.status(400).json(invalidKeyBody);

  const checked = checkVisualSpec(req.body?.spec);
  // An empty project saves as a draft; any other problem is refused.
  if (!checked.spec || !savableAsDraft(checked.problems)) {
    return void res.status(400).json({ error: 'Invalid VisualSpec', problems: checked.problems });
  }

  const spec = req.body.spec as Prisma.InputJsonObject;
  await prisma.visualSpecDoc.upsert({ where: { key }, create: { key, spec }, update: { spec } });
  visualSpecFiles.write(key, spec);
  res.json({ success: true });
}

/** Deletes a saved project: its row and its mirror file. Deleting a project that is already gone succeeds. */
export async function handleDelete(req: Request, res: Response): Promise<void> {
  const prisma: PrismaClient = req.prisma;
  const key = req.params.key;
  if (!isVisualSpecKey(key)) return void res.status(400).json(invalidKeyBody);
  await prisma.visualSpecDoc.deleteMany({ where: { key } });
  visualSpecFiles.remove(key);
  res.json({ success: true });
}

visualSpecsRouter.get('/visual-specs', route(handleList));
visualSpecsRouter.get('/visual-specs/:key', route(handleLoad));
visualSpecsRouter.put('/visual-specs/:key', route(handleSave));
visualSpecsRouter.delete('/visual-specs/:key', route(handleDelete));
