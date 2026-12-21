import { textOf } from '@core/shared/valueHelpers';
/** What a multi-canvas PDF contains, in reading order: canvas topics and the PDF and PowerPoint files of document topics, each introduced by a divider page. */
export type ExportSection =
  | { kind: 'cover'; title: string; subtitle: string }
  | { kind: 'week'; title: string; kicker: string }
  | { kind: 'topic'; sceneId: string; title: string; kicker: string }
  | { kind: 'files'; files: ExportFile[]; title: string; kicker: string };

/** A document attached to a lesson that the PDF can show page by page (a PDF or a PowerPoint deck). */
export interface ExportFile { name: string; type: string; filePath: string }
const PRINTABLE_FILE_TYPES = ['pdf', 'pptx'];

interface PlanTopic { id: string; title?: unknown; kind?: string; attachments?: ExportFile[] }
interface PlanWeek { title?: unknown; lectures: PlanTopic[]; practice: PlanTopic[] }
export interface PlanCourse { title?: unknown; subtitle?: unknown; catalog: Record<string, PlanWeek> }

type Resolve = (value?: unknown) => string;

const printableFiles = (topic: PlanTopic): ExportFile[] =>
  (topic.attachments ?? []).filter((file) => PRINTABLE_FILE_TYPES.includes(file.type));

function weekSections(week: PlanWeek, resolve: Resolve, weekLabel: string): ExportSection[] {
  const topics = [...week.lectures, ...week.practice].filter((topic) => topic.kind === 'canvas' || (topic.kind === 'file' && printableFiles(topic).length > 0));
  if (topics.length === 0) return [];
  const weekTitle = textOf(week.title, resolve);
  return [
    { kind: 'week', title: weekTitle, kicker: weekLabel },
    ...topics.map((topic, i): ExportSection => {
      const common = { title: textOf(topic.title, resolve), kicker: `${weekTitle} · ${i + 1} / ${topics.length}` };
      return topic.kind === 'file' ? { kind: 'files', files: printableFiles(topic), ...common } : { kind: 'topic', sceneId: topic.id, ...common };
    }),
  ];
}

/** The whole course (cover first), or just `onlyWeekKey`'s week. Catalog order is the course order. */
export function planExport(course: PlanCourse, resolve: Resolve, weekLabel: string, onlyWeekKey?: string): ExportSection[] {
  const weeks = Object.entries(course.catalog).filter(([key]) => !onlyWeekKey || key === onlyWeekKey);
  const body = weeks.flatMap(([, week]) => weekSections(week, resolve, weekLabel));
  if (onlyWeekKey || body.length === 0) return body;
  return [{ kind: 'cover', title: textOf(course.title, resolve), subtitle: textOf(course.subtitle, resolve) }, ...body];
}
