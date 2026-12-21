import { useEffect, useState } from 'react';
import { useTranslation } from '../../i18n';
import { COMMON_TEXT, HUB_TEXT } from '../../i18n/dictionary';
import { courseFilesUrl, type CourseFile } from '@core/shared/courseFiles';
import { requestAiPrompt } from '@ai/chat/aiPromptEvent';
import { courseFilesChanged, onCourseFilesChanged } from '@ai/chat/courseFileEvents';
import { Button } from '../designNext/ui/Button';
import styles from './CourseFilesTab.module.css';

export function CourseFilesTab({ courseId }: { courseId: string }) {
  const { val } = useTranslation();
  const [files, setFiles] = useState<CourseFile[] | null>(null);
  const [readError, setReadError] = useState(false);
  const [deleteError, setDeleteError] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  useEffect(() => {
    let request: AbortController | undefined;
    function refresh() {
      request?.abort();
      const { signal } = request = new AbortController();
      setReadError(false);
      void fetch(courseFilesUrl(courseId), { signal })
        .then(async (response) => {
          if (!response.ok) throw new Error('Could not list course files');
          const data: { files: CourseFile[] } = await response.json();
          if (!signal.aborted) setFiles(data.files);
        })
        .catch(() => { if (!signal.aborted) setReadError(true); });
    }
    refresh();
    const unsubscribe = onCourseFilesChanged((event) => { if (event.courseId === courseId) refresh(); });
    return () => { request?.abort(); unsubscribe(); };
  }, [courseId]);

  async function remove(id: string) {
    if (!window.confirm(val(HUB_TEXT.filesDeleteConfirm))) return;
    setDeleting(id);
    setDeleteError(false);
    try {
      const response = await fetch(courseFilesUrl(courseId, id), { method: 'DELETE' });
      if (!response.ok && response.status !== 404) throw new Error('Could not delete course file');
      setFiles((current) => current?.filter((file) => file.id !== id) ?? null);
      courseFilesChanged({ courseId, deleted: { courseId, id } });
    } catch {
      setDeleteError(true);
    } finally {
      setDeleting(null);
    }
  }

  return (
    <section role="tabpanel" aria-labelledby="course-tab-files">
      {readError && <p role="alert">{val(HUB_TEXT.filesReadError)}</p>}
      {deleteError && <p role="alert">{val(HUB_TEXT.filesDeleteError)}</p>}
      {!files && !readError && <p role="status">{val(COMMON_TEXT.loading)}</p>}
      {files?.length === 0 && <p>{val(HUB_TEXT.filesEmpty)}</p>}
      {Boolean(files?.length) && <ul className={styles.files}>
        {files?.map((file) => (
          <li className={styles.file} key={file.id}>
            <span dir="auto" className={styles.name}>{file.name}</span>
            <div className={styles.actions}>
              <Button size="sm" onClick={() => requestAiPrompt('', { ...file, courseId })}>{val(HUB_TEXT.filesAskAi)}</Button>
              <a href={courseFilesUrl(courseId, file.id)} download={file.name}>{val(HUB_TEXT.filesDownload)}</a>
              <Button variant="ghost" size="sm" disabled={deleting !== null} onClick={() => void remove(file.id)}>{val(HUB_TEXT.filesDelete)}</Button>
            </div>
          </li>
        ))}
      </ul>}
    </section>
  );
}
