import { Prisma } from '@prisma/client';
import { buildManifest, ArchiveKind } from './archiveManifest.js';
import { buildCourseZip, CourseZipFile } from './buildCourseZip.js';

export type CourseWithTree = Prisma.CourseGetPayload<{
  include: { weeks: { include: { topics: true } } };
}>;

type TopicPayload = CourseWithTree['weeks'][number]['topics'][number];

function stringify(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

function buildTopicFiles(weekKey: string, topic: TopicPayload): CourseZipFile[] {
  const files: CourseZipFile[] = [];
  // The section folder keeps practice apart from lectures; the files list is what makes a topic a file lesson.
  const basePath = `${weekKey}/${topic.section}/${topic.topicId}`;
  const topicMeta = {
    title: topic.title,
    description: topic.description,
    position: topic.position,
    ...(Array.isArray(topic.attachments) ? { attachments: topic.attachments } : {}),
  };
  files.push({ path: `${basePath}/topic.json`, content: stringify(topicMeta) });

  if (topic.scene !== null && topic.scene !== undefined) {
    files.push({ path: `${basePath}/scene.json`, content: stringify(topic.scene) });
  }
  if (topic.model !== null && topic.model !== undefined) {
    files.push({ path: `${basePath}/model.json`, content: stringify(topic.model) });
  }
  if (topic.content !== null && topic.content !== undefined) {
    files.push({ path: `${basePath}/content.json`, content: stringify(topic.content) });
  }
  return files;
}

// weeks.json, then every topic's files, weeks in creation order and topics in position order.
function weekFiles(course: CourseWithTree): CourseZipFile[] {
  const sortedWeeks = [...(course.weeks || [])].sort((a, b) => a.id - b.id);
  const weeksData = sortedWeeks.map((w, idx) => ({ weekKey: w.weekKey, title: w.title, position: idx }));
  const files: CourseZipFile[] = [{ path: 'weeks.json', content: stringify(weeksData) }];
  for (const week of sortedWeeks) {
    const sortedTopics = [...(week.topics || [])].sort((a, b) => a.position - b.position);
    for (const topic of sortedTopics) files.push(...buildTopicFiles(week.weekKey, topic));
  }
  return files;
}

function courseMeta(course: CourseWithTree) {
  return {
    id: course.id,
    code: course.code,
    icon: course.icon,
    color: course.color,
    accent: course.accent,
    title: course.title,
    subtitle: course.subtitle,
    description: course.description,
    badge: course.badge,
  };
}

export function archiveFilesForCourse(
  course: CourseWithTree,
  options?: {
    packs?: { lang: string; content: string }[];
    assets?: { path: string; content: Uint8Array }[];
    audio?: { name: string; content: Uint8Array }[];
    examBanks?: unknown;
  },
): CourseZipFile[] {
  const files: CourseZipFile[] = [
    { path: 'course.json', content: stringify(courseMeta(course)) },
  ];

  files.push(...weekFiles(course));

  for (const pack of options?.packs ?? []) {
    files.push({ path: `packs/${pack.lang}.json`, content: pack.content });
  }

  files.push(...(options?.assets ?? []).map((asset) => ({ path: `assets/${asset.path}`, content: asset.content })));
  files.push(...(options?.audio ?? []).map((sound) => ({ path: `studio-audio/${sound.name}`, content: sound.content })));
  if (options?.examBanks !== undefined) files.push({ path: 'exam-banks.json', content: stringify(options.examBanks) });

  return files;
}

export function buildArchive(
  courses: CourseWithTree[],
  kind: ArchiveKind,
  appVersion: string,
  coursePacks?: Record<string, { lang: string; content: string }[]>,
  courseAssets?: Record<string, { path: string; content: Uint8Array }[]>,
  courseAudio?: Record<string, { name: string; content: Uint8Array }[]>,
  courseExamBanks?: Record<string, unknown>,
): Uint8Array {
  const ids = courses.map((c) => c.id);
  const manifest = buildManifest(ids, kind, appVersion);

  const allFiles: CourseZipFile[] = [
    { path: 'manifest.json', content: stringify(manifest) },
  ];

  for (const course of courses) {
    const packs = coursePacks?.[course.id];
    const courseFiles = archiveFilesForCourse(course, { packs, assets: courseAssets?.[course.id], audio: courseAudio?.[course.id], examBanks: courseExamBanks?.[course.id] });
    for (const file of courseFiles) {
      allFiles.push({
        path: `courses/${course.id}/${file.path}`,
        content: file.content,
      });
    }
  }

  return buildCourseZip(allFiles);
}
