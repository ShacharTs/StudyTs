import type { CourseDefinitionAPI } from '../../../core/courseDataLoader';
import type { Visit } from '../../../core/shared/visitHistory';
import { findTopic, type LobbyResume } from './lobbyModel';

export interface ResumeCards {
  /** The topic you opened last in the lecture sections. */
  lecture?: LobbyResume;
  /** The topic you opened last in the practice sections. */
  practice?: LobbyResume;
  /** AI answers not checked yet; absent at zero. */
  attention?: number;
}

/** Pure. A course page shows what to continue and what needs a look; no history and no attention gives an empty object, so no strip. */
export function buildResumeCards(
  course: CourseDefinitionAPI,
  visits: Visit[],
  attentionCount: number,
  localize: (value?: unknown) => string,
): ResumeCards {
  const cards: ResumeCards = {};
  for (const visit of visits) {
    const found = visit.courseId === course.id ? findTopic(course, visit.topicId) : undefined;
    if (!found) continue;
    const slot = found.section === 'lectures' ? 'lecture' : 'practice';
    // Visits are newest first, so the first one seen for each slot is the latest.
    if (!cards[slot]) cards[slot] = { topicId: visit.topicId, title: localize(found.entry.title), section: found.section, position: visit.position };
  }
  if (attentionCount > 0) cards.attention = attentionCount;
  return cards;
}
