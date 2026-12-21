// Imports data/ into SQLite: the whole folder (runSeed), one course (importCourse) or some lectures of one course
// (importLectures), syncing add/edit/remove.
// Rows with no matching file are deleted. Kept apart from seed.ts, whose run-as-script check must not ride along into
// the MCP bundle.

import type { PrismaClient, Prisma, Topic } from '@prisma/client';
import { join } from 'path';
import { snapshotScene } from '../server/routes/sceneHistoryManager';
import { DATA_ROOT } from '../server/runtime/appPaths';
import { scanCourses, readWeekTitle, ScannedCourse, scanCourseTopics, ScannedTopic, isTopicListed } from './catalogScanner';
import { loadTopicData, loadCatalogTopicMetadata, formatTopicTitle, formatTopicDescription } from './topicLoader';

// DATA_ROOT is the repo in a checkout and the OS app-data folder in the installed app, so the server's
// hot-reseed reads the same courses the user edits.
const DEFAULT_DATA_DIR = join(DATA_ROOT, 'data');
const isVerbose = process.env.VERBOSE === 'true' || process.argv.includes('--verbose');

function verboseLog(msg: string): void {
  if (isVerbose) console.log(msg);
}

// The subset of PrismaClient the seed logic needs.
type SeedClient = Pick<PrismaClient, 'course' | 'week' | 'topic' | 'sceneHistory'> | Prisma.TransactionClient;

function sceneReplaced(existingScene: unknown, newScene: unknown): boolean {
  if (!newScene) return false;
  return JSON.stringify(existingScene ?? null) !== JSON.stringify(newScene);
}

// An outside write (MCP tool, hand-edited file) replaces the lecture: keep what it replaces as an earlier version.
async function retireReplacedScene(db: SeedClient, existing: Topic | null, newScene: unknown): Promise<void> {
  if (existing && sceneReplaced(existing.scene, newScene)) await snapshotScene(db, existing, 'external');
}

async function seedCourse(db: SeedClient, course: ScannedCourse): Promise<void> {
  await db.course.upsert({ where: { id: course.id }, create: course, update: course });
  verboseLog(`  Course: ${course.id}`);
}

// Scene save counter (bumped on every UI save); 0 when the doc has none.
function sceneVersion(scene: unknown): number {
  const v = (scene as { version?: unknown } | null | undefined)?.version;
  return typeof v === 'number' ? v : 0;
}


function topicPayload(topic: ScannedTopic, data: Awaited<ReturnType<typeof loadTopicData>>, catalogMeta: ReturnType<typeof loadCatalogTopicMetadata>) {
  return {
    title: catalogMeta?.title ?? formatTopicTitle(topic.topicId),
    description: catalogMeta?.description ?? formatTopicDescription(topic.topicId),
    scene: data.scene as object | undefined,
    model: data.model as object | undefined,
    content: data.content as object | undefined,
    attachments: catalogMeta?.attachments as object[] | undefined,
  };
}

async function seedTopic(db: SeedClient, weekId: number, courseId: string, topic: ScannedTopic, dataDir: string): Promise<void> {
  const data = await loadTopicData(courseId, topic.weekKey, topic.section, topic.topicId, dataDir);
  const catalogMeta = loadCatalogTopicMetadata(courseId, topic.weekKey, topic.section, topic.topicId, dataDir);
  const existing = await db.topic.findUnique({ where: { weekId_section_topicId: { weekId, section: topic.section, topicId: topic.topicId } } });
  const payload = topicPayload(topic, data, catalogMeta);
  const where = { weekId_section_topicId: { weekId, section: topic.section, topicId: topic.topicId } };
  // A DB scene saved after the data file was written is newer: keep it, or every update undoes the last edit.
  const dbIsNewer = sceneVersion(existing?.scene) > sceneVersion(data.scene);
  const update = dbIsNewer ? { title: payload.title, description: payload.description } : payload;
  if (!dbIsNewer) await retireReplacedScene(db, existing, data.scene);
  await db.topic.upsert({
    where,
    create: { weekId, section: topic.section, topicId: topic.topicId, position: await db.topic.count({ where: { weekId, section: topic.section } }), ...payload },
    update,
  });
  verboseLog(`    Topic: ${topic.topicId}`);
}

async function upsertWeek(db: SeedClient, courseId: string, weekKey: string, dataDir: string) {
  const title = readWeekTitle(courseId, weekKey, dataDir) ?? { en: weekKey };
  const week = await db.week.upsert({
    where: { courseId_weekKey: { courseId, weekKey } },
    create: { courseId, weekKey, title },
    update: { title },
  });
  verboseLog(`  Week: ${courseId}/${weekKey}`);
  return week;
}

async function seedCourseWeeksAndTopics(db: SeedClient, courseId: string, dataDir: string): Promise<void> {
  const topics = scanCourseTopics(courseId, dataDir);
  const weekKeys = [...new Set(topics.map((t) => t.weekKey))];

  for (const weekKey of weekKeys) {
    const week = await upsertWeek(db, courseId, weekKey, dataDir);
    for (const topic of topics.filter((t) => t.weekKey === weekKey)) {
      await seedTopic(db, week.id, courseId, topic, dataDir);
    }
  }
}

