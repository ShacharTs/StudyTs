import { readVisits } from '@core/shared/visitHistory';

/** The course the rail's Exams icon opens: the one in view, else the last one visited, else the first in the list. '' when there are none. */
export function examsCourseOf(registry: Record<string, unknown>, activeCourseId: string): string {
  if (activeCourseId && registry[activeCourseId]) return activeCourseId;
  const visited = readVisits().find((visit) => registry[visit.courseId]);
  return visited?.courseId ?? Object.keys(registry)[0] ?? '';
}
