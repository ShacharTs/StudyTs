import type { CourseDefinitionAPI, TopicCatalogEntry } from '../../../core/courseDataLoader';

type Catalog = CourseDefinitionAPI['catalog'];
type Localize = (value?: unknown) => string;

const pad = (index: number): string => (index < 9 ? `0${index + 1}` : `${index + 1}`);

// The numbers printed in the sidebar (01, 02, P1) are searchable, so "p2" jumps to the second practice.
function matchTopics(topics: TopicCatalogEntry[], query: string, localize: Localize, label: (index: number) => string): TopicCatalogEntry[] {
  return topics.filter((topic, index) => localize(topic.title).toLowerCase().includes(query) || label(index).toLowerCase() === query);
}

/** Pure. Narrows a course catalog to the topics a typed query matches; a matching week title keeps its whole week. */
export function filterCatalog(catalog: Catalog, rawQuery: string, localize: Localize): Catalog {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return catalog;
  const out: Catalog = {};
  for (const [weekKey, week] of Object.entries(catalog)) {
    if (localize(week.title).toLowerCase().includes(query)) {
      out[weekKey] = week;
      continue;
    }
    const lectures = matchTopics(week.lectures, query, localize, pad);
    const practice = matchTopics(week.practice, query, localize, (index) => `P${index + 1}`);
    if (lectures.length > 0 || practice.length > 0) out[weekKey] = { ...week, lectures, practice };
  }
  return out;
}
