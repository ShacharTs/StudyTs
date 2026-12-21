type LocalizedText = Record<string, string | undefined>;

type UserText = string | LocalizedText;

function isUserText(value: unknown): value is UserText {
  if (typeof value === 'string') return true;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.values(value).some((text) => typeof text === 'string');
}

export function collectCourseMetaProblems(candidate: unknown): string[] {
  const problems: string[] = [];
  if (!candidate || typeof candidate !== 'object') {
    return ['course.json must contain a JSON object'];
  }
  const c = candidate as Record<string, unknown>;
  for (const key of ['id', 'code', 'icon', 'color', 'accent']) {
    if (typeof c[key] !== 'string') problems.push(`course.json missing string field '${key}'`);
  }
  for (const key of ['title', 'subtitle', 'description', 'badge']) {
    if (!isUserText(c[key])) problems.push(`course.json missing text or localized field '${key}'`);
  }
  return problems;
}
