/** Deleting and bulk marking from the Question bank, and what the trash button and the Undo notice need afterwards. */
import { useState } from 'react';
import type { MarkPatch, TrackingLevel } from '@core/shared/examBank';
import { patchMarksMany, removeQuestion, removeQuestions } from '../shared/examStudioApi';
import { perBank } from './bulkRequests';
import type { StudyItem } from '../shared/studyModel';
import type { DeletedQuestion } from './TrashNotice';
import { areaLog } from '../../../core/logger';

const examsLog = areaLog('exams');

export interface BankChangeOptions {
  tracking: TrackingLevel;
  reloadBanks: (slugs: string[]) => unknown;
  setError: (text: string | null) => void;
  errorText: string;
  trackingOffText: string;
}

export function useBankChanges({ tracking, reloadBanks, setError, errorText, trackingOffText }: BankChangeOptions) {
  // Raised whenever the trash may hold something else, so its count is read again.
  const [trashVersion, setTrashVersion] = useState(0);
  // What the Undo notice offers to bring back.
  const [justDeleted, setJustDeleted] = useState<DeletedQuestion[] | null>(null);
  const trashChanged = () => setTrashVersion((version) => version + 1);

  const deleted = (items: StudyItem[]) => {
    trashChanged();
    setJustDeleted(items.map((item) => ({ slug: item.slug, questionId: item.question.id })));
  };

  // The reload brings the list, the counts and the Redo list up to date.
  const deleteOne = (item: StudyItem) => {
    setError(null);
    removeQuestion(item.slug, item.question.id)
      .then(() => {
        deleted([item]);
        return reloadBanks([item.slug]);
      })
      .catch((error: unknown) => {
        examsLog.warn('Deleting a question failed', undefined, error);
        setError(errorText);
      });
  };

  // The banks reload even after a failure, since the other banks of the selection may have been changed.
  const deleteMany = async (items: StudyItem[]) => {
    const run = await perBank(items, removeQuestions);
    setError(run.failed ? errorText : null);
    if (run.done.length > 0) deleted(run.done);
    await reloadBanks(run.slugs);
  };

  const markMany = async (items: StudyItem[], patch: MarkPatch) => {
    // Don't track promises that nothing is saved.
    if (tracking === 'off') return setError(trackingOffText);
    const run = await perBank(items, (slug, ids) => patchMarksMany(slug, ids, patch));
    setError(run.failed ? errorText : null);
    await reloadBanks(run.slugs);
  };

  return { trashVersion, trashChanged, justDeleted, clearJustDeleted: () => setJustDeleted(null), deleteOne, deleteMany, markMany };
}
