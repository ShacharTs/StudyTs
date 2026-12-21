import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Prisma, type PrismaClient } from '@prisma/client';
import { DATA_ROOT } from '../runtime/appPaths.js';
import { validateSlug } from '../../vite-plugins/uploadValidation.js';
import { assetFileOfUrl, courseAssetsDir, LEGACY_ASSETS_ROOT } from '../utils/assetPaths.js';
import { writeAtomic } from '../utils/atomicWrite.js';
import { syncTopicToFiles, syncCourseToFile } from '../utils/fileSync.js';
import { invalidateRegistryCache } from '../utils/registryCache.js';
import { removeInside, verifiedInside } from '../utils/safeRemove.js';
import { forgetTopicContent } from '../utils/topicContentCache.js';
import { isTopicAttachmentList } from '../../src/core/shared/topicAttachment.js';
import type { CourseFile } from '../../src/core/shared/courseFiles.js';

const metadata = { id: true, name: true, size: true, createdAt: true } as const;
const HASH = /^[a-f0-9]{64}$/;
const digest = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');

const ensuredClients = new WeakMap<object, Promise<void>>();

async function ensureStoragePathColumn(prisma: PrismaClient): Promise<void> {
  const existing = ensuredClients.get(prisma);
  if (existing) return existing;
  const raw = prisma as unknown as {
    $queryRawUnsafe?: <T>(sql: string) => Promise<T>;
    $executeRawUnsafe?: (sql: string) => Promise<unknown>;
  };
  if (typeof raw.$queryRawUnsafe !== 'function' || typeof raw.$executeRawUnsafe !== 'function') {
    const done = Promise.resolve();
    ensuredClients.set(prisma, done);
    return done;
  }
  const work = (async () => {
    const cols = await raw.$queryRawUnsafe!<Array<{ name: string }>>('PRAGMA table_info("course_ai_files")');
    if (cols.length > 0 && !cols.some((col) => col.name === 'storage_path')) {
      await raw.$executeRawUnsafe!('ALTER TABLE "course_ai_files" ADD COLUMN "storage_path" TEXT');
    }
  })().catch((err) => {
    ensuredClients.delete(prisma);
    throw err;
  });
  ensuredClients.set(prisma, work);
  return work;
}

export function courseAiFilesDir(courseId: string): string {
  validateSlug(courseId);
  return path.join(DATA_ROOT, 'data', courseId, 'ai-files');
}

function aiFileCandidate(aiDir: string, row: { hash: string; storagePath: string | null }): string | null {
  if (row.storagePath) return path.resolve(DATA_ROOT, row.storagePath);
  return HASH.test(row.hash) ? path.join(aiDir, row.hash) : null;
}

async function pruneEmptyDir(dir: string): Promise<void> {
  try {
    if ((await fs.readdir(dir)).length === 0) await fs.rmdir(dir);
  } catch {
    // Ignore missing or concurrently populated directory.
  }
}

async function courseTopics(prisma: Pick<PrismaClient, 'topic'>, courseId: string) {
  return prisma.topic.findMany({
    where: { week: { courseId }, attachments: { not: Prisma.AnyNull } },
    select: { id: true, topicId: true, section: true, attachments: true, week: { select: { weekKey: true } } },
  });
}

export async function existingCourseFiles(prisma: PrismaClient, courseId: string) {
  const found = new Map<string, CourseFile & { location: string }>();
  for (const topic of await courseTopics(prisma, courseId)) {
    if (!isTopicAttachmentList(topic.attachments)) continue;
    for (const file of topic.attachments) {
      if (file.type === 'link' || !file.filePath.startsWith(`/assets/${courseId}/`)) continue;
      const location = assetFileOfUrl(file.filePath);
      if (!location) continue;
      const id = `asset-${digest(file.filePath)}`;
      found.set(id, { id, name: file.name, size: file.sizeBytes, createdAt: file.uploadedAt, location });
    }
  }
  return found;
}

const serialize = (file: { id: string; name: string; size: number; createdAt: Date }): CourseFile =>
  ({ ...file, createdAt: file.createdAt.toISOString() });