// Delete a week's topic rows when missing from data/.
async function pruneStaleTopics(
  db: SeedClient,
  courseId: string,
  week: { weekKey: string; topics: { id: number; section: string; topicId: string }[] },
  liveTopics: ReturnType<typeof scanCourseTopics>,
): Promise<void> {
  const liveTopicKeys = new Set(
    liveTopics.filter((t) => t.weekKey === week.weekKey).map((t) => `${t.section}/${t.topicId}`)
  );
  for (const topic of week.topics) {
    if (liveTopicKeys.has(`${topic.section}/${topic.topicId}`)) continue;
    await db.topic.delete({ where: { id: topic.id } });
    verboseLog(`  Removed topic: ${courseId}/${week.weekKey}/${topic.section}/${topic.topicId}`);
  }
}

type DbCourse = { id: string; weeks: { id: number; weekKey: string; topics: { id: number; section: string; topicId: string }[] }[] };

// Delete one course's week and topic rows whose files are missing from data/
async function pruneCourse(db: SeedClient, course: DbCourse, dataDir: string): Promise<void> {
  const liveTopics = scanCourseTopics(course.id, dataDir);
  const liveWeekKeys = new Set(liveTopics.map((t) => t.weekKey));
  for (const week of course.weeks) {
    if (liveWeekKeys.has(week.weekKey)) {
      await pruneStaleTopics(db, course.id, week, liveTopics);
      continue;
    }
    await db.week.delete({ where: { id: week.id } });
    verboseLog(`  Removed week: ${course.id}/${week.weekKey}`);
  }
}

// Delete DB rows when missing from data/.
async function pruneStale(db: SeedClient, courses: ScannedCourse[], dataDir: string): Promise<void> {
  const liveCourseIds = new Set(courses.map((c) => c.id));
  const dbCourses = await db.course.findMany({ include: { weeks: { include: { topics: true } } } });
  for (const course of dbCourses) {
    if (liveCourseIds.has(course.id)) {
      await pruneCourse(db, course, dataDir);
      continue;
    }
    await db.course.delete({ where: { id: course.id } });
    verboseLog(`  Removed course: ${course.id}`);
  }
}

// Runs one full seed pass against db.
export async function runSeed(db: SeedClient, dataDir: string = DEFAULT_DATA_DIR): Promise<void> {
  const courses = scanCourses(dataDir);

  for (const course of courses) {
    await seedCourse(db, course);
    await seedCourseWeeksAndTopics(db, course.id, dataDir);
  }

  await pruneStale(db, courses, dataDir);
}

// Re-imports one course from data/ (a hand edit or an MCP write); a course whose course.json is gone or hidden is removed.
export async function importCourse(db: SeedClient, courseId: string, dataDir: string = DEFAULT_DATA_DIR): Promise<void> {
  const course = scanCourses(dataDir).find((c) => c.id === courseId);
  if (!course) {
    await db.course.deleteMany({ where: { id: courseId } });
    return;
  }
  await seedCourse(db, course);
  await seedCourseWeeksAndTopics(db, courseId, dataDir);
  const dbCourse = await db.course.findUnique({ where: { id: courseId }, include: { weeks: { include: { topics: true } } } });
  if (dbCourse) await pruneCourse(db, dbCourse, dataDir);
}

// Re-imports one course in one transaction, so a bad file leaves the database as it was.
export async function importCourseAtomically(client: PrismaClient, courseId: string, dataDir: string = DEFAULT_DATA_DIR): Promise<void> {
  await client.$transaction((tx) => importCourse(tx, courseId, dataDir), { timeout: 30_000 });
}

// Brings one lecture row (and its week's title) in line with data/, the same way importCourse would, without touching
// the rest of the course: a lecture whose folder is gone or hidden loses its row.
async function importLecture(db: SeedClient, courseId: string, topic: ScannedTopic, dataDir: string): Promise<void> {
  if (!isTopicListed(courseId, topic, dataDir)) {
    await db.topic.deleteMany({ where: { week: { courseId, weekKey: topic.weekKey }, section: topic.section, topicId: topic.topicId } });
    return;
  }
  const week = await upsertWeek(db, courseId, topic.weekKey, dataDir);
  await seedTopic(db, week.id, courseId, topic, dataDir);
}

// Re-imports only the named lectures of a course (an MCP write or a hand edit of a lecture file). A course that has
// no row yet is imported whole, since its card and other lectures are missing too.
export async function importLectures(db: SeedClient, courseId: string, topics: ScannedTopic[], dataDir: string = DEFAULT_DATA_DIR): Promise<void> {
  if (!(await db.course.findUnique({ where: { id: courseId } }))) return importCourse(db, courseId, dataDir);
  for (const topic of topics) await importLecture(db, courseId, topic, dataDir);
}

// importLectures in one transaction, so a bad file leaves the database as it was.
export async function importLecturesAtomically(client: PrismaClient, courseId: string, topics: ScannedTopic[], dataDir: string = DEFAULT_DATA_DIR): Promise<void> {
  await client.$transaction((tx) => importLectures(tx, courseId, topics, dataDir), { timeout: 30_000 });
}
