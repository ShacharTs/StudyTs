/**
 * Sync database changes back to data/*.json files for portability.
 * Run after successful DB writes so files stay in sync.
 */

import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'fs';
import { join, dirname, resolve } from 'path';
import { createHash } from 'crypto';
import type { PrismaClient } from '@prisma/client';
import { DATA_ROOT } from '../runtime/appPaths.js';
import { courseCardFields } from './registryCache.js';
import { removeInsideSync } from './safeRemove.js';

const ROOT = DATA_ROOT;
const DATA_DIR = join(ROOT, 'data');

function ensureDir(p: string) {
  const d = dirname(p);
  if (!existsSync(d)) {
    mkdirSync(d, { recursive: true });
  }
}

// Content hash of every file this module wrote, so the data/ watcher can tell our own echo from a real edit.
const ownWrites = new Map<string, string>();

const sha1 = (text: string): string => createHash('sha1').update(text).digest('hex');

function readOrNull(path: string): string | null {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

// Writes only when the file's text differs, so a sync that changes nothing leaves data/ (and git status) untouched.
export function writeTracked(path: string, content: string): void {
  if (readOrNull(path) !== content) writeFileSync(path, content);
  ownWrites.set(resolve(path), sha1(content));
}

/** True when the file still holds exactly what syncTopicToFiles/syncCourseToFile last wrote to it. */
export function isOwnWrite(path: string): boolean {
  const expected = ownWrites.get(resolve(path));
  if (!expected) return false;
  try {
    return sha1(readFileSync(path, 'utf8')) === expected;
  } catch {
    return false;
  }
}

/**
 * Pretty-prints the file, but keeps each page body (TipTap JSON) on one line: a typed paragraph
 * otherwise takes about six lines per text run. JSON.parse reads both forms the same way.
 */
export function toJson(obj: unknown): string {
  const bodies: string[] = [];
  const marker = (index: number) => `@@pageBody:${index}@@`;
  const text = JSON.stringify(
    obj,
    (key, value: unknown) => {
      if (key !== 'body' || !value || typeof value !== 'object' || (value as { type?: unknown }).type !== 'doc') return value;
      bodies.push(JSON.stringify(value));
      return marker(bodies.length - 1);
    },
    2,
  );
  return text.replace(/"@@pageBody:(\d+)@@"/g, (_match, index: string) => bodies[Number(index)]);
}

/**
 * Sync a course to its per-course catalog.json file.
 */
export async function syncCourseToFile(prisma: PrismaClient, courseId: string) {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: { weeks: { orderBy: { id: 'asc' }, include: { topics: { orderBy: [{ position: 'asc' }, { id: 'asc' }] } } } },
  });
  if (!course) return;

  const catalogPath = join(DATA_DIR, courseId, 'catalog.json');
  const courseJsonPath = join(DATA_DIR, courseId, 'course.json');

  // The seed scanner only treats a folder as a course when it holds course.json. Without this file the next
  // data/ hot-reseed would prune a course created in the UI, leaving its folder behind but removing its card.
  ensureDir(courseJsonPath);
  writeTracked(courseJsonPath, toJson(courseCardFields(course)));

  const weeks: Record<string, unknown> = {};
  for (const week of course.weeks) {
    weeks[week.weekKey] = {
      title: week.title,
      lectures: week.topics.filter((t) => t.section === 'lectures').map((t) => ({
        id: t.topicId,
        title: t.title,
        description: t.description,
        ...(t.attachments ? { attachments: t.attachments } : {}),
      })),
      practice: week.topics.filter((t) => t.section === 'practice').map((t) => ({
        id: t.topicId,
        title: t.title,
        description: t.description,
        ...(t.attachments ? { attachments: t.attachments } : {}),
      })),
    };
  }

  ensureDir(catalogPath);
  writeTracked(catalogPath, toJson(weeks));
}

/**
 * Sync topic scene/model/content to JSON files
 */
export async function syncTopicToFiles(prisma: PrismaClient, topicId: number) {
  const topic = await prisma.topic.findUnique({
    where: { id: topicId },
    include: { week: { include: { course: true } } },
  });
  if (!topic) return;

  const { week, section, topicId: tId } = topic;
  const baseDir = join(DATA_DIR, week.courseId, week.weekKey, section, tId);
  // The folder is kept even with nothing in it (a new Studio lesson, a file lesson), so a re-import of data/ keeps the topic.
  mkdirSync(baseDir, { recursive: true });

  if (topic.scene) {
    const scenePath = join(baseDir, 'scene.json');
    ensureDir(scenePath);
    writeTracked(scenePath, toJson(topic.scene));
  }

  if (topic.model) {
    const modelPath = join(baseDir, 'model.json');
    ensureDir(modelPath);
    writeTracked(modelPath, toJson(topic.model));
  }

  if (topic.content) {
    const contentPath = join(baseDir, 'content.json');
    ensureDir(contentPath);
    writeTracked(contentPath, toJson(topic.content));
  }
}

function safePathSegment(label: string, value: string): string {
  if (!value || value.startsWith('.') || /[\\/]/.test(value) || value.includes('..')) {
    throw new Error(`Invalid ${label} "${value}"`);
  }
  return value;
}

/**
 * Remove a course's synced data/<courseId>/ folder.
 */
export function removeCourseFiles(courseId: string) {
  const courseDir = join(DATA_DIR, safePathSegment('courseId', courseId));
  removeInsideSync(DATA_DIR, courseDir);
}

/** Remove a synced data/<courseId>/<weekKey>/ folder. */
export function removeWeekFiles(courseId: string, weekKey: string) {
  const weekDir = join(DATA_DIR, safePathSegment('courseId', courseId), safePathSegment('weekKey', weekKey));
  removeInsideSync(DATA_DIR, weekDir);
}

/** Remove a synced data/<courseId>/<weekKey>/<section>/<topicId>/ folder. */
export function removeTopicFiles(courseId: string, weekKey: string, section: string, topicId: string) {
  const topicDir = join(
    DATA_DIR,
    safePathSegment('courseId', courseId),
    safePathSegment('weekKey', weekKey),
    safePathSegment('section', section),
    safePathSegment('topicId', topicId),
  );
  removeInsideSync(DATA_DIR, topicDir);
}
