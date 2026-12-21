/**
 * Low-complexity topic directory scanner.
 * Discovers week directories and lecture/practice topic folders on the filesystem.
 */

import { readdirSync, existsSync, readFileSync } from 'fs';
import { join } from 'path';

/**
 * Discovers courses from data/<courseId>/course.json.
 * A course folder without course.json is not a real course (e.g. test fixtures) and is skipped.
 */


export interface LocalizedPair {
  en: string;
  [key: string]: string;
}

export interface ScannedCourse {
  id: string;
  code: string;
  title: LocalizedPair;
  subtitle: LocalizedPair;
  description: LocalizedPair;
  icon: string;
  color: string;
  accent: string;
  badge: LocalizedPair;
  /** Hidden courses stay on disk but are not seeded, so users never see an unfinished course. */
  hidden?: boolean;
}

export function scanCourses(baseDataDir: string): ScannedCourse[] {
  if (!existsSync(baseDataDir)) return [];

  const entries = readdirSync(baseDataDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_') && !entry.name.startsWith('.'));

  const courses: ScannedCourse[] = [];
  for (const entry of entries) {
    const coursePath = join(baseDataDir, entry.name, 'course.json');
    if (!existsSync(coursePath)) continue;
    try {
      const raw = readFileSync(coursePath, 'utf8');
      const parsed = JSON.parse(raw) as ScannedCourse;
      if (parsed.hidden) continue;
      courses.push(parsed);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`  WARN: Could not parse course.json for ${entry.name}: ${message}`);
    }
  }
  return courses;
}

export function readWeekTitle(courseId: string, weekKey: string, baseDataDir: string): LocalizedPair | null {
  const catalogPath = join(baseDataDir, courseId, 'catalog.json');
  if (!existsSync(catalogPath)) return null;
  try {
    const catalog = JSON.parse(readFileSync(catalogPath, 'utf8')) as Record<string, { title?: LocalizedPair }>;
    return catalog[weekKey]?.title ?? null;
  } catch {
    return null;
  }
}

const SCANNER_CONSTANTS = {
  WEEK_PREFIX: 'week',
  SECTIONS: ['lectures', 'practice'] as const,
} as const;

export type SectionType = (typeof SCANNER_CONSTANTS.SECTIONS)[number];

export interface ScannedTopic {
  weekKey: string;
  section: SectionType;
  topicId: string;
}

