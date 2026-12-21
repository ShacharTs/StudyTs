import type { CourseDefinitionAPI, TopicCatalogEntry } from '../../../core/courseDataLoader';
import type { Visit, VisitPosition } from '../../../core/shared/visitHistory';

export interface LobbyResume {
  topicId: string;
  title: string;
  section: 'lectures' | 'practice';
  position?: VisitPosition;
}

export interface LobbyRow {
  id: string;
  title: string;
  description: string;
  weeks: number;
  lectures: number;
  practice: number;
  /** Lectures plus practice over every week. */
  topicTotal: number;
  /** Absent for a course never opened, or whose visited topics were all deleted. */
  resume?: LobbyResume;
  /** Absent when nothing needs attention (a zero is not shown). */
  attention?: number;
}

type Localize = (value?: unknown) => string;

export function findTopic(course: CourseDefinitionAPI, topicId: string): { entry: TopicCatalogEntry; section: 'lectures' | 'practice' } | undefined {
  for (const week of Object.values(course.catalog)) {
    const lecture = week.lectures.find((t) => t.id === topicId);
    if (lecture) return { entry: lecture, section: 'lectures' };
    const practice = week.practice.find((t) => t.id === topicId);
    if (practice) return { entry: practice, section: 'practice' };
  }
  return undefined;
}

function resumeFor(course: CourseDefinitionAPI, visits: Visit[], localize: Localize): LobbyResume | undefined {
  for (const visit of visits) {
    if (visit.courseId !== course.id) continue;
    const found = findTopic(course, visit.topicId);
    if (found) return { topicId: visit.topicId, title: localize(found.entry.title), section: found.section, position: visit.position };
  }
  return undefined;
}

// Pure so the lobby, a future search and the palette can all read the same facts.
export function buildLobbyRows(
  registry: Record<string, CourseDefinitionAPI>,
  visits: Visit[],
  attention: Record<string, number>,
  localize: Localize,
): LobbyRow[] {
  return Object.values(registry).map((course) => {
    const weeks = Object.values(course.catalog);
    const lectures = weeks.reduce((n, w) => n + w.lectures.length, 0);
    const practice = weeks.reduce((n, w) => n + w.practice.length, 0);
    const count = attention[course.id];
    return {
      id: course.id,
      title: localize(course.title),
      description: localize(course.description),
      weeks: weeks.length,
      lectures,
      practice,
      topicTotal: lectures + practice,
      resume: resumeFor(course, visits, localize),
      attention: count && count > 0 ? count : undefined,
    };
  });
}
