interface CourseLike {
  id: string;
  code?: string;
  catalog: Record<string, unknown>;
}

export const courseOptions = (registry: Record<string, CourseLike>): Array<{ id: string; label: string }> =>
  Object.values(registry).map((course) => ({ id: course.id, label: course.code || course.id }));

export const weekOptions = (registry: Record<string, CourseLike>, courseId: string): string[] =>
  Object.keys(registry[courseId]?.catalog ?? {}).sort();

export const slugifyTopicId = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');

/**
 * A free slug for a name: the name in lowercase letters, digits and dashes, else the fallback (a Hebrew or symbol-only name
 * has no letters to keep), with -2, -3 ... added when the slug is already taken. Used for lesson ids and project file keys.
 */
export function uniqueSlug(name: string, taken: ReadonlySet<string>, fallback: string): string {
  const base = slugifyTopicId(name) || fallback;
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

// A chosen course or week that is not in the registry (yet) falls back to the first one on offer.
export function resolvePublishChoice(registry: Record<string, CourseLike>, chosenCourse: string, chosenWeek: string) {
  const courses = courseOptions(registry);
  const courseId = courses.some((course) => course.id === chosenCourse) ? chosenCourse : (courses[0]?.id ?? '');
  const weeks = weekOptions(registry, courseId);
  const weekKey = weeks.includes(chosenWeek) ? chosenWeek : (weeks[0] ?? '');
  return { courses, courseId, weeks, weekKey };
}