function getSubdirectories(directoryPath: string): string[] {
  if (!existsSync(directoryPath)) return [];
  return readdirSync(directoryPath, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

function scanSectionTopics(
  weekDir: string,
  weekKey: string,
  section: SectionType
): ScannedTopic[] {
  const sectionDir = join(weekDir, section);
  const topicFolderNames = getSubdirectories(sectionDir).filter(
    (name) => !name.startsWith('_') && !name.startsWith('.')
  );
  return topicFolderNames.map((topicId) => ({
    weekKey,
    section,
    topicId,
  }));
}

function scanWeekTopics(courseDir: string, weekKey: string): ScannedTopic[] {
  const weekDir = join(courseDir, weekKey);
  const detectedSubdirs = getSubdirectories(weekDir);
  const validSections = detectedSubdirs.filter(
    (name): name is SectionType => SCANNER_CONSTANTS.SECTIONS.includes(name as SectionType)
  );

  return validSections.flatMap((section) =>
    scanSectionTopics(weekDir, weekKey, section)
  );
}

// Weeks and lessons marked "hidden" in catalog.json are skipped, so stub lessons stay on disk
// (their files are kept for later conversion) but never reach users.
function readHiddenCatalogEntries(courseDir: string): { hiddenWeeks: Set<string>; hiddenTopics: Set<string> } {
  const hiddenWeeks = new Set<string>();
  const hiddenTopics = new Set<string>();
  const catalogPath = join(courseDir, 'catalog.json');
  if (!existsSync(catalogPath)) return { hiddenWeeks, hiddenTopics };

  const catalog = JSON.parse(readFileSync(catalogPath, 'utf8')) as Record<string, Record<string, unknown>>;
  for (const [weekKey, week] of Object.entries(catalog)) {
    if (week?.hidden) hiddenWeeks.add(weekKey);
    for (const section of SCANNER_CONSTANTS.SECTIONS) {
      const items = (week?.[section] ?? []) as { id?: string; hidden?: boolean }[];
      items
        .filter((item) => item?.hidden && item.id)
        .forEach((item) => hiddenTopics.add(`${weekKey}/${section}/${item.id}`));
    }
  }
  return { hiddenWeeks, hiddenTopics };
}

export function scanCourseTopics(courseId: string, baseDataDir: string): ScannedTopic[] {
  const courseDir = join(baseDataDir, courseId);
  const detectedSubdirs = getSubdirectories(courseDir);
  const { hiddenWeeks, hiddenTopics } = readHiddenCatalogEntries(courseDir);
  const weekFolderNames = detectedSubdirs.filter((name) => {
    if (name.startsWith('_') || name.startsWith('.')) return false;
    if (hiddenWeeks.has(name)) return false;
    const sub = getSubdirectories(join(courseDir, name));
    return sub.some((s) => SCANNER_CONSTANTS.SECTIONS.includes(s as SectionType));
  });

  const found = weekFolderNames.flatMap((weekKey) => scanWeekTopics(courseDir, weekKey));
  const seen = new Set(found.map(topicKey));
  const fileTopics = catalogFileTopics(courseDir).filter((topic) => !hiddenWeeks.has(topic.weekKey) && !seen.has(topicKey(topic)));
  return [...found, ...fileTopics].filter((topic) => !hiddenTopics.has(topicKey(topic)));
}

const topicKey = (topic: ScannedTopic): string => `${topic.weekKey}/${topic.section}/${topic.topicId}`;

// A file lesson (PDF, slides, video or link) keeps its files list in catalog.json and has nothing in its folder, so a
// copy that drops empty folders (git, a zip) would lose it. catalog.json alone is enough to bring it back.
function catalogFileTopics(courseDir: string): ScannedTopic[] {
  const catalog = readCatalog(courseDir);
  const topics: ScannedTopic[] = [];
  for (const [weekKey, week] of Object.entries(catalog)) {
    if (isSkippedName(weekKey)) continue;
    for (const section of SCANNER_CONSTANTS.SECTIONS) topics.push(...sectionFileTopics(weekKey, week, section));
  }
  return topics;
}

const isFileLessonEntry = (item: CatalogItem): item is CatalogItem & { id: string } =>
  Array.isArray(item.attachments) && typeof item.id === 'string' && !isSkippedName(item.id);

function sectionFileTopics(weekKey: string, week: unknown, section: SectionType): ScannedTopic[] {
  return listedItems(week, section).filter(isFileLessonEntry).map((item) => ({ weekKey, section, topicId: item.id }));
}

type CatalogItem = { id?: unknown; attachments?: unknown };

function listedItems(week: unknown, section: SectionType): CatalogItem[] {
  const items = (week as Record<string, unknown> | null)?.[section];
  return Array.isArray(items) ? items.filter((item): item is CatalogItem => Boolean(item) && typeof item === 'object') : [];
}

function readCatalog(courseDir: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(courseDir, 'catalog.json'), 'utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

// True when catalog.json lists the topic as a file lesson.
function isCatalogFileTopic(courseDir: string, topic: ScannedTopic): boolean {
  return catalogFileTopics(courseDir).some((listed) => topicKey(listed) === topicKey(topic));
}

const isSkippedName = (name: string): boolean => name.startsWith('_') || name.startsWith('.');

// What scanCourseTopics would say about one lecture, without scanning the whole course: its folder exists, its names are
// not skipped, and catalog.json does not hide it or its week.
export function isTopicListed(courseId: string, topic: ScannedTopic, baseDataDir: string): boolean {
  const courseDir = join(baseDataDir, courseId);
  if (!SCANNER_CONSTANTS.SECTIONS.includes(topic.section)) return false;
  if (isSkippedName(topic.weekKey) || isSkippedName(topic.topicId)) return false;
  if (!existsSync(join(courseDir, topic.weekKey, topic.section, topic.topicId)) && !isCatalogFileTopic(courseDir, topic)) return false;
  const { hiddenWeeks, hiddenTopics } = readHiddenCatalogEntries(courseDir);
  return !hiddenWeeks.has(topic.weekKey) && !hiddenTopics.has(`${topic.weekKey}/${topic.section}/${topic.topicId}`);
}
