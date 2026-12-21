/** The course's deleted questions, kept 30 days, in their own window. It takes no room until there is something to bring back. */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AppDialog, AppDialogTitle } from '../../designNext/ui/AppDialog';
import { listTrash, restoreTrashed, type TrashEntry } from '../shared/examStudioApi';
import { QuestionContent } from '../shared/QuestionContent';
import { useStudyText } from '../shared/studyLabels';
import { fill } from '../shared/studyModel';
import { Button } from '@components/designNext/ui/Button';
import css from '../shared/session.module.css';
import { areaLog } from '../../../core/logger';

const examsLog = areaLog('exams');

export interface QuestionTrashProps {
  courseId: string;
  // Raised by the caller after a delete, so the count follows.
  version: number;
  now: Date;
  sourceName: (source: TrashEntry['source']) => string;
  onRestored: (slug: string) => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;
// Mirrors the server's 30 days (server/exams/bankTrash.ts); the client never imports from server/.
const daysLeft = (entry: TrashEntry, now: Date) => Math.ceil((Date.parse(entry.deletedAt) + 30 * DAY_MS - now.getTime()) / DAY_MS);
const entryKey = (entry: TrashEntry) => `${entry.slug}/${entry.question.id}/${entry.deletedAt}`;

interface TrashRowProps {
  entry: TrashEntry;
  textId: string;
  now: Date;
  source: string;
  busy: boolean;
  onRestore: () => void;
}

function TrashRow({ entry, textId, now, source, busy, onRestore }: TrashRowProps) {
  const t = useStudyText();
  const left = daysLeft(entry, now);
  const labels = { code: t('studyContentCode'), figure: t('studyContentFigure') };
  const type = t(entry.question.type === 'multipleChoice' ? 'runChoice' : 'runOpen');
  return (
    <li>
      <div>
        {/* The direction is set on an inner span, so the line still starts on the same side as the line under it. */}
        <div id={textId}><span dir="auto"><QuestionContent text={entry.question.text} inline labels={labels} /></span></div>
        <span className={css.muted}>{`${type} · ${source} · ${left > 1 ? fill(t('trashDaysLeft'), { count: left }) : t('trashLastDay')}`}</span>
      </div>
      <Button aria-describedby={textId} disabled={busy} onClick={onRestore}>
        {t('trashRestore')}
      </Button>
    </li>
  );
}

type Outcome = 'restored' | 'failed' | null;

export function QuestionTrash({ courseId, version, now, sourceName, onRestored }: QuestionTrashProps) {
  const t = useStudyText();
  const rowId = useId();
  const closeButton = useRef<HTMLButtonElement>(null);
  const [entries, setEntries] = useState<TrashEntry[]>([]);
  const [open, setOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);

  const load = useCallback(() => listTrash(courseId).then((reply) => setEntries(reply.entries)), [courseId]);
  useEffect(() => {
    // The count is an extra on this view, so a failed read is logged and the bank stays usable.
    load().catch((error: unknown) => examsLog.warn('Reading the trash failed', undefined, error));
  }, [load, version]);

  const restore = async (entry: TrashEntry) => {
    setRestoring(true);
    setOutcome(null);
    try {
      await restoreTrashed(entry.slug, entry.question.id);
      onRestored(entry.slug);
      await load();
      setOutcome('restored');
      // The pressed button leaves with its row; without this the focus drops out of the window.
      closeButton.current?.focus();
    } catch (error) {
      examsLog.warn('Restoring a question failed', undefined, error);
      setOutcome('failed');
    } finally {
      setRestoring(false);
    }
  };

  const close = () => {
    setOpen(false);
    setOutcome(null);
  };

  // The window stays after the last restore, so its result can be read.
  if (entries.length === 0 && !open) return null;
  return (
    <>
      {entries.length > 0 && (
        <button type="button" className={css.ghost} aria-haspopup="dialog" onClick={() => setOpen(true)}>
          {t('trashButton')}<span className={css.segmentCount}> {entries.length}</span>
        </button>
      )}
      {open && (
        <AppDialog open onOpenChange={close} width={640} initialFocus="dialog">
          <div className={css.settings}>
            <AppDialogTitle className={css.cardTitle}>{t('trashList')}</AppDialogTitle>
            <p className={css.muted}>{t('trashNote')}</p>
            <p className={css.muted} role="status">{outcome === 'restored' ? t('trashRestored') : ''}</p>
            {outcome === 'failed' && <p className={css.errorText} role="alert">{t('errorGeneric')}</p>}
            {entries.length > 0 && (
              <ul className={`${css.list} ${css.trashList}`}>
                {entries.map((entry, position) => (
                  <TrashRow
                    key={entryKey(entry)}
                    entry={entry}
                    textId={`${rowId}-${position}`}
                    now={now}
                    source={sourceName(entry.source)}
                    busy={restoring}
                    onRestore={() => void restore(entry)}
                  />
                ))}
              </ul>
            )}
            <div className={css.rowEnd}>
              <Button variant="primary" ref={closeButton} onClick={close}>{t('trashClose')}</Button>
            </div>
          </div>
        </AppDialog>
      )}
    </>
  );
}
