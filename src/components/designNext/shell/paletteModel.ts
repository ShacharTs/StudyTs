import type { CourseDefinitionAPI } from '../../../core/courseDataLoader';
import type { Visit } from '../../../core/shared/visitHistory';

export const MAX_RESULTS = 30;
const RECENT_LIMIT = 5;

export type PaletteGroup = 'courses' | 'topics' | 'actions';

export interface PaletteItem {
  id: string;
  group: PaletteGroup;
  label: string;
  /** Where a topic lives: "Course · Week". */
  hint?: string;
  /** The number printed in the sidebar (01, P1). */
  number?: string;
  run: () => void;
}

export interface PaletteAction {
  id: string;
  label: string;
  run: () => void;
}

interface BuildInput {
  registry: Record<string, CourseDefinitionAPI>;
  localize: (value?: unknown) => string;
  visits: Visit[];
  openTopic: (courseId: string, topicId: string) => void;
  openCourse: (courseId: string) => void;
  /** Only actions the app really has. The model never adds one. */
  actions: PaletteAction[];
}

const pad = (index: number): string => (index < 9 ? `0${index + 1}` : `${index + 1}`);

/** Pure. Flattens the registry into searchable items so the palette, a future search page and tests read the same list. */
export function buildPaletteItems({ registry, localize, openTopic, openCourse, actions }: BuildInput): PaletteItem[] {
  const courses: PaletteItem[] = [];
  const topics: PaletteItem[] = [];
  for (const course of Object.values(registry)) {
    const courseTitle = localize(course.title);
    courses.push({ id: `course:${course.id}`, group: 'courses', label: courseTitle, run: () => openCourse(course.id) });
    for (const week of Object.values(course.catalog)) {
      const hint = `${courseTitle} · ${localize(week.title)}`;
      const add = (id: string, title: unknown, number: string) =>
        topics.push({ id: `topic:${course.id}:${id}`, group: 'topics', label: localize(title), hint, number, run: () => openTopic(course.id, id) });
      week.lectures.forEach((topic, index) => add(topic.id, topic.title, pad(index)));
      week.practice.forEach((topic, index) => add(topic.id, topic.title, `P${index + 1}`));
    }
  }
  return [...courses, ...topics, ...actions.map((a): PaletteItem => ({ id: `action:${a.id}`, group: 'actions', label: a.label, run: a.run }))];
}

// Lower is better: a number or prefix hit beats a word start, which beats a substring in the label, which beats a hint-only match.
function score(item: PaletteItem, query: string): number | null {
  const label = item.label.toLowerCase();
  if (item.number && item.number.toLowerCase() === query) return 0;
  if (label.startsWith(query)) return 1;
  if (label.split(/[\s/·-]+/).some((word) => word.startsWith(query))) return 2;
  if (label.includes(query)) return 3;
  if (item.hint?.toLowerCase().includes(query)) return 4;
  return null;
}

const GROUP_ORDER: Record<PaletteGroup, number> = { courses: 1, topics: 2, actions: 3 };

/** Pure. Empty query: recent topics first, then the rest in group order. Otherwise best matches first, capped. */
export function rankItems(items: PaletteItem[], rawQuery: string, visits: Visit[]): PaletteItem[] {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    const recent = visits
      .slice(0, RECENT_LIMIT)
      .map((visit) => items.find((item) => item.id === `topic:${visit.courseId}:${visit.topicId}`))
      .filter((item): item is PaletteItem => Boolean(item));
    const rest = items.filter((item) => !recent.includes(item)).sort((a, b) => GROUP_ORDER[a.group] - GROUP_ORDER[b.group]);
    return [...recent, ...rest].slice(0, MAX_RESULTS);
  }
  return items
    .map((item) => ({ item, value: score(item, query) }))
    .filter((entry): entry is { item: PaletteItem; value: number } => entry.value !== null)
    .sort((a, b) => a.value - b.value || GROUP_ORDER[a.item.group] - GROUP_ORDER[b.item.group])
    .map((entry) => entry.item)
    .slice(0, MAX_RESULTS);
}
