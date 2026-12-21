// The Leitner review rule. The server uses it when it records an answer, and the client can use the same
// function to show the next due date before the reply arrives, so the two cannot drift apart.
import { MAX_BOX, type ExamLearning, type ExamLearningResult } from './examBank';

// 'partly' is a self-grade for open questions. It is never stored as a result.
export type AttemptResult = ExamLearningResult | 'partly';

const DAY_MS = 86_400_000;
// Days until the next review, indexed by the box a question is in.
const INTERVAL_DAYS = [0, 1, 3, 7, 14, 30];

// Nothing may fall due after the day before the exam, and never in the past. An exam that is over sets no cap.
function capByExam(due: number, now: number, examDate: string | undefined): number {
  if (examDate === undefined) return due;
  const examDay = Date.parse(examDate);
  if (Number.isNaN(examDay) || now >= examDay + DAY_MS) return due;
  return Math.max(now, Math.min(due, examDay - DAY_MS));
}

export function applyAttempt(current: ExamLearning, result: AttemptResult, now: Date, examDate?: string): ExamLearning {
  const at = now.getTime();
  const dueIn = (days: number) => new Date(capByExam(at + days * DAY_MS, at, examDate)).toISOString();
  const base = { ...current, attempts: current.attempts + 1, lastAt: now.toISOString() };
  const wrongCount = current.wrongCount ?? 0;
  if (result === 'partly') return { ...base, dueAt: dueIn(1) };
  if (result === 'wrong') return { ...base, wrongCount: wrongCount + 1, lastResult: result, box: 0, streak: 0, dueAt: dueIn(0) };
  const box = Math.min((current.box ?? 0) + 1, MAX_BOX);
  return { ...base, wrongCount, lastResult: result, box, streak: (current.streak ?? 0) + 1, dueAt: dueIn(INTERVAL_DAYS[box]) };
}
