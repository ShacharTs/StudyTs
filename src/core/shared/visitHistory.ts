import { readPref, writePref } from '@core/shared/prefs';
import { STORAGE_KEYS } from './storageKeys';

export interface VisitPosition {
  kind: 'step' | 'page';
  /** Zero-based step index or page number the viewer stopped on. */
  index: number;
  total?: number;
}

export interface Visit {
  courseId: string;
  topicId: string;
  at: number;
  position?: VisitPosition;
}

export const MAX_VISITS = 40;
const RESERVED_TOPIC_IDS = new Set(['home', 'course-home']);

const isPosition = (value: unknown): value is VisitPosition => {
  const p = value as VisitPosition | null;
  return Boolean(p) && (p!.kind === 'step' || p!.kind === 'page') && typeof p!.index === 'number' && (p!.total === undefined || typeof p!.total === 'number');
};

function isVisit(value: unknown): value is Visit {
  const v = value as Visit | null;
  return Boolean(v) && typeof v!.courseId === 'string' && typeof v!.topicId === 'string' && typeof v!.at === 'number';
}

export function readVisits(): Visit[] {
  const raw = readPref(STORAGE_KEYS.visitHistory);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isVisit).map((v) => (isPosition(v.position) ? v : { courseId: v.courseId, topicId: v.topicId, at: v.at }));
  } catch {
    // Corrupt history only costs the resume hints, so it reads as empty.
    return [];
  }
}

/** Pure: puts the visit first, drops its older copy, keeps the saved position of that copy, and caps the list. */
export function nextVisits(list: Visit[], visit: Visit): Visit[] {
  const previous = list.find((v) => v.courseId === visit.courseId && v.topicId === visit.topicId);
  const merged: Visit = { ...visit, position: visit.position ?? previous?.position };
  if (!merged.position) delete merged.position;
  const rest = list.filter((v) => v !== previous);
  return [merged, ...rest].slice(0, MAX_VISITS);
}

function write(visits: Visit[]): void {
  writePref(STORAGE_KEYS.visitHistory, JSON.stringify(visits));
}

export function recordVisit(courseId: string, topicId: string, now: number = Date.now()): void {
  if (!courseId || !topicId || RESERVED_TOPIC_IDS.has(topicId)) return;
  write(nextVisits(readVisits(), { courseId, topicId, at: now }));
}

export function recordPosition(courseId: string, topicId: string, position: VisitPosition): void {
  const visits = readVisits();
  const target = visits.find((v) => v.courseId === courseId && v.topicId === topicId);
  if (!target) return;
  write(visits.map((v) => (v === target ? { ...v, position } : v)));
}