export async function listCourseFiles(prisma: PrismaClient, courseId: string): Promise<CourseFile[]> {
  const [stored, assets] = await Promise.all([
    prisma.courseAiFile.findMany({ where: { courseId }, select: metadata }),
    existingCourseFiles(prisma, courseId),
  ]);
  return [...stored.map(serialize), ...Array.from(assets.values(), ({ location: _location, ...file }) => file)]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function safeAssetCandidates(courseId: string, location: string) {
  return [
    { root: courseAssetsDir(courseId), location },
    { root: path.join(LEGACY_ASSETS_ROOT, courseId), location: path.join(LEGACY_ASSETS_ROOT, courseId, path.relative(courseAssetsDir(courseId), location)) },
  ];
}

async function availableAssets(courseId: string, location: string): Promise<string[]> {
  const files = [];
  for (const candidate of safeAssetCandidates(courseId, location)) {
    const real = await verifiedInside(candidate.root, candidate.location);
    if (real && (await fs.stat(real)).isFile()) files.push(real);
  }
  return files;
}

export type CourseFileContent = { name: string; location: string } | { name: string; bytes: Uint8Array };

export async function readCourseFile(prisma: PrismaClient, courseId: string, id: string): Promise<CourseFileContent | null> {
  if (!id.startsWith('asset-')) {
    await ensureStoragePathColumn(prisma);
    const row = await prisma.courseAiFile.findFirst({
      where: { courseId, id },
      select: { name: true, hash: true, storagePath: true, bytes: true },
    });
    if (!row) return null;
    const aiDir = courseAiFilesDir(courseId);
    const candidate = aiFileCandidate(aiDir, row);
    const real = candidate ? await verifiedInside(aiDir, candidate) : null;
    if (real && (await fs.stat(real)).isFile()) return { name: row.name, location: real };
    return row.bytes && row.bytes.byteLength > 0 ? { name: row.name, bytes: row.bytes } : null;
  }
  const asset = (await existingCourseFiles(prisma, courseId)).get(id);
  if (!asset) return null;
  const [location] = await availableAssets(courseId, asset.location);
  return location ? { name: asset.name, location } : null;
}

async function matchingTopicAsset(prisma: PrismaClient, courseId: string, bytes: Uint8Array, hash: string): Promise<CourseFile | null> {
  for (const asset of (await existingCourseFiles(prisma, courseId)).values()) {
    if (asset.size && asset.size !== bytes.byteLength) continue;
    const [location] = await availableAssets(courseId, asset.location);
    if (!location || (await fs.stat(location)).size !== bytes.byteLength) continue;
    if (digest(await fs.readFile(location)) === hash) {
      return { id: asset.id, name: asset.name, size: asset.size, createdAt: asset.createdAt };
    }
  }
  return null;
}

export async function saveCourseFile(prisma: PrismaClient, courseId: string, name: string, bytes: Uint8Array): Promise<CourseFile> {
  await ensureStoragePathColumn(prisma);
  const hash = digest(bytes);
  const matchedAsset = await matchingTopicAsset(prisma, courseId, bytes, hash);
  if (matchedAsset) return matchedAsset;

  const aiDir = courseAiFilesDir(courseId);
  await fs.mkdir(aiDir, { recursive: true });
  if (!(await verifiedInside(path.join(DATA_ROOT, 'data'), aiDir))) {
    throw new Error('Course ai-files directory escapes data root');
  }
  const target = path.join(aiDir, hash);
  await writeAtomic(target, Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  const storagePath = `data/${courseId}/ai-files/${hash}`;
  const emptyBlob = new Uint8Array(0);
  return serialize(await prisma.courseAiFile.upsert({
    where: { courseId_hash: { courseId, hash } },
    create: { courseId, hash, name, size: bytes.byteLength, storagePath, bytes: emptyBlob },
    update: { storagePath, bytes: emptyBlob },
    select: metadata,
  }));
}

export async function deleteCourseFile(prisma: PrismaClient, courseId: string, id: string): Promise<boolean> {
  if (!id.startsWith('asset-')) {
    await ensureStoragePathColumn(prisma);
    const row = await prisma.courseAiFile.findFirst({ where: { courseId, id }, select: { id: true, hash: true, storagePath: true } });
    if (!row) return false;
    const { count } = await prisma.courseAiFile.deleteMany({ where: { courseId, id } });
    const aiDir = courseAiFilesDir(courseId);
    const candidate = aiFileCandidate(aiDir, row);
    if (candidate) {
      await removeInside(aiDir, candidate);
      await pruneEmptyDir(aiDir);
    }
    return count > 0;
  }
  const asset = (await existingCourseFiles(prisma, courseId)).get(id);
  if (!asset) return false;
  const assetMatch = (file: { filePath: string }) => assetFileOfUrl(file.filePath) === asset.location;
  for (const file of await availableAssets(courseId, asset.location)) await fs.rm(file, { force: true });
  const changed = await prisma.$transaction(async (transaction) => {
    const topics = await courseTopics(transaction, courseId);
    return Promise.all(topics.flatMap((topic) => {
      if (!isTopicAttachmentList(topic.attachments) || !topic.attachments.some(assetMatch)) return [];
      return [transaction.topic.update({
        where: { id: topic.id },
        data: { attachments: topic.attachments.filter((file) => !assetMatch(file)) as unknown as Prisma.InputJsonValue },
        select: { id: true, topicId: true, section: true, week: { select: { weekKey: true } } },
      })];
    }));
  });
  await Promise.all(changed.map(async (topic) => {
    await forgetTopicContent(courseId, topic.week.weekKey, topic.section, topic.topicId);
    await syncTopicToFiles(prisma, topic.id);
  }));
  await syncCourseToFile(prisma, courseId);
  invalidateRegistryCache();
  return true;
}

function collectStringValues(value: unknown, out: string[]): void {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const item of value) collectStringValues(item, out);
  else if (value && typeof value === 'object') for (const item of Object.values(value)) collectStringValues(item, out);
}

async function referencedAssetRealPaths(prisma: PrismaClient, courseId: string, root: string): Promise<Set<string>> {
  const topics = await prisma.topic.findMany({ where: { week: { courseId } }, select: { attachments: true, scene: true } });
  const urls: string[] = [];
  for (const topic of topics) {
    if (isTopicAttachmentList(topic.attachments)) {
      for (const file of topic.attachments) urls.push(file.filePath);
    }
    collectStringValues(topic.scene, urls);
  }
  const prefix = `/assets/${courseId}/`;
  const refs = new Set<string>();
  for (const url of urls) {
    if (!url.startsWith(prefix)) continue;
    const candidate = assetFileOfUrl(url);
    const verified = candidate ? await verifiedInside(root, candidate) : null;
    if (verified) refs.add(verified);
  }
  return refs;
}

async function pruneAssetsDir(root: string, dir: string, refs: Set<string>, removed: string[]): Promise<void> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (dir === root && entry.name === 'exam-studio') continue;
    const target = path.join(dir, entry.name);
    const verified = await verifiedInside(root, target);
    if (!verified) continue;
    if (entry.isDirectory()) {
      await pruneAssetsDir(root, target, refs, removed);
      await pruneEmptyDir(verified);
    } else if (entry.isFile() && !refs.has(verified) && await removeInside(root, target)) {
      removed.push(target);
    }
  }
}

/** Deletes files inside data/<courseId>/assets/ that are not referenced by any topic attachment or scene. */
export async function pruneOrphanCourseAssets(prisma: PrismaClient, courseId: string): Promise<string[]> {
  const root = courseAssetsDir(courseId);
  const stat = await fs.lstat(root).catch(() => null);
  if (!stat || stat.isSymbolicLink() || !stat.isDirectory()) return [];
  const refs = await referencedAssetRealPaths(prisma, courseId, root);
  const removed: string[] = [];
  await pruneAssetsDir(root, root, refs, removed);
  return removed.sort();
}
