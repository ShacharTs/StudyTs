/** Card-level question saves of Exam Studio: the failure goes back to the card, and only the edited bank reloads. */
import { useCallback } from 'react';
import { patchQuestion, setAnswer as saveAnswer, setQuestionFlag, type QuestionPatch } from './shared/examStudioApi';
import { failureFor, type ExamStudioFailure } from './shared/examStudioErrors';
import type { StudioStatus } from './useStudioStatus';

interface QuestionChangesDeps {
  reloadBank: (slug: string) => Promise<void>;
  begin: StudioStatus['begin'];
  finish: StudioStatus['finish'];
}

export function useQuestionChanges({ reloadBank, begin, finish }: QuestionChangesDeps) {
  // A card-level save reports its failure to the card, so the page-level error line stays for page actions.
  // Reloading only the edited bank keeps the explorer and the other banks' cache untouched.
  const changeQuestion = useCallback(async (slug: string, change: () => Promise<unknown>): Promise<ExamStudioFailure | null> => {
    begin('answer');
    try {
      await change();
      await reloadBank(slug);
      return null;
    } catch (failure) {
      return failureFor(failure, 'errorGeneric');
    } finally {
      finish();
    }
  }, [begin, finish, reloadBank]);

  const setAnswer = useCallback((slug: string, questionId: string, correctAnswer: string) =>
    changeQuestion(slug, () => saveAnswer(slug, questionId, correctAnswer)), [changeQuestion]);

  const updateQuestion = useCallback((slug: string, questionId: string, patch: QuestionPatch) =>
    changeQuestion(slug, () => patchQuestion(slug, questionId, patch)), [changeQuestion]);

  const setFlag = useCallback((slug: string, questionId: string, flagged: boolean) =>
    changeQuestion(slug, () => setQuestionFlag(slug, questionId, flagged)), [changeQuestion]);

  return { setAnswer, updateQuestion, setFlag };
}
