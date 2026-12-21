/** Saves the course to one file and brings it back. Nothing is written until the student has seen what the file would
 * change, and a question set that already exists is kept unless they choose to replace it. */
import { useId, useRef, useState } from 'react';
import { downloadCourseBackup, previewBackupFile, sendBackupRestore, type BackupRow } from '../shared/examStudioApi';
import { downloadTextFile } from '../../visualAuthoring/visualSpecFileTransfer';
import { fill } from '../shared/studyModel';
import { useStudyText } from '../shared/studyLabels';
import { Button } from '../../designNext/ui';
import css from '../shared/session.module.css';
import { errorMessage } from '@core/shared/valueHelpers';
import { areaLog } from '../../../core/logger';

const examsLog = areaLog('exams');

export interface BackupPanelProps {
  courseId: string;
  // A course with no question yet has nothing to save.
  restoreOnly?: boolean;
  onRestored: () => void;
  now?: Date;
}

interface Chosen {
  text: string;
  rows: BackupRow[];
}

type Message = { text: string; failed: boolean } | null;

interface RowChoiceProps {
  row: BackupRow;
  name: string;
  replace: boolean;
  onReplace: (replace: boolean) => void;
}

function RowChoice({ row, name, replace, onReplace }: RowChoiceProps) {
  const t = useStudyText();
  const group = useId();
  if (row.state !== 'differs') {
    return <li><span><b dir="auto">{name}</b> · {t(row.state === 'new' ? 'backupWillAdd' : 'backupSame')}</span></li>;
  }
  const option = (value: boolean, label: string) => (
    <label className={css.toggle}>
      <input type="radio" name={group} checked={replace === value} onChange={() => onReplace(value)} />
      {label}
    </label>
  );
  return (
    <li>
      <div role="group" aria-label={name}>
        <b dir="auto">{name}</b>
        <span className={css.muted}>{fill(t('backupCounts'), { backup: row.questionCount, here: row.currentCount })}</span>
        <div className={css.row}>
          {option(false, t('backupKeepMine'))}
          {option(true, t('backupReplace'))}
        </div>
      </div>
    </li>
  );
}

// The state and the three actions of the backup panel: download, read a file, restore it.
function useBackupActions(courseId: string, now: Date | undefined, onRestored: () => void) {
  const t = useStudyText();
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [replace, setReplace] = useState<ReadonlySet<string>>(new Set());
  const [message, setMessage] = useState<Message>(null);
  const [busy, setBusy] = useState(false);

  const run = async (task: () => Promise<Message>) => {
    setBusy(true);
    setMessage(null);
    try {
      setMessage(await task());
    } catch (error) {
      examsLog.warn('The course backup failed', undefined, error);
      setMessage({ text: fill(t('backupFailed'), { reason: errorMessage(error) }), failed: true });
    } finally {
      setBusy(false);
    }
  };

  const download = () => run(async () => {
    const { text, unreadable } = await downloadCourseBackup(courseId);
    downloadTextFile(`studyts-backup-${courseId}-${(now ?? new Date()).toISOString().slice(0, 10)}.json`, text);
    return unreadable.length > 0 ? { text: fill(t('backupUnreadable'), { names: unreadable.join(', ') }), failed: true } : null;
  });

  const read = (file: File) => run(async () => {
    setChosen(null);
    const text = await file.text();
    const { banks } = await previewBackupFile(courseId, text);
    setReplace(new Set());
    setChosen({ text, rows: banks });
    return null;
  });

  const restore = ({ text }: Chosen) => run(async () => {
    const result = await sendBackupRestore(courseId, text, [...replace]);
    setChosen(null);
    onRestored();
    return { text: fill(t('backupDone'), { added: result.added.length, replaced: result.replaced.length, kept: result.kept.length }), failed: false };
  });
  return { chosen, setChosen, replace, setReplace, message, busy, download, read, restore };
}

interface ChosenPreviewProps {
  chosen: Chosen;
  replace: ReadonlySet<string>;
  setReplace: (next: ReadonlySet<string>) => void;
  busy: boolean;
  onCancel: () => void;
  onRestore: () => void;
}

// The banks found in the chosen file, each with its keep/replace choice, and the Restore button.
function ChosenPreview({ chosen, replace, setReplace, busy, onCancel, onRestore }: ChosenPreviewProps) {
  const t = useStudyText();
  const changes = chosen.rows.some((row) => row.state === 'new' || replace.has(row.slug));
  return (
    <>
      <ul className={css.list}>
        {chosen.rows.map((row) => (
          <RowChoice
            key={row.slug}
            row={row}
            name={row.type === 'manual' ? t('manualSource') : row.filename}
            replace={replace.has(row.slug)}
            onReplace={(on) => setReplace(new Set(on ? [...replace, row.slug] : [...replace].filter((slug) => slug !== row.slug)))}
          />
        ))}
      </ul>
      {chosen.rows.some((row) => row.state === 'differs') && <p className={css.muted}>{t('backupReplaceNote')}</p>}
      <div className={css.row}>
        <Button size="sm" onClick={onCancel}>{t('cancel')}</Button>
        <Button variant="accent" size="sm" disabled={busy || !changes} onClick={onRestore}>{t('backupRestore')}</Button>
      </div>
    </>
  );
}

export function BackupPanel({ courseId, restoreOnly, onRestored, now }: BackupPanelProps) {
  const t = useStudyText();
  const fileInput = useRef<HTMLInputElement>(null);
  const { chosen, setChosen, replace, setReplace, message, busy, download, read, restore } = useBackupActions(courseId, now, onRestored);
  return (
    <div className={css.stack}>
      {!restoreOnly && (
        <>
          <span className={css.label}>{t('backupTitle')}</span>
          <p className={css.muted}>{t('backupHolds')}</p>
        </>
      )}
      <div className={css.row}>
        {!restoreOnly && <Button disabled={busy} onClick={() => void download()}>{t('backupDownload')}</Button>}
        <Button disabled={busy} onClick={() => fileInput.current?.click()}>{t('backupChoose')}</Button>
        <input
          ref={fileInput}
          data-testid="backup-file"
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Cleared, so choosing the same file again is still a change.
            event.target.value = '';
            if (file) void read(file);
          }}
        />
      </div>
      {chosen && <ChosenPreview chosen={chosen} replace={replace} setReplace={setReplace} busy={busy} onCancel={() => setChosen(null)} onRestore={() => void restore(chosen)} />}
      {message && <p className={message.failed ? css.errorText : css.muted} role={message.failed ? 'alert' : 'status'}>{message.text}</p>}
    </div>
  );
}
