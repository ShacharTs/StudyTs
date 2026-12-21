/** The Exam Studio page's one busy flag and one page-level error line, shared by every action of useExamStudio. */
import { useCallback, useState } from 'react';
import { failureFor, type ExamStudioErrorKey, type ExamStudioFailure } from './shared/examStudioErrors';

export type ExamStudioBusy = 'refresh' | 'select' | 'import' | 'remove' | 'reparse' | 'solve' | 'answer' | 'generate' | 'open';

export interface StudioStatus {
  busy: ExamStudioBusy | null;
  // The one page-level error; the server's short message rides along for an unknown failure.
  error: ExamStudioErrorKey | null;
  errorDetail: string | null;
  // Marks an action as running and clears the error line.
  begin: (action: ExamStudioBusy) => void;
  fail: (reason: ExamStudioFailure) => void;
  finish: () => void;
  run: <T>(action: ExamStudioBusy, fallback: ExamStudioErrorKey, task: () => Promise<T>) => Promise<T | undefined>;
  dismissError: () => void;
}

export function useStudioStatus(): StudioStatus {
  const [busy, setBusy] = useState<ExamStudioBusy | null>(null);
  const [error, setError] = useState<ExamStudioErrorKey | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);

  const begin = useCallback((action: ExamStudioBusy): void => {
    setBusy(action);
    setError(null);
    setErrorDetail(null);
  }, []);

  const fail = useCallback((reason: ExamStudioFailure): void => {
    setError(reason.key);
    setErrorDetail(reason.detail);
  }, []);

  const finish = useCallback((): void => {
    setBusy(null);
  }, []);

  // Every page action runs through here so busy and error are always reset, even when the call throws.
  const run = useCallback(async <T,>(action: ExamStudioBusy, fallback: ExamStudioErrorKey, task: () => Promise<T>): Promise<T | undefined> => {
    begin(action);
    try {
      return await task();
    } catch (failure) {
      fail(failureFor(failure, fallback));
      return undefined;
    } finally {
      finish();
    }
  }, [begin, fail, finish]);

  const dismissError = useCallback((): void => {
    setError(null);
    setErrorDetail(null);
  }, []);

  return { busy, error, errorDetail, begin, fail, finish, run, dismissError };
}
