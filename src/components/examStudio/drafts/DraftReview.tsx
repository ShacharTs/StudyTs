/** Files whose questions wait for review: one card each, and the review that decides which questions enter the bank. */
import { useCallback, useEffect, useState } from 'react';
import { sendDraftAccept, sendDraftDiscard, fetchDraft, fetchWaitingDrafts, type WaitingDraft } from '../shared/examStudioApi';
import { DraftFile } from './DraftFile';
import { useStudyText, type StudyLabels } from '../shared/studyLabels';
import { Button } from '@components/designNext/ui/Button';
import css from '../shared/session.module.css';
import { areaLog } from '../../../core/logger';

const examsLog = areaLog('exams');

export interface DraftReviewProps {
  courseId: string;
  labels: StudyLabels;
  // Changes when an import finishes or a source is removed, so the list is read again.
  version: string;
  onAdded: (slug: string) => void;
}

export function DraftReview({ courseId, labels, version, onAdded }: DraftReviewProps) {
  const t = useStudyText();
  const [files, setFiles] = useState<WaitingDraft[]>([]);
  const [openSlug, setOpenSlug] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [listFailed, setListFailed] = useState(false);

  const reload = useCallback(async () => {
    try {
      const found = await fetchWaitingDrafts(courseId);
      setFiles(Array.isArray(found) ? found : []);
      setListFailed(false);
    } catch (error) {
      examsLog.warn('Reading the waiting drafts failed', undefined, error);
      setListFailed(true);
    }
  }, [courseId]);
  useEffect(() => {
    void reload();
  }, [reload, version]);

  const open = files.find((file) => file.slug === openSlug);
  if (files.length === 0 && message === '' && !listFailed) return null;
  return (
    <div className={css.stack}>
      {listFailed && <p className={css.errorText} role="alert">{t('draftListFailed')}</p>}
      {message !== '' && <p className={css.muted} role="status">{message}</p>}
      {files.map((file) => (
        <div key={file.slug} className={`${css.cardFlat} ${css.cardHead}`}>
          <div>
            <b dir="auto">{file.filename}</b>
            <p className={css.warnText}>{t('draftWaiting', { count: file.count })}</p>
          </div>
          <Button variant="primary" onClick={() => { setMessage(''); setOpenSlug(file.slug); }}>{t('draftReview')}</Button>
        </div>
      ))}
      {open && (
        <DraftFile
          key={open.slug}
          slug={open.slug}
          name={open.filename}
          labels={labels}
          load={fetchDraft}
          accept={sendDraftAccept}
          discard={sendDraftDiscard}
          onClose={() => setOpenSlug(null)}
          onChanged={(text, added) => {
            setMessage(text);
            if (added) onAdded(open.slug);
            void reload();
          }}
        />
      )}
    </div>
  );
}
