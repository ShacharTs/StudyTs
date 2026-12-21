// The content store: writes course files under data/ and, when it has a database, re-imports into SQLite in the same
// call only the lectures those files belong to (the whole course for course.json or a week-level catalog change). The MCP tools save through it, so a lecture the AI writes is readable at once, app open or not.
// The UI routes write SQLite first and mirror to files with fileSync.ts; the data/ watcher re-imports only hand edits.
import fs from 'node:fs';
import path from 'node:path';
import type { PrismaClient } from '@prisma/client';
import type { ScannedTopic } from '../../prisma/catalogScanner.js';
import { importCourseAtomically, importLecturesAtomically } from '../../prisma/courseImport.js';
import { writeAtomic } from './atomicWrite.js';
import { changedCatalogLectures, type CatalogFile } from './catalogChanges.js';
import { changedLecture } from './dataWatchFilter.js';
import { toJson } from './fileSync.js';
import { withoutBlockMirror } from '../../src/core/canvasBlocks/sceneBlocks.js';

export interface ContentFile {
  file: string;
  value: unknown;
}

export interface ContentStore {
  save(courseId: string, files: ContentFile[]): Promise<void>;
}

function versionOf(scene: unknown): number {
  const version = (scene as { version?: unknown } | null)?.version;
  return typeof version === 'number' ? version : 0;
}

function readJsonOr<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

const savedVersion = (file: string): number => versionOf(readJsonOr(file, null));

// A scene goes out one version past the saved one: the import keeps a DB scene with a higher version (a newer UI save),
// so a scene written without a version would otherwise be ignored. A paged scene is stored without a flat block copy.
function withNextVersion({ file, value }: ContentFile): unknown {
  if (path.basename(file) !== 'scene.json' || !value || typeof value !== 'object') return value;
  return withoutBlockMirror({ ...(value as Record<string, unknown>), version: Math.max(savedVersion(file), versionOf(value)) + 1 });
}

// What one written file can change: its lecture, the lectures its catalog edit touched, or (null) the whole course.
function lecturesOfFile(dataDir: string, file: string, catalogBefore: CatalogFile): ScannedTopic[] | null {
  const lecture = changedLecture(path.relative(dataDir, file));
  if (lecture) return [lecture];
  if (path.basename(file) !== 'catalog.json') return null;
  return changedCatalogLectures(catalogBefore, readJsonOr<CatalogFile>(file, {}));
}

// The catalog as it is before this save, read only when the save rewrites it.
function catalogBefore(files: ContentFile[]): CatalogFile {
  const catalog = files.find((f) => path.basename(f.file) === 'catalog.json');
  return catalog ? readJsonOr<CatalogFile>(catalog.file, {}) : {};
}

// Every lecture the saved files touched, or null when one of them can change the whole course.
function lecturesToImport(dataDir: string, files: ContentFile[], before: CatalogFile): ScannedTopic[] | null {
  const topics = new Map<string, ScannedTopic>();
  for (const { file } of files) {
    const touched = lecturesOfFile(dataDir, file, before);
    if (!touched) return null;
    for (const t of touched) topics.set(`${t.weekKey}/${t.section}/${t.topicId}`, t);
  }
  return [...topics.values()];
}

async function importChanges(prisma: PrismaClient, courseId: string, topics: ScannedTopic[] | null, dataDir: string): Promise<void> {
  if (topics) await importLecturesAtomically(prisma, courseId, topics, dataDir);
  else await importCourseAtomically(prisma, courseId, dataDir);
}

// A scene the import would drop (the app saved a newer one since this file was written) must fail loudly, not report success.
async function assertSceneNotStale(prisma: PrismaClient, courseId: string, dataDir: string, entry: ContentFile): Promise<void> {
  if (path.basename(entry.file) !== 'scene.json') return;
  const lecture = changedLecture(path.relative(dataDir, entry.file));
  if (!lecture) return;
  const row = await prisma.topic.findFirst({
    where: { section: lecture.section, topicId: lecture.topicId, week: { courseId, weekKey: lecture.weekKey } },
    select: { scene: true },
  });
  const written = versionOf(withNextVersion(entry));
  if (row && versionOf(row.scene) > written) {
    throw new Error(
      `Not saved: the app holds a newer version of this lecture (version ${versionOf(row.scene)}) than scene.json (${written - 1}). ` +
        'Read the lecture again with studyts_read, then send your change against that.',
    );
  }
}

export function createContentStore(dataDir: string, prisma?: PrismaClient): ContentStore {
  return {
    async save(courseId, files) {
      if (prisma) for (const entry of files) await assertSceneNotStale(prisma, courseId, dataDir, entry);
      const before = catalogBefore(files);
      for (const entry of files) await writeAtomic(entry.file, toJson(withNextVersion(entry)));
      if (prisma) await importChanges(prisma, courseId, lecturesToImport(dataDir, files, before), dataDir);
    },
  };
}
