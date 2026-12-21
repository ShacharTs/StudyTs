/** Add popout: drop PDFs or a folder, choose files, see the import queue. The queue lives in StudyTab, so closing this dialog does not stop an import. */
import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { AppDialog, AppDialogTitle } from '../../designNext/ui/AppDialog';
import { Button } from '@components/designNext/ui/Button';
import type { StudyLabels } from '../shared/studyLabels';
import { fill } from '../shared/studyModel';
import { pdfOnly, type ImportJob } from './useSourceImport';
import css from './AddSourcesDialog.module.css';

export interface AddSourcesDialogProps {
  open: boolean;
  labels: StudyLabels;
  jobs: ImportJob[];
  countOf: (slug: string) => number | undefined;
  onClose: () => void;
  onFiles: (files: File[]) => void;
}

function jobText(labels: StudyLabels, job: ImportJob, countOf: (slug: string) => number | undefined): string {
  if (job.status === 'queued') return labels.sourcesWaiting;
  if (job.status === 'reading') return labels.sourcesReading;
  if (job.status === 'failed') {
    if (job.failure === 'scannedPdf') return labels.errorScannedPdf;
    if (job.failure === 'duplicate') return labels.errorDuplicate;
    return labels.sourcesFailed;
  }
  const count = job.slug ? countOf(job.slug) : undefined;
  return count === undefined ? labels.sourcesReadyText : fill(labels.sourcesReadyCount, { count });
}

export function AddSourcesDialog({ open, labels, jobs, countOf, onClose, onFiles }: AddSourcesDialogProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);

  // React's input typings have no webkitdirectory, so the attribute is set on the element when it mounts.
  const markFolderInput = (element: HTMLInputElement | null) => {
    element?.setAttribute('webkitdirectory', '');
  };

  const take = (list: FileList | File[] | null) => {
    if (!list) return;
    const { pdfs, skipped: names } = pdfOnly(Array.from(list));
    setSkipped(names);
    if (pdfs.length > 0) onFiles(pdfs);
  };

  const pickedFrom = (event: ChangeEvent<HTMLInputElement>) => {
    take(event.target.files);
    // Clearing the value lets the same folder be picked again.
    event.target.value = '';
  };

  const dropped = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    take(event.dataTransfer.files);
  };

  return (
    <AppDialog open={open} onOpenChange={onClose} width={480} initialFocus="dialog">
      <AppDialogTitle className={css.title}>{labels.sourcesAddTitle}</AppDialogTitle>
      <div
        className={`${css.drop} ${dragging ? css.dragging : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={dropped}
      >
        <b>{labels.sourcesDrop}</b>
        <span className={css.dropHint}>{labels.sourcesDropHint}</span>
      </div>
      <div className={css.pickers}>
        <Button onClick={() => fileInput.current?.click()}>{labels.sourcesChooseFiles}</Button>
        <Button onClick={() => folderInput.current?.click()}>{labels.sourcesChooseFolder}</Button>
      </div>
      <input ref={fileInput} type="file" accept="application/pdf,.pdf" multiple hidden onChange={pickedFrom} />
      <input ref={markFolderInput} type="file" multiple hidden onChange={pickedFrom} />
      <p className={css.hint}>{labels.sourcesHint}</p>
      {skipped.length > 0 && <p className={css.skipped}>{fill(labels.sourcesSkipped, { names: skipped.join(', ') })}</p>}
      {jobs.length > 0 && (
        <ul className={css.queue} aria-live="polite">
          {jobs.map((job) => (
            <li key={job.id} className={css.queueRow}>
              <span className={css.name} title={job.name}>{job.name}</span>
              <span className={css.meta}>{jobText(labels, job, countOf)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className={css.footer}>
        <Button onClick={onClose}>{labels.sourcesClose}</Button>
      </div>
    </AppDialog>
  );
}
