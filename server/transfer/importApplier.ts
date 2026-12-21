import { PrismaClient, Prisma } from '@prisma/client';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { ImportPlan, PlannedCourse } from './importPlanner.js';
import { TRANSFER_LIMITS } from './transferLimits.js';
import { ArchiveError } from './archiveManifest.js';
import { invalidateRegistryCache } from '../utils/registryCache.js';
import { writeStudioAudio } from '../utils/clipAudioStore.js';
import { restoreExamBanks } from './examBankTransfer.js';

export interface ImportResult {
  imported: string[];
  skipped: string[];
  // Question banks added or replaced, and banks that could not be restored.
  questionSets: number;
  problems: string[];
}

function stringify(obj: unknown): string {
  return JSON.stringify(obj, null, 2);
}

type PlannedTopic = PlannedCourse['course']['topics'][number];

// One catalog.json entry, in the shape the data/ scanner reads back (the files list marks a file lesson).
function catalogEntry(topic: PlannedTopic) {
  return {
    id: topic.topicId,
    title: topic.title ?? topic.topicId,
    description: topic.description,
    ...(topic.attachments ? { attachments: topic.attachments } : {}),
  };
}

const bySection = (topics: PlannedTopic[], section: string) =>
  topics
    .filter((t) => (t.section || 'lectures') === section)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map(catalogEntry);

function buildCatalogData(weeks: PlannedCourse['course']['weeks'], topics: PlannedTopic[]) {
  const catalogObj: Record<string, unknown> = {};
  for (const week of weeks) {
    const weekTopics = topics.filter((t) => t.weekKey === week.weekKey);
    catalogObj[week.weekKey] = { title: week.title, lectures: bySection(weekTopics, 'lectures'), practice: bySection(weekTopics, 'practice') };
  }
  return catalogObj;
}

// The same folder layout the app itself writes (data/<course>/<week>/<section>/<topic>/), so the data/ watcher that
// sees the new folder reads back exactly what the import put in the database.
function stageSingleTopic(courseDir: string, topic: PlannedTopic): void {
  const topicDir = path.join(courseDir, topic.weekKey, topic.section || 'lectures', topic.topicId);
  fs.mkdirSync(topicDir, { recursive: true });
  for (const part of ['scene', 'model', 'content'] as const) {
    const value = topic[part];
    if (value !== null && value !== undefined) fs.writeFileSync(path.join(topicDir, `${part}.json`), stringify(value), 'utf8');
  }
}

function stageTopicFiles(courseDir: string, topics: PlannedCourse['course']['topics']): void {
  for (const topic of topics) {
    stageSingleTopic(courseDir, topic);
  }
}

function stageAssets(courseDir: string, assets: PlannedCourse['course']['assets']): void {
  if (!assets || assets.length === 0) return;
  const assetsDir = path.join(courseDir, 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });
  for (const asset of assets) {
    const assetPath = path.join(assetsDir, asset.path);
    fs.mkdirSync(path.dirname(assetPath), { recursive: true });
    fs.writeFileSync(assetPath, Buffer.from(asset.content));
  }
}

function stageCourseFiles(stagingDir: string, course: PlannedCourse['course'], targetId: string): void {
  const courseDir = path.join(stagingDir, targetId);
  fs.mkdirSync(courseDir, { recursive: true });

  const courseMeta = { ...course.meta, id: targetId };
  fs.writeFileSync(path.join(courseDir, 'course.json'), stringify(courseMeta), 'utf8');

  const catalogObj = buildCatalogData(course.weeks, course.topics);
  fs.writeFileSync(path.join(courseDir, 'catalog.json'), stringify(catalogObj), 'utf8');

  stageTopicFiles(courseDir, course.topics);
  stageAssets(courseDir, course.assets);
}

const jsonOrNull = (value: unknown) => (value ? (value as Prisma.InputJsonValue) : Prisma.JsonNull);

function topicRow(topic: PlannedTopic, idx: number) {
  return {
    section: topic.section || 'lectures',
    topicId: topic.topicId,
    position: typeof topic.position === 'number' ? topic.position : idx,
    title: topic.title ?? topic.topicId,
    description: topic.description ?? '',
    scene: jsonOrNull(topic.scene),
    model: jsonOrNull(topic.model),
    content: jsonOrNull(topic.content),
    attachments: jsonOrNull(topic.attachments),
  };
}

function mapWeeksData(course: PlannedCourse['course']) {
  return course.weeks.map((week) => {
    const weekTopics = course.topics.filter((t) => t.weekKey === week.weekKey);
    return {
      weekKey: week.weekKey,
      title: week.title as Prisma.InputJsonValue,
      topics: {
        create: weekTopics.map(topicRow),
      },
    };
  });
}

async function writeCourseToDatabase(
  tx: Prisma.TransactionClient,
  course: PlannedCourse['course'],
  targetId: string,
  action: PlannedCourse['action'],
): Promise<void> {
  if (action === 'replace') {
    await tx.course.delete({ where: { id: targetId } });
  }

  await tx.course.create({ data: { ...courseColumns(course, targetId), weeks: { create: mapWeeksData(course) } } });
}

function courseColumns(course: PlannedCourse['course'], targetId: string) {
  const meta = course.meta;
  return {
    id: targetId,
    code: String(meta.code ?? ''),
    title: String(meta.title ?? targetId),
    subtitle: String(meta.subtitle ?? ''),
    description: String(meta.description ?? ''),
    icon: String(meta.icon ?? 'BookOpen'),
    color: String(meta.color ?? 'var(--surface-1)'),
    accent: String(meta.accent ?? 'var(--text-1)'),
    badge: String(meta.badge ?? ''),
  };
}

export async function applyImportPlan(
  prisma: PrismaClient,
  plan: ImportPlan,
  dataDir: string,
): Promise<ImportResult> {
  const stagingId = `.import-${crypto.randomUUID()}`;
  const stagingDir = path.join(dataDir, stagingId);
  fs.mkdirSync(stagingDir, { recursive: true });

  const activeCourses = plan.courses.filter((c) => c.action !== 'skip');
  const skipped = plan.courses.filter((c) => c.action === 'skip').map((c) => c.targetId);
  const imported: string[] = [];

  try {
    for (const planned of activeCourses) {
      stageCourseFiles(stagingDir, planned.course, planned.targetId);
    }

    await prisma.$transaction(
      async (tx) => {
        for (const planned of activeCourses) {
          await writeCourseToDatabase(tx, planned.course, planned.targetId, planned.action);
        }
      },
      { timeout: TRANSFER_LIMITS.transactionMs },
    );

    const oldBackupDir = path.join(stagingDir, '.old');
    fs.mkdirSync(oldBackupDir, { recursive: true });

    for (const planned of activeCourses) {
      const liveDir = path.join(dataDir, planned.targetId);
      const stagedCourseDir = path.join(stagingDir, planned.targetId);

      if (fs.existsSync(liveDir)) {
        const oldDir = path.join(oldBackupDir, planned.targetId);
        fs.renameSync(liveDir, oldDir);
      }
      fs.renameSync(stagedCourseDir, liveDir);
      imported.push(planned.targetId);
    }

    for (const planned of activeCourses) writeStudioAudio(planned.course.audio ?? []);
    const exams = await restoreExamBanks(activeCourses);
    await invalidateRegistryCache();
    return { imported, skipped, ...exams };
  } catch (error) {
    if (error instanceof ArchiveError) throw error;
    throw error;
  } finally {
    if (fs.existsSync(stagingDir)) {
      fs.rmSync(stagingDir, { recursive: true, force: true });
    }
  }
}
