/** Saves each mark and answer as it happens, as far as the session's tracking level allows. Failed saves are kept and can be sent again. */
import { useCallback, useRef, useState } from 'react';
import type { TrackingLevel } from '@core/shared/examBank';
import { patchMarks } from '../shared/examStudioApi';
import { postAttempts, type PracticeAttempt } from './practiceApi';
import type { MarkPatch } from '@core/shared/examBank';
import { areaLog } from '../../../core/logger';

const examsLog = areaLog('exams');

export interface RunSaver {
  failed: boolean;
  saveMarks: (slug: string, questionId: string, patch: MarkPatch) => void;
  saveAttempts: (slug: string, attempts: PracticeAttempt[]) => void;
  retry: () => void;
}

export function useRunSaver(tracking: TrackingLevel): RunSaver {
  const waiting = useRef<Array<() => Promise<unknown>>>([]);
  const [failed, setFailed] = useState(false);

  const send = useCallback((task: () => Promise<unknown>) => {
    task().catch((error: unknown) => {
      examsLog.warn('A study save failed and is kept for retry', undefined, error);
      waiting.current.push(task);
      setFailed(true);
    });
  }, []);

  return {
    failed,
    saveMarks: (slug, questionId, patch) => {
      if (tracking !== 'off') send(() => patchMarks(slug, questionId, patch));
    },
    saveAttempts: (slug, attempts) => {
      if (tracking === 'full') send(() => postAttempts(slug, attempts));
    },
    retry: () => {
      const tasks = waiting.current;
      waiting.current = [];
      setFailed(false);
      tasks.forEach(send);
    },
  };
}
