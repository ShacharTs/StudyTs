/** Whether this account already has Exam Studio data, for the Study tab attention count. */
import { useEffect, useState } from 'react';
import { listBanks, listGeneratedExams, type ExamBankListEntry, type ExamBankListItem, type GeneratedExamSummary } from './shared/examStudioApi';

export interface ExamStudioDataState {
  ready: boolean;
  hasData: boolean;
  // Redo plus Answered wrong questions of the course: the tab badge shows it only when it is above zero.
  attentionCount: number;
}

interface LoadedLists {
  banks: ExamBankListEntry[];
  exams: GeneratedExamSummary[];
}

// A bank that failed to load has no source; it still counts as a file the user can delete, but not as studio data.
function isValidBank(entry: ExamBankListEntry): entry is ExamBankListItem {
  return 'source' in entry;
}

function deriveHasData(lists: LoadedLists, courseId?: string): boolean {
  const hasBank = lists.banks.some((entry) => isValidBank(entry) && (!courseId || entry.source.courseId === courseId));
  // Practice exams are not tied to a course, so they only count for the account-wide check.
  return hasBank || (!courseId && lists.exams.length > 0);
}

// Each bank counts its questions once already, and a question belongs to one bank, so the sum is exact.
function attentionOf(lists: LoadedLists, courseId?: string): number {
  let count = 0;
  for (const entry of lists.banks) {
    if (!isValidBank(entry) || (courseId && entry.source.courseId !== courseId)) continue;
    count += entry.reviewCount ?? 0;
  }
  return count;
}

/** Loads once on mount. The list is kept in state so a different courseId is answered without refetching. */
export function useHasExamStudioData(courseId?: string): ExamStudioDataState {
  const [lists, setLists] = useState<LoadedLists | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listBanks(), listGeneratedExams()]).then(
      ([banks, exams]) => {
        if (!cancelled) setLists({ banks, exams });
      },
      () => {
        // A failed check must not block the page: the flag still governs, and no data means the old view stays.
        if (!cancelled) setLists({ banks: [], exams: [] });
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  if (!lists) return { ready: false, hasData: false, attentionCount: 0 };
  return { ready: true, hasData: deriveHasData(lists, courseId), attentionCount: attentionOf(lists, courseId) };
}
