/** The student's marks as the screens use them: which key sets which mark, what pressing it changes, and how the question looks before the save returns. */
import type { ExamBankQuestion, ExamDifficulty, ExamMarks, MarkPatch } from '@core/shared/examBank';
import { statusOf, type Status } from './sessionModel';

export type Mark =
  | { group: 'difficulty'; value: ExamDifficulty }
  | { group: 'status'; value: Status }
  | { group: 'starred' };

export const DIFFICULTY_KEYS: ReadonlyArray<{ key: string; value: ExamDifficulty }> = [
  { key: 'e', value: 'easy' }, { key: 'm', value: 'medium' }, { key: 'h', value: 'hard' }, { key: 's', value: 'superHard' },
];
export const STATUS_KEYS: ReadonlyArray<{ key: string; value: Status }> = [
  { key: 'r', value: 'redo' }, { key: 'g', value: 'gotIt' }, { key: 'u', value: 'notSure' },
];
export const STAR_KEY = 't';

export function markForKey(pressed: string): Mark | undefined {
  const key = pressed.toLowerCase();
  const difficulty = DIFFICULTY_KEYS.find((entry) => entry.key === key);
  if (difficulty) return { group: 'difficulty', value: difficulty.value };
  const status = STATUS_KEYS.find((entry) => entry.key === key);
  if (status) return { group: 'status', value: status.value };
  return key === STAR_KEY ? { group: 'starred' } : undefined;
}

export function isMarkSet(question: Pick<ExamBankQuestion, 'marks' | 'learning'>, mark: Mark): boolean {
  if (mark.group === 'difficulty') return question.marks?.difficulty === mark.value;
  if (mark.group === 'status') return statusOf(question) === mark.value;
  return question.marks?.starred === true;
}

// Pressing the mark that is already set clears it. There is one difficulty and one status at a time.
export function toggleMark(question: Pick<ExamBankQuestion, 'marks' | 'learning'>, mark: Mark): MarkPatch {
  const set = isMarkSet(question, mark);
  if (mark.group === 'difficulty') return { difficulty: set ? null : mark.value };
  if (mark.group === 'status') return { status: set ? null : mark.value };
  return { starred: set ? null : true };
}

// Mirrors setQuestionMarks in the store: Must redo lives in the flag, and any status change sets or clears it.
export function applyMarkPatch<Q extends Pick<ExamBankQuestion, 'marks' | 'learning'>>(question: Q, patch: MarkPatch): Q {
  const merged: Record<string, unknown> = { ...question.marks, ...patch };
  if (patch.status === 'redo') delete merged.status;
  for (const [key, value] of Object.entries(merged)) if (value === null || value === undefined) delete merged[key];
  const learning = question.learning ?? { attempts: 0, lastResult: null, flagged: false };
  const next: Q = {
    ...question,
    learning: patch.status === undefined ? learning : { ...learning, flagged: patch.status === 'redo' },
    marks: merged as ExamMarks,
  };
  if (Object.keys(merged).length === 0) delete next.marks;
  return next;
}
