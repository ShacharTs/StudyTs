/** Pure rules of one session: what each answer counts as, and when a run holds something worth a summary. */
import type { ExamBankQuestion } from '@core/shared/examBank';
import type { AttemptResult } from '@core/shared/reviewSchedule';
import type { AiGrade } from '@core/shared/examGrade';

export interface RunAnswer {
  picks: string[];
  text: string;
  checked: boolean;
  revealed: boolean;
  ticks: number[];
  // The Check with AI request of this question, once pressed.
  ai?: 'checking' | 'failed' | AiGrade;
  // The student's own grade of an open answer.
  verdict?: AttemptResult;
}

export const NO_ANSWER: RunAnswer = { picks: [], text: '', checked: false, revealed: false, ticks: [] };

export const aiGradeOf = (answer: RunAnswer): AiGrade | undefined => (typeof answer.ai === 'object' ? answer.ai : undefined);

// A null key cannot be graded, so it never counts as right or wrong.
export function keyLetters(question: ExamBankQuestion): string[] | null {
  if (question.correctAnswer === null) return null;
  return Array.isArray(question.correctAnswer) ? question.correctAnswer : [question.correctAnswer];
}

export function gradeChoice(question: ExamBankQuestion, picks: string[]): AttemptResult | undefined {
  const key = keyLetters(question);
  if (key === null) return undefined;
  return picks.length === key.length && key.every((letter) => picks.includes(letter)) ? 'correct' : 'wrong';
}

// A choice counts once it is checked; an open answer once the student grades it.
export function resultOf(question: ExamBankQuestion, answer: RunAnswer): AttemptResult | undefined {
  if (question.type === 'multipleChoice') return answer.checked ? gradeChoice(question, answer.picks) : undefined;
  return answer.verdict;
}

// All ticks suggest right, none suggest wrong, anything between suggests partly. The student decides.
export function suggestedGrade(ticked: number, points: number): AttemptResult {
  if (points > 0 && ticked === points) return 'correct';
  return ticked === 0 ? 'wrong' : 'partly';
}

// Mock exam: no feedback during the run, so it is graded when it ends. When the time runs out an unanswered keyed
// choice is wrong; leaving early counts only what was answered.
export function gradeMock(question: ExamBankQuestion, answer: RunAnswer, unansweredCounts: boolean): RunAnswer {
  if (question.type !== 'multipleChoice') return answer;
  return answer.picks.length > 0 || unansweredCounts ? { ...answer, checked: true } : answer;
}

export function isTouched(answer: RunAnswer): boolean {
  return answer.checked || answer.revealed || answer.picks.length > 0 || answer.text.trim() !== '' || answer.verdict !== undefined;
}

// Whether the student may move on. Without a model answer there is nothing to grade against, so showing it is the end of the question.
export function isQuestionDone(question: ExamBankQuestion, answer: RunAnswer, mock: boolean): boolean {
  if (mock) return true;
  if (question.type !== 'openEnded') return answer.checked;
  return question.solution === null ? answer.revealed : answer.verdict !== undefined;
}
