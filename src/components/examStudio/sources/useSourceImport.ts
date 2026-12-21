/** One-at-a-time import and re-read queue for the course's sources, plus the per-course view state the sources list remembers. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ExamStudioApiError, importBank, reparseBank } from '../shared/examStudioApi';
import { readJsonPref, writeJsonPref } from '@core/shared/prefs';
import { STORAGE_KEYS } from '@core/shared/storageKeys';
import { areaLog } from '../../../core/logger';

const examsLog = areaLog('exams');

type ImportJobKind = 'import' | 'reread';
type ImportJobStatus = 'queued' | 'reading' | 'ready' | 'failed';
export type ImportFailure = 'scannedPdf' | 'duplicate' | 'noAi' | 'noPdf' | 'failed';

export interface ImportJob {
  id: string;
  kind: ImportJobKind;
  name: string;
  status: ImportJobStatus;
  // Set once the bank exists (always for a re-read, after success for an import).
  slug?: string;
  failure?: ImportFailure;
  // The server's own words, shown when nothing more specific is known.
  reason?: string;
}

export interface UseSourceImport {
  jobs: ImportJob[];
  enqueueFiles: (files: File[]) => void;
  reread: (slug: string, name: string) => void;
}

interface QueuedJob {
  job: ImportJob;
  run: () => Promise<string>;
}

interface SourceImportOptions {
  courseId: string;
  autoSolve: boolean;
  // Called after every finished job so the bank list catches up while the queue runs. The slug names a bank that changed.
  onSettled: (changedSlug?: string) => void;
}

let nextJobId = 0;

function failureFor(error: unknown, kind: ImportJobKind): ImportFailure {
  if (error instanceof ExamStudioApiError) {
    // On a second reading, 409 means the PDF was never saved; on an import it means the file is already here.
    if (kind === 'reread' && error.status === 409) return 'noPdf';
    if (error.code === 'scannedPdf') return 'scannedPdf';
    if (error.status === 401) return 'noAi';
    if (error.code === 'duplicate' || error.status === 409) return 'duplicate';
  }
  return 'failed';
}

// The server takes one PDF per request and gives no page progress, so the queue only knows queued, reading, ready or failed.
export function useSourceImport({ courseId, autoSolve, onSettled }: SourceImportOptions): UseSourceImport {
  const [jobs, setJobs] = useState<ImportJob[]>([]);
  const pending = useRef<QueuedJob[]>([]);
  const draining = useRef(false);
  const settledRef = useRef(onSettled);

  useEffect(() => {
    settledRef.current = onSettled;
  }, [onSettled]);

  const patch = useCallback((id: string, change: Partial<ImportJob>) => {
    setJobs((current) => current.map((job) => (job.id === id ? { ...job, ...change } : job)));
  }, []);

  // A single loop runs the queue, so two imports never overlap even when files are added during a run.
  const drain = useCallback(async () => {
    if (draining.current) return;
    draining.current = true;
    let next = pending.current.shift();
    while (next) {
      patch(next.job.id, { status: 'reading' });
      let changed: string | undefined;
      try {
        changed = await next.run();
        patch(next.job.id, { status: 'ready', slug: changed });
      } catch (error) {
        examsLog.warn('Reading a source failed', undefined, error);
        patch(next.job.id, { status: 'failed', failure: failureFor(error, next.job.kind), reason: error instanceof Error ? error.message : undefined });
      }
      // An import leaves drafts, not a bank, so there is no bank to read again by name.
      settledRef.current(next.job.kind === 'import' ? undefined : changed);
      next = pending.current.shift();
    }
    draining.current = false;
  }, [patch]);

  const push = useCallback((queued: QueuedJob) => {
    pending.current.push(queued);
    setJobs((current) => [...current, queued.job]);
    void drain();
  }, [drain]);

  const enqueueFiles = useCallback((files: File[]) => {
    for (const file of files) {
      push({
        job: { id: `import-${++nextJobId}`, kind: 'import', name: file.name, status: 'queued' },
        run: async () => (await importBank(file, { autoSolveMissingAnswers: autoSolve, courseId, draft: true })).slug,
      });
    }
  }, [autoSolve, courseId, push]);

  const reread = useCallback((slug: string, name: string) => {
    push({
      job: { id: `reread-${++nextJobId}`, kind: 'reread', name, status: 'queued', slug },
      run: async () => {
        await reparseBank(slug, autoSolve);
        return slug;
      },
    });
  }, [autoSolve, push]);

  return { jobs, enqueueFiles, reread };
}

// Folder picks and drops hand over everything. Only PDFs are imported; the rest are named back to the user.
export function pdfOnly(files: File[]): { pdfs: File[]; skipped: string[] } {
  const pdfs: File[] = [];
  const skipped: string[] = [];
  for (const file of files) {
    if (/\.pdf$/i.test(file.name)) pdfs.push(file);
    else skipped.push(file.name);
  }
  return { pdfs, skipped };
}

// Browser storage holds only per-viewer view state, one key per course.
const hiddenKey = (courseId: string) => `${STORAGE_KEYS.hiddenSourcesPrefix}${courseId}`;

// Blocked or corrupt storage means nothing is hidden, which is the safe default.
export function loadHiddenSlugs(courseId: string): string[] {
  const parsed = readJsonPref<unknown>(hiddenKey(courseId), []);
  return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [];
}

// Losing this only resets the view on the next visit.
export function saveHiddenSlugs(courseId: string, slugs: string[]): void {
  writeJsonPref(hiddenKey(courseId), slugs);
}
