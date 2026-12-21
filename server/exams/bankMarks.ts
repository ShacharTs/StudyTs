// The student's study record on bank questions: attempts, the redo flag, their own marks, and clearing that history.
import type { ClearScope, ExamBankQuestion, ExamLearning } from '../../src/core/shared/examBank.js';
import { applyAttempt, type AttemptResult } from '../../src/core/shared/reviewSchedule.js';
import { learningOf, listBanks, rewriteQuestions, unknownQuestion } from './bankStore.js';

export const MARK_FIELDS: ReadonlyArray<string> = ['difficulty', 'status', 'starred', 'note', 'tags'];

// One question with the given marks applied.
function withMarks(question: ExamBankQuestion, marks: Record<string, unknown>, keys: string[], now: Date): ExamBankQuestion {
  const learning = learningOf(question);
  const merged: Record<string, unknown> = { ...question.marks, markedAt: now.toISOString() };
  for (const key of keys) {
    if (marks[key] === null) delete merged[key];
    else merged[key] = marks[key];
  }
  return {
    ...question,
    learning: keys.includes('status') ? { ...learning, flagged: marks.status === 'redo' } : learning,
    marks: merged as ExamBankQuestion['marks'],
  };
}

// Any subset of MARK_FIELDS; null clears one. Must redo (status "redo") is kept as the learning flag, and any other
// status, or null, clears that flag, so a question has one status at a time. The validator checks the values.
export function setQuestionMarks(bankSlug: string, questionId: string, marks: Record<string, unknown>, now = new Date()): Promise<void> {
  return setMarksForQuestions(bankSlug, [questionId], marks, now);
}

// The same marks on several questions of one bank, in one write: all of them or none.
export async function setMarksForQuestions(bankSlug: string, questionIds: string[], marks: Record<string, unknown>, now = new Date()): Promise<void> {
  const keys = Object.keys(marks).filter((key) => marks[key] !== undefined);
  const foreign = keys.filter((key) => !MARK_FIELDS.includes(key));
  if (foreign.length > 0) throw new Error(`Invalid marks update: ${foreign.join(', ')} is not a mark`);
  if (keys.length === 0) throw new Error('Invalid marks update: send at least one mark');

  await rewriteQuestions(bankSlug, (questions) => {
    const missing = questionIds.find((id) => !questions.some((question) => question.id === id));
    if (missing !== undefined) throw unknownQuestion(bankSlug, missing);
    const wanted = new Set(questionIds);
    return questions.map((question) => (wanted.has(question.id) ? withMarks(question, marks, keys, now) : question));
  });
}

// Must redo is a mark, so clearing results keeps it and clearing marks removes it.
function cleared(question: ExamBankQuestion, scope: ClearScope): ExamBankQuestion {
  const { marks, ...unmarked } = question;
  const flagged = scope === 'results' && learningOf(question).flagged;
  const learning: ExamLearning = scope === 'marks'
    ? { ...learningOf(question), flagged: false }
    : { attempts: 0, wrongCount: 0, lastResult: null, flagged, box: 0, streak: 0 };
  return { ...unmarked, learning, ...(scope === 'results' && marks ? { marks } : {}) };
}

// Changes only learning and marks, in every bank of one course. Returns how many banks were cleared.
export async function clearHistory(courseId: string, scope: ClearScope): Promise<number> {
  const slugs = (await listBanks()).flatMap((entry) => ('source' in entry && entry.source.courseId === courseId ? [entry.slug] : []));
  for (const slug of slugs) await rewriteQuestions(slug, (questions) => questions.map((question) => cleared(question, scope)));
  return slugs.length;
}

export interface AttemptRecord {
  questionId: string;
  result: AttemptResult;
}

export interface ScheduleOptions {
  // YYYY-MM-DD from the course's study settings. Passed in because the settings module already imports this one.
  examDate?: string;
  now?: Date;
}

// One write for the whole batch, so a run that ends with a refused id changes nothing. Repeats count in order.
export async function recordAttempts(bankSlug: string, attempts: AttemptRecord[], { examDate, now = new Date() }: ScheduleOptions = {}): Promise<void> {
  await rewriteQuestions(bankSlug, (questions) => {
    const next = [...questions];
    for (const { questionId, result } of attempts) {
      const position = next.findIndex((question) => question.id === questionId);
      if (position === -1) throw unknownQuestion(bankSlug, questionId);
      next[position] = { ...next[position], learning: applyAttempt(learningOf(next[position]), result, now, examDate) };
    }
    return next;
  });
}

// Flagging is a study mark, not an attempt, so attempts and the last result stay as they were.
export async function setQuestionFlag(bankSlug: string, questionId: string, flagged: boolean): Promise<void> {
  await rewriteQuestions(bankSlug, (questions) => {
    const position = questions.findIndex((question) => question.id === questionId);
    if (position === -1) throw unknownQuestion(bankSlug, questionId);
    const current = learningOf(questions[position]);
    return questions.map((question, index) => (index === position ? { ...question, learning: { ...current, flagged } } : question));
  });
}
