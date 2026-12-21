/** Says where a deleted question went and takes it back. It sticks to the bottom, so it is seen at any scroll position. */
import { useEffect, useRef, useState } from 'react';
import { restoreTrashed } from '../shared/examStudioApi';
import { fill } from '../shared/studyModel';
import { useStudyText } from '../shared/studyLabels';
import { Button } from '@components/designNext/ui/Button';
import css from '../shared/session.module.css';
import { areaLog } from '../../../core/logger';

const examsLog = areaLog('exams');

export interface DeletedQuestion {
  slug: string;
  questionId: string;
}

export interface TrashNoticeProps {
  // The last delete: one question, or a whole selection.
  deleted: DeletedQuestion[] | null;
  // The banks that got a question back.
  onRestored: (slugs: string[]) => void;
}

type Phase = 'moved' | 'restoring' | 'restored' | 'failed';

// Undoing a delete. The result is kept with the delete it belongs to, so the next delete starts fresh without remounting the live region.
function useUndo(deleted: DeletedQuestion[] | null, onRestored: (slugs: string[]) => void) {
  const [result, setResult] = useState<{ of: DeletedQuestion[]; phase: Phase } | null>(null);
  // What already came back, so trying again after a failure part way asks only for the rest.
  const back = useRef(new WeakSet<DeletedQuestion>());
  const phase: Phase = result && result.of === deleted ? result.phase : 'moved';
  const undo = async (target: DeletedQuestion[]) => {
    setResult({ of: target, phase: 'restoring' });
    const slugs = new Set<string>();
    let phaseAfter: Phase = 'restored';
    try {
      for (const entry of target.filter((one) => !back.current.has(one))) {
        await restoreTrashed(entry.slug, entry.questionId);
        back.current.add(entry);
        slugs.add(entry.slug);
      }
    } catch (error) {
      examsLog.warn('Undoing a delete failed', undefined, error);
      phaseAfter = 'failed';
    }
    setResult({ of: target, phase: phaseAfter });
    if (slugs.size > 0) onRestored([...slugs]);
  };
  return { phase, undo };
}

export function TrashNotice({ deleted, onRestored }: TrashNoticeProps) {
  const t = useStudyText();
  const region = useRef<HTMLDivElement>(null);
  const undoButton = useRef<HTMLButtonElement>(null);
  const { phase, undo } = useUndo(deleted, onRestored);

  // The deleted row took the focus with it. Scrolling is left alone: the notice is already in view.
  useEffect(() => {
    if (deleted) undoButton.current?.focus({ preventScroll: true });
  }, [deleted]);
  useEffect(() => {
    if (phase === 'restored') region.current?.focus({ preventScroll: true });
  }, [phase]);

  const count = deleted?.length ?? 0;
  const said = (one: 'trashMoved' | 'trashRestored', many: 'trashMovedMany' | 'trashRestoredMany') => (count === 1 ? t(one) : fill(t(many), { count }));

  // The region is always there, empty until needed: a region added together with its text is often not announced.
  return (
    <div ref={region} role="status" tabIndex={-1} className={deleted ? css.trashNotice : undefined}>
      {deleted && phase === 'restored' && said('trashRestored', 'trashRestoredMany')}
      {deleted && phase !== 'restored' && (
        <>
          <span>{phase === 'failed' ? t('errorGeneric') : said('trashMoved', 'trashMovedMany')}</span>
          <Button ref={undoButton} disabled={phase === 'restoring'} onClick={() => void undo(deleted)}>
            {t('trashUndo')}
          </Button>
        </>
      )}
    </div>
  );
}
