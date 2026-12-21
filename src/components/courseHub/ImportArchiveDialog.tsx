import React, { useEffect } from 'react';
import { AppDialog, AppDialogTitle } from '../designNext/ui/AppDialog';
import { useTranslation, HUB_TEXT } from '../../i18n';
import { useArchiveImport, ArchiveImportConflictPolicy, type ArchiveImportResult } from './useArchiveImport';
import { fillText } from '../designNext/hub/fillText';
import styles from './ImportArchiveDialog.module.css';
import { Button } from '@components/designNext/ui/Button';

interface ImportArchiveDialogProps {
  file: File;
  onClose: () => void;
  onImported: () => void;
}

// What the import added, and any question banks it could not add.
function ImportDone({ result }: { result: ArchiveImportResult }) {
  const { val } = useTranslation();
  const problems = result.problems ?? [];
  return (
    <>
      <p className={styles.desc}>
        {fillText(val(HUB_TEXT.importDoneSummary), { courses: result.imported.length, sets: result.questionSets ?? 0, skipped: result.skipped.length })}
      </p>
      {problems.length > 0 && (
        <div className={styles.desc} role="alert">
          {val(HUB_TEXT.importExamProblems)}
          <ul>{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>
        </div>
      )}
    </>
  );
}

export const ImportArchiveDialog: React.FC<ImportArchiveDialogProps> = ({
  file,
  onClose,
  onImported,
}) => {
  const { val } = useTranslation();
  const { state, choose, setPolicy, confirm } = useArchiveImport(onImported);

  useEffect(() => {
    if (file) {
      choose(file);
    }
  }, [file, choose]);

  const getKindLabel = (kind: string) => {
    if (kind === 'backup') return val(HUB_TEXT.importKindBackup);
    if (kind === 'courses') return val(HUB_TEXT.importKindCourses);
    return val(HUB_TEXT.importKindCourse);
  };

  const getErrorMessage = (code: string, message: string) => {
    if (code === 'unsupported_version') return val(HUB_TEXT.importErrorUnsupportedVersion);
    if (code === 'corrupt') return val(HUB_TEXT.importErrorCorrupt);
    if (code === 'unsafe_path') return val(HUB_TEXT.importErrorUnsafe);
    if (code === 'too_large') return val(HUB_TEXT.importErrorTooLarge);
    return message;
  };

  return (
    <AppDialog open onOpenChange={onClose} width={460} initialFocus="dialog">
      <div className={styles.dialog}>
        <div className={styles.header}>
          <AppDialogTitle className={styles.title}>
            {val(HUB_TEXT.importArchiveTitle)}
          </AppDialogTitle>
          {state.status === 'ready' && (
            <span className={styles.badge}>{getKindLabel(state.preview.kind)}</span>
          )}
        </div>

        {state.status === 'previewing' && (
          <div className={styles.spinner}>{val(HUB_TEXT.saving)}</div>
        )}

        {state.status === 'importing' && (
          <div className={styles.spinner}>{val(HUB_TEXT.importing)}</div>
        )}

        {state.status === 'error' && (
          <div className={styles.errorBox}>
            {getErrorMessage(state.code, state.message)}
          </div>
        )}

        {state.status === 'ready' && (
          <>
            <p className={styles.desc}>
              {val(HUB_TEXT.importCourseHint)} ({state.preview.courses.length} courses)
            </p>

            <div className={styles.courseList}>
              {state.preview.courses.map((course) => (
                <div key={course.sourceId} className={styles.courseRow}>
                  <div className={styles.courseInfo}>
                    <span className={styles.courseTitle}>{course.title}</span>
                    <span className={styles.courseMeta}>
                      ID: {course.sourceId} • {course.topicCount} {val(HUB_TEXT.topics)}
                    </span>
                  </div>

                  {course.conflict ? (
                    <select
                      className={styles.conflictSelect}
                      value={state.policies[course.sourceId] || 'replace'}
                      onChange={(e) =>
                        setPolicy(course.sourceId, e.target.value as ArchiveImportConflictPolicy)
                      }
                      aria-label={`${val(HUB_TEXT.importConflictLabel)} - ${course.title}`}
                    >
                      <option value="replace">{val(HUB_TEXT.importPolicyReplace)}</option>
                      <option value="duplicate">{val(HUB_TEXT.importPolicyDuplicate)}</option>
                      <option value="skip">{val(HUB_TEXT.importPolicySkip)}</option>
                    </select>
                  ) : (
                    <span className={styles.badge}>{val(HUB_TEXT.apply)}</span>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {state.status === 'done' && <ImportDone result={state.result} />}

        <div className={styles.actions}>
          <Button onClick={onClose}>
            {state.status === 'done' ? val(HUB_TEXT.close) : val(HUB_TEXT.cancel)}
          </Button>
          {state.status === 'ready' && (
            <Button variant="accent"
              onClick={confirm}
              autoFocus
            >
              {val(HUB_TEXT.importConfirm)}
            </Button>
          )}
        </div>
      </div>
    </AppDialog>
  );
};
