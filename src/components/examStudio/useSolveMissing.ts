/** The bulk "solve missing answers" run of Exam Studio: one AI request at a time, stoppable between two questions. */
import { useCallback, useRef, useState } from 'react';
import { solveQuestion } from './shared/examStudioApi';
import { failureFor } from './shared/examStudioErrors';
import type { StudioStatus } from './useStudioStatus';

export interface SolveTarget {
  slug: string;
  questionId: string;
}

export interface SolveProgress {
  done: number;
  total: number;
}

interface SolveMissingDeps {
  refreshLists: () => Promise<void>;
  evict: (slugs: Iterable<string>) => void;
  begin: StudioStatus['begin'];
  fail: StudioStatus['fail'];
  finish: StudioStatus['finish'];
}

// Question ids repeat across banks, so the in-flight solve is keyed by bank and question.
function solvingKeyFor(slug: string, questionId: string): string {
  return `${slug}/${questionId}`;
}

export function useSolveMissing({ refreshLists, evict, begin, fail, finish }: SolveMissingDeps) {
  // The question whose solve is running, so only its card shows the busy label.
  const [solvingId, setSolvingId] = useState<string | null>(null);
  // Set while the bulk solve runs: how many of the targets have finished.
  const [solveProgress, setSolveProgress] = useState<SolveProgress | null>(null);
  // A ref, not state: the running loop must see a Stop press that happens between two awaits.
  const stopRequested = useRef(false);

  // One request at a time, so a provider is never hit by parallel solves. The first failure stops the run and stays on the page.
  // Each touched bank is reloaded once at the end, and the banks solved before a failure still reload.
  const solveMissing = useCallback(async (targets: SolveTarget[]): Promise<void> => {
    stopRequested.current = false;
    begin('solve');
    const solvedSlugs = new Set<string>();
    try {
      for (let index = 0; index < targets.length && !stopRequested.current; index += 1) {
        const { slug, questionId } = targets[index];
        setSolvingId(solvingKeyFor(slug, questionId));
        setSolveProgress({ done: index, total: targets.length });
        await solveQuestion(slug, questionId);
        solvedSlugs.add(slug);
      }
    } catch (failure) {
      fail(failureFor(failure, 'errorGeneric'));
    }
    try {
      if (solvedSlugs.size > 0) {
        evict(solvedSlugs);
        await refreshLists();
      }
    } catch (failure) {
      fail(failureFor(failure, 'errorGeneric'));
    } finally {
      setSolvingId(null);
      setSolveProgress(null);
      finish();
    }
  }, [begin, evict, fail, finish, refreshLists]);

  const stopSolveMissing = useCallback((): void => {
    stopRequested.current = true;
  }, []);

  return { solvingId, solveProgress, solveMissing, stopSolveMissing };
}
