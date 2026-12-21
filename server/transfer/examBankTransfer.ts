/** A course's question banks inside a course ZIP: the Study for exams backup of that course, restored on import. */
import { buildBackup, restoreBackup, type CourseBackup } from '../exams/courseBackup.js';
import { isRecord } from '../../src/core/shared/valueHelpers.js';
import { scopedLog } from '../utils/log.js';
import type { PlannedCourse } from './importPlanner.js';

const transferLog = scopedLog('transfer');

/** The banks of each course, left out for a course that has none. */
export async function examBanksOf(courseIds: string[]): Promise<Record<string, CourseBackup>> {
  const out: Record<string, CourseBackup> = {};
  for (const id of courseIds) {
    const backup = await buildBackup(id);
    if (backup.banks.length > 0) out[id] = backup;
  }
  return out;
}

// A course imported under another id (a copy beside the original) takes its banks along, under names of their own.
function retarget(raw: unknown, planned: PlannedCourse): unknown {
  if (!isRecord(raw) || !Array.isArray(raw.banks) || planned.targetId === planned.sourceId) return raw;
  const suffix = `-${planned.targetId}`;
  const banks = raw.banks.map((entry) => {
    if (!isRecord(entry) || !isRecord(entry.bank) || !isRecord(entry.bank.source)) return entry;
    const slug = `${String(entry.slug).slice(0, 120 - suffix.length)}${suffix}`;
    return { ...entry, slug, bank: { ...entry.bank, source: { ...entry.bank.source, courseId: planned.targetId } } };
  });
  return { ...raw, courseId: planned.targetId, banks };
}

export interface ExamImportResult {
  questionSets: number;
  problems: string[];
}

/** Restores the banks of the imported courses. A replaced course replaces its banks too; otherwise a bank that is
 *  already here stays as it is. A bad bank file is reported, never a reason to undo the course import. */
export async function restoreExamBanks(courses: PlannedCourse[]): Promise<ExamImportResult> {
  const result: ExamImportResult = { questionSets: 0, problems: [] };
  for (const planned of courses) {
    const raw = planned.course.examBanks;
    if (raw === undefined) continue;
    try {
      const backup = retarget(raw, planned);
      const replace = planned.action === 'replace' && isRecord(backup) && Array.isArray(backup.banks) ? backup.banks.map((entry) => String((entry as { slug?: unknown }).slug)) : [];
      const restored = await restoreBackup(planned.targetId, backup, replace);
      result.questionSets += restored.added.length + restored.replaced.length;
    } catch (error) {
      transferLog.warn('Question banks of an imported course were not restored', { courseId: planned.targetId }, error);
      result.problems.push(`${planned.targetId}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return result;
}
