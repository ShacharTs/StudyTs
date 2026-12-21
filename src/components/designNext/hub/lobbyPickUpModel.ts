import type { CourseDefinitionAPI } from '../../../core/courseDataLoader';
import type { Visit, VisitPosition } from '../../../core/shared/visitHistory';
import type { TopicKind } from '../../ui/topicKinds';

type Localize = (value?: unknown) => string;

/** One visited topic, with everything the lobby shows about it. */
export interface LobbyVisit {
  courseId: string;
  courseTitle: string;
  topicId: string;
  title: string;
  section: 'lectures' | 'practice';
  /** 1-based week number in catalog order. */
  week: number;
  kind: TopicKind;
  position?: VisitPosition;
}

export interface LobbyPickUpData {
  /** The topic you opened last, in any course. Figma: ContinueHero. */
  hero?: LobbyVisit;
  /** The latest practice topic, when it is not the hero. Figma: ResumeCard "Last practice". */
  practice?: LobbyVisit;
  /** The course with the most unchecked AI answers. Figma: ResumeCard tone Warn. */
  attention?: { courseId: string; courseTitle: string; count: number };
  /** Newest first, one entry per topic, at most RECENT_LIMIT. Figma: Recent list. */
  recent: LobbyVisit[];
}

export const RECENT_LIMIT = 7;

function resolveVisit(registry: Record<string, CourseDefinitionAPI>, visit: Visit, localize: Localize): LobbyVisit | undefined {
  const course = registry[visit.courseId];
  if (!course) return undefined;
  const weeks = Object.values(course.catalog);
  for (let index = 0; index < weeks.length; index += 1) {
    for (const section of ['lectures', 'practice'] as const) {
      const entry = weeks[index][section].find((topic) => topic.id === visit.topicId);
      if (!entry) continue;
      return {
        courseId: course.id,
        courseTitle: localize(course.title),
        topicId: entry.id,
        title: localize(entry.title),
        section,
        week: index + 1,
        kind: entry.kind ?? 'canvas',
        position: visit.position,
      };
    }
  }
  return undefined;
}

/** Pure. What the lobby offers to pick up. Deleted courses and topics drop out; no history gives no hero and an empty list. */
export function buildLobbyPickUp(
  registry: Record<string, CourseDefinitionAPI>,
  visits: Visit[],
  attention: Record<string, number>,
  localize: Localize,
): LobbyPickUpData {
  const resolved = visits.map((visit) => resolveVisit(registry, visit, localize)).filter((v): v is LobbyVisit => Boolean(v));
  const hero = resolved[0];
  const practice = resolved.find((v) => v.section === 'practice' && v !== hero);

  let top: LobbyPickUpData['attention'];
  for (const [courseId, count] of Object.entries(attention)) {
    const course = registry[courseId];
    if (!course || count <= 0 || (top && top.count >= count)) continue;
    top = { courseId, courseTitle: localize(course.title), count };
  }

  return { hero, practice, attention: top, recent: resolved.slice(0, RECENT_LIMIT) };
}

/** 0–1 share of the topic done, from the saved position; undefined when the total is unknown. */
export function positionProgress(position?: VisitPosition): number | undefined {
  if (!position || !position.total) return undefined;
  return Math.min(1, Math.max(0, (position.index + 1) / position.total));
}
