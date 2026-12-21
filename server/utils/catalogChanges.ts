// Which lectures a catalog.json write touched, so the content store re-imports those rows and not the whole course.
import type { ScannedTopic } from '../../prisma/catalogScanner.js';

type Section = ScannedTopic['section'];
type CatalogWeek = { title?: unknown; hidden?: unknown } & Partial<Record<Section, Array<{ id?: unknown; [key: string]: unknown }>>>;
export type CatalogFile = Record<string, CatalogWeek | undefined>;

const SECTIONS: Section[] = ['lectures', 'practice'];
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// Entry id to its JSON text, for one section of one week.
function entriesOf(week: CatalogWeek | undefined, section: Section): Map<string, string> {
  const entries = Array.isArray(week?.[section]) ? week[section] : [];
  return new Map(entries.filter((e) => typeof e?.id === 'string').map((e) => [e.id as string, JSON.stringify(e)]));
}

// Lectures of one section whose entry was added, removed or edited (title, description, hidden).
function changedInSection(weekKey: string, section: Section, before?: CatalogWeek, after?: CatalogWeek): ScannedTopic[] {
  const old = entriesOf(before, section);
  const next = entriesOf(after, section);
  const ids = [...new Set([...old.keys(), ...next.keys()])];
  return ids.filter((id) => old.get(id) !== next.get(id)).map((topicId) => ({ weekKey, section, topicId }));
}

// A week that is gone, hidden, shown or retitled: rare, and it can change lectures the catalog does not list.
const weekItselfChanged = (before?: CatalogWeek, after?: CatalogWeek): boolean =>
  !after || !same(before?.hidden, after.hidden) || (before !== undefined && !same(before.title, after.title));

// One week's touched lectures, or null when the week itself changed. A new week needs no more: importing its lectures
// creates its row with its title.
function changedInWeek(weekKey: string, before?: CatalogWeek, after?: CatalogWeek): ScannedTopic[] | null {
  if (weekItselfChanged(before, after)) return null;
  return SECTIONS.flatMap((section) => changedInSection(weekKey, section, before, after));
}

// The lectures to re-import after a catalog went from `before` to `after`, or null to re-import the whole course.
export function changedCatalogLectures(before: CatalogFile, after: CatalogFile): ScannedTopic[] | null {
  const topics: ScannedTopic[] = [];
  for (const weekKey of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const week = changedInWeek(weekKey, before[weekKey], after[weekKey]);
    if (!week) return null;
    topics.push(...week);
  }
  return topics;
}
