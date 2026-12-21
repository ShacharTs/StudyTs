/** State and actions for the Exam Studio page. Errors become i18n keys in state; the component translates them.
 * Built from area hooks: useStudioStatus (busy + error line), useBankCache (lists + bank cache), useSolveMissing,
 * useQuestionChanges. */
import { useCallback, useEffect, useState } from 'react';
import type { GeneratedExam } from '@core/shared/examBank';
import {
  deleteBank,
  generateExam,
  getGeneratedExam,
  importBank,
  reparseBank,
  type ExamBankListEntry,
  type GeneratedExamSummary,
  type GenerateRequest,
  type GenerateResult,
  type ImportResult,
  type QuestionPatch,
} from './shared/examStudioApi';
import type { ExamStudioErrorKey, ExamStudioFailure } from './shared/examStudioErrors';
import { useBankCache, type LoadedBank } from './useBankCache';
import { useQuestionChanges } from './useQuestionChanges';
import { useSolveMissing, type SolveProgress, type SolveTarget } from './useSolveMissing';
import { useStudioStatus, type ExamStudioBusy } from './useStudioStatus';

export interface UseExamStudioOptions {
  // Set when Exam Studio is embedded in a course: only that course's banks are visible.
  courseId?: string;
}

interface ExamStudioState {
  banks: ExamBankListEntry[];
  selectedSlug: string | null;
  // Readable banks in list order. Empty until each bank's first fetch finishes.
  loadedBanks: LoadedBank[];
  generated: GeneratedExamSummary[];
  loading: boolean;
  busy: ExamStudioBusy | null;
  // The question whose solve is running, so only its card shows the busy label.
  solvingId: string | null;
  // The one page-level error; the server's short message rides along for an unknown failure.
  error: ExamStudioErrorKey | null;
  errorDetail: string | null;
  // Set while the bulk solve runs: how many of the targets have finished.
  solveProgress: SolveProgress | null;
  // Kept in component state only: it is a per-visit choice, not a stored setting.
  autoSolve: boolean;
}

interface ExamStudioActions {
  refresh: () => Promise<void>;
  reloadBanks: (slugs?: string[]) => Promise<void>;
  selectBank: (slug: string | null) => void;
  importPdf: (file: File, courseId?: string) => Promise<ImportResult | undefined>;
  removeBank: (slug: string) => Promise<void>;
  reparse: (slug: string) => Promise<void>;
  solveMissing: (targets: SolveTarget[]) => Promise<void>;
  stopSolveMissing: () => void;
  setAnswer: (slug: string, questionId: string, correctAnswer: string) => Promise<ExamStudioFailure | null>;
  updateQuestion: (slug: string, questionId: string, patch: QuestionPatch) => Promise<ExamStudioFailure | null>;
  setFlag: (slug: string, questionId: string, flagged: boolean) => Promise<ExamStudioFailure | null>;
  generate:(request: GenerateRequest) => Promise<GenerateResult | undefined>;
  openGenerated: (id: string) => Promise<GeneratedExam | undefined>;
  setAutoSolve: (value: boolean) => void;
  dismissError: () => void;
}

export interface UseExamStudio {
  state: ExamStudioState;
  actions: ExamStudioActions;
}

export function useExamStudio(options: UseExamStudioOptions = {}): UseExamStudio {
  const { busy, error, errorDetail, begin, fail, finish, run, dismissError } = useStudioStatus();
  const { banks, loadedBanks, generated, refreshLists, evict, reloadBank } = useBankCache(options.courseId);
  const { solvingId, solveProgress, solveMissing, stopSolveMissing } = useSolveMissing({ refreshLists, evict, begin, fail, finish });
  const { setAnswer, updateQuestion, setFlag } = useQuestionChanges({ reloadBank, begin, finish });
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [autoSolve, setAutoSolve] = useState(true);

  const refresh = useCallback(async (): Promise<void> => {
    setLoading(true);
    await run('refresh', 'errorGeneric', refreshLists);
    setLoading(false);
  }, [refreshLists, run]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // For changes made outside this hook, such as marks: refresh alone keeps the cached copy. No argument means every bank.
  const reloadBanks = useCallback(async (slugs?: string[]): Promise<void> => {
    evict(slugs);
    await run('refresh', 'errorGeneric', refreshLists);
  }, [evict, refreshLists, run]);

  // Selection is a filter over the cache, so choosing a bank costs no request.
  const selectBank = useCallback((slug: string | null): void => {
    setSelectedSlug(slug);
  }, []);

  const importPdf = useCallback(async (file: File, courseId?: string): Promise<ImportResult | undefined> => {
    return run('import', 'errorImportFailed', async () => {
      const result = await importBank(file, { autoSolveMissingAnswers: autoSolve, courseId });
      // The new bank is not cached yet, so the refresh fetches exactly that one.
      await refreshLists();
      setSelectedSlug(result.slug);
      return result;
    });
  }, [autoSolve, refreshLists, run]);

  const removeBank = useCallback(async (slug: string): Promise<void> => {
    await run('remove', 'errorGeneric', async () => {
      await deleteBank(slug);
      await refreshLists();
      setSelectedSlug((current) => (current === slug ? null : current));
    });
  }, [refreshLists, run]);

  const reparse = useCallback(async (slug: string): Promise<void> => {
    await run('reparse', 'errorGeneric', async () => {
      await reparseBank(slug, autoSolve);
      await reloadBank(slug);
    });
  }, [autoSolve, reloadBank, run]);

  const generate = useCallback(async (request: GenerateRequest): Promise<GenerateResult | undefined> => {
    return run('generate', 'errorGeneric', async () => {
      const result = await generateExam(request);
      await refreshLists();
      return result;
    });
  }, [refreshLists, run]);

  const openGenerated = useCallback(async (id: string): Promise<GeneratedExam | undefined> => {
    return run('open', 'errorGeneric', () => getGeneratedExam(id));
  }, [run]);

  return {
    state: { banks, selectedSlug, loadedBanks, generated, loading, busy, solvingId, solveProgress, error, errorDetail, autoSolve },
    actions: {
      refresh,
      reloadBanks,
      selectBank,
      importPdf,
      removeBank,
      reparse,
      solveMissing,
      stopSolveMissing,
      setAnswer,
      updateQuestion,
      setFlag,
      generate,
      openGenerated,
      setAutoSolve,
      dismissError,
    },
  };
}
