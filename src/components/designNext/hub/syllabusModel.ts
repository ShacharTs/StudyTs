import type { Visit, VisitPosition } from '../../../core/shared/visitHistory';

/** How far you got in one topic, from the visit history. Figma: TopicRow `State`. */
export interface TopicProgress {
  position?: VisitPosition;
  /** You reached the last step or page. */
  done: boolean;
}

export interface SyllabusProgress {
  /** Topics you opened at least once, by id. */
  topics: Record<string, TopicProgress>;
  /** The topic you opened last in this course: TopicRow `State=Current`. */
  currentTopicId?: string;
  /** When you last opened any topic of this course (ms since epoch). */
  lastStudied?: number;
}

export const EMPTY_PROGRESS: SyllabusProgress = { topics: {} };

const isDone = (position?: VisitPosition): boolean =>
  position?.total !== undefined && position.total > 0 && position.index + 1 >= position.total;

/** Pure. Visits are newest first, so the first visit of the course is the current topic and the last studied time. */
export function buildSyllabusProgress(courseId: string, visits: Visit[]): SyllabusProgress {
  const progress: SyllabusProgress = { topics: {} };
  for (const visit of visits) {
    if (visit.courseId !== courseId || progress.topics[visit.topicId]) continue;
    if (!progress.currentTopicId) {
      progress.currentTopicId = visit.topicId;
      progress.lastStudied = visit.at;
    }
    progress.topics[visit.topicId] = { position: visit.position, done: isDone(visit.position) };
  }
  return progress;
}

/** How many of these topic ids you opened. Figma: WeekGroupHeader `Opened` ("2/5"). */
export function countOpened(progress: SyllabusProgress, topicIds: string[]): number {
  return topicIds.filter((id) => progress.topics[id]).length;
}
