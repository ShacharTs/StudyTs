import type { ScannedTopic } from '../../prisma/catalogScanner.js';

// Which files under data/ the hot-reseed watcher reacts to. Only the JSON files that prisma/seed.ts reads can change
// the database. Uploaded assets, new folders, and mcp-servers.json writes must not trigger a re-import.
const SEED_FILE_NAMES = new Set(['course.json', 'catalog.json', 'scene.json', 'content.json', 'model.json']);

// True when a change to `filename` (relative to data/, either separator) can change what the seed reads.
export function isSeedRelevantChange(filename: string): boolean {
  const base = filename.split(/[\\/]/).pop() ?? '';
  return SEED_FILE_NAMES.has(base);
}

// The course a changed file belongs to: its first folder under data/.
export function changedCourseId(filename: string): string {
  return filename.split(/[\\/]/)[0];
}

const LECTURE_SECTIONS = new Set(['lectures', 'practice']);

// The lecture a changed file belongs to (<course>/<week>/<section>/<lecture>/<file>.json), or null for a course-level
// file such as course.json or catalog.json, which can change any lecture of the course.
export function changedLecture(filename: string): ScannedTopic | null {
  const parts = filename.split(/[\\/]/);
  if (parts.length !== 5 || !LECTURE_SECTIONS.has(parts[2])) return null;
  return { weekKey: parts[1], section: parts[2] as ScannedTopic['section'], topicId: parts[3] };
}

// Re-imports waiting for the watcher's debounce, per course: the changed lectures, or null once a course-level file
// changed and the whole course has to be imported.
export type PendingImports = Map<string, Map<string, ScannedTopic> | null>;

export function addPendingChange(pending: PendingImports, filename: string): void {
  const courseId = changedCourseId(filename);
  const lecture = changedLecture(filename);
  const lectures = pending.get(courseId);
  if (!lecture || lectures === null) {
    pending.set(courseId, null);
    return;
  }
  const next = lectures ?? new Map<string, ScannedTopic>();
  next.set(`${lecture.weekKey}/${lecture.section}/${lecture.topicId}`, lecture);
  pending.set(courseId, next);
}
