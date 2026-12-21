import type { PrismaClient, Prisma } from '@prisma/client';
import { stableStringify } from '../../src/core/shared/stableJson.js';

const MAX_HISTORY_PER_TOPIC = 10;

// Editing saves every few seconds; a manual version is kept at most this often, so ten versions span real work.
export const MANUAL_CHECKPOINT_MS = 10 * 60 * 1000;

// What was about to replace the saved state: an in-app AI edit, an outside write (MCP tool or a hand-edited
// data/ file), the user's own editing (a periodic checkpoint) or a restore of an earlier version.
export type SnapshotSource = 'ai' | 'external' | 'manual' | 'restore';

type HistoryDb = Pick<PrismaClient, 'sceneHistory'> | Prisma.TransactionClient;

export interface SnapshotTopic {
  id: number;
  topicId: string;
  scene: unknown;
}

function hasScene(scene: unknown): boolean {
  return !!scene && typeof scene === 'object' && Object.keys(scene).length > 0;
}

// The content of a version, without the bookkeeping fields every write bumps.
function stateText(scene: unknown): string {
  return stableStringify({ ...(scene as object), version: null, updatedAt: null });
}

async function newestEntry(db: HistoryDb, topicId: number) {
  return db.sceneHistory.findFirst({ where: { topicId }, orderBy: { id: 'desc' } });
}

// A state equal to the newest version is not kept twice (two restores in a row, an AI edit retried).
// A version saved before stage 6 may also hold an editor copy; it differs from the bare scene, so it is never equal.
async function sameAsNewest(db: HistoryDb, topic: SnapshotTopic): Promise<boolean> {
  const newest = await newestEntry(db, topic.id);
  return !!newest && !newest.editorDoc && stateText(newest.scene) === stateText(topic.scene);
}

async function trimHistory(db: HistoryDb, topicId: number): Promise<void> {
  const excess = await db.sceneHistory.findMany({
    where: { topicId },
    orderBy: { id: 'desc' },
    skip: MAX_HISTORY_PER_TOPIC,
    select: { id: true },
  });
  if (excess.length > 0) {
    await db.sceneHistory.deleteMany({ where: { id: { in: excess.map((e) => e.id) } } });
  }
}

// Keeps the lecture's current scene as a version before something replaces it. The scene holds everything the
// editor shows (arrows, formulas, rotation, styles), so a restore needs nothing else.
export async function snapshotScene(db: HistoryDb, topic: SnapshotTopic, source: SnapshotSource = 'ai'): Promise<void> {
  if (!hasScene(topic.scene)) return;
  if (await sameAsNewest(db, topic)) return;

  await db.sceneHistory.create({
    data: { topicId: topic.id, scene: topic.scene as Prisma.InputJsonValue, source },
  });
  await trimHistory(db, topic.id);
}

// Called before an editor save that changes the scene: keeps a version only when the last one is older than the
// checkpoint interval, so continuous editing leaves one version per interval instead of one per autosave.
export async function checkpointManualEdit(db: HistoryDb, topic: SnapshotTopic, now = Date.now()): Promise<void> {
  if (!hasScene(topic.scene)) return;
  const newest = await newestEntry(db, topic.id);
  if (newest && now - newest.createdAt.getTime() < MANUAL_CHECKPOINT_MS) return;
  await snapshotScene(db, topic, 'manual');
}
