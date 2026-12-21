import { isStepSpec } from '@core/validation/visualSpec/visualSpecKind';
import type { TopicAttachment } from './shared/topicAttachment';
/**
 * Dynamic module loader for topic content.
 * Fetches from the backend API instead of import.meta.glob, so content changes need no HMR reload.
 */

import { CanvasScene } from './types/canvasScene';
import type { LocalizedValue } from '../i18n/localizedValue';
import type { VisualSpec } from './types/visualSpec';
import { API_PATHS } from './shared/apiPaths';
import { apiJson } from './apiClient';
import { isRecord } from './shared/valueHelpers';
import { stageForScreen, viewBoxOf } from './shared/stageSize';

export type TopicContent =
  | { type: 'canvas'; id: string; title: string | LocalizedValue; scene: CanvasScene }
  | { type: 'visual'; id: string; title: string | LocalizedValue; spec: VisualSpec }
  | { type: 'file'; id: string; title: string | LocalizedValue; attachments: TopicAttachment[] };

// Lightweight catalog type (matches API response shape)
export interface TopicCatalogEntry {
  id: string;
  title: string | LocalizedValue;
  description: string | LocalizedValue;
  contentUrl: string;
  /** Which viewer the topic opens: the canvas editor or the step player. Absent for older data. */
  kind?: 'canvas' | 'stepPlayer' | 'file';
  /** Lecture documents attached to the topic. Absent for topics without any. */
  attachments?: TopicAttachment[];
}

export interface WeekCatalogAPI {
  title: string | LocalizedValue;
  lectures: TopicCatalogEntry[];
  practice: TopicCatalogEntry[];
}

export interface CourseDefinitionAPI {
  id: string;
  /** Old courses carry a code (CS-305). New ones do not get one; nothing displays it. */
  code?: string;
  title: string | LocalizedValue;
  subtitle: string | LocalizedValue;
  description: string | LocalizedValue;
  icon: string;
  color: string;
  accent: string;
  badge: string | LocalizedValue;
  textColor?: string;
  catalog: Record<string, WeekCatalogAPI>;
}

// There is no separate practice list any more: a lesson is a lesson. Courses saved with one keep every topic, now in lectures.
function foldPracticeIntoLectures(data: Record<string, CourseDefinitionAPI>): Record<string, CourseDefinitionAPI> {
  for (const course of Object.values(data)) {
    for (const week of Object.values(course.catalog ?? {})) {
      if (week.practice?.length) week.lectures = [...week.lectures, ...week.practice];
      week.practice = [];
    }
  }
  return data;
}

const CONTENT_TIMEOUT_MS = 30000;

let cachedRegistry: Record<string, CourseDefinitionAPI> | null = null;

/**
 * Fetch the full course catalog from the backend API.
 * Cached after first fetch — call `clearRegistryCache()` to refresh.
 */
export async function fetchRegistry(): Promise<Record<string, CourseDefinitionAPI>> {
  if (cachedRegistry) return cachedRegistry;

  const data = await apiJson<Record<string, CourseDefinitionAPI>>(API_PATHS.registry, undefined, {
    failure: (res) => `Failed to fetch registry: ${res.status}`,
  });
  cachedRegistry = foldPracticeIntoLectures(data);
  return cachedRegistry;
}

export function clearRegistryCache(): void {
  cachedRegistry = null;
}

// Locate a topic entry across the full registry or within a specific course.
function findTopic(
  registry: Record<string, CourseDefinitionAPI>,
  topicId: string,
  courseId?: string,
): TopicCatalogEntry | undefined {
  const courses = courseId && registry[courseId] ? [registry[courseId]] : Object.values(registry);

  for (const course of courses) {
    for (const week of Object.values(course.catalog)) {
      const match = [...week.lectures, ...week.practice].find((t) => t.id === topicId);
      if (match) return match;
    }
  }
  return undefined;
}

/** Which week and section of a course a topic sits in (needed to address it for editing). */
export function findTopicLocation(
  registry: Record<string, CourseDefinitionAPI>,
  courseId: string,
  topicId: string,
): { weekKey: string; section: 'lectures' | 'practice' } | null {
  for (const [weekKey, week] of Object.entries(registry[courseId]?.catalog ?? {})) {
    if (week.lectures.some((topic) => topic.id === topicId)) return { weekKey, section: 'lectures' };
    if (week.practice.some((topic) => topic.id === topicId)) return { weekKey, section: 'practice' };
  }
  return null;
}


function isVisualSpec(model: unknown): model is VisualSpec {
  return (
    isRecord(model) &&
    'viewBox' in model &&
    Array.isArray(model.elements) && (isStepSpec(model) || (Array.isArray(model.motions) && Array.isArray(model.narrations)))
  );
}

/**
 * Loads topic content from the backend API.
 * Replaces the old import.meta.glob-based loader.
 */
export async function loadTopicContent(
  topicId: string,
  courseId?: string,
): Promise<TopicContent> {
  const foundTopic = findTopic(await fetchRegistry(), topicId, courseId);
  if (!foundTopic) throw new Error(`Topic not found: ${topicId}`);

  // A lesson that has not arrived after this long is reported as a failure instead of loading forever.
  const data = await apiJson<{ id: string; scene?: unknown; attachments?: unknown; model?: unknown }>(foundTopic.contentUrl, { signal: AbortSignal.timeout(CONTENT_TIMEOUT_MS) }, {
    failure: (res) => `Failed to load content for ${topicId}: ${res.status}`,
  });

  if (data.scene) return { type: 'canvas', id: data.id, title: foundTopic.title, scene: data.scene as CanvasScene };
  if (Array.isArray(data.attachments)) {
    return { type: 'file', id: data.id, title: foundTopic.title, attachments: data.attachments as TopicAttachment[] };
  }
  const model = data.model;
  if (isVisualSpec(model)) {
    return { type: 'visual', id: data.id, title: foundTopic.title, spec: model };
  }
  // A lesson that was just created has no model yet; it opens as an empty one instead of failing.
  if (foundTopic.kind === 'stepPlayer' && model == null) {
    const viewBox = viewBoxOf(stageForScreen(globalThis.screen?.width, globalThis.screen?.height));
    return { type: 'visual', id: data.id, title: foundTopic.title, spec: { id: topicId, viewBox, elements: [], motions: [], narrations: [] } };
  }
  throw new Error(`Topic ${topicId} is not a visual lesson`);
}
