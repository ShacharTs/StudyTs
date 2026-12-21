// The question bank's data shapes. Validation lives in examBank.ts, which re-exports these.
import type { VisualSpec } from '../types/visualSpec';

export type ExamBankQuestionType = 'multipleChoice' | 'openEnded';
export type ExamBankOrigin = 'original' | 'aiSolved';
// Generated items exist only inside a GeneratedExam. A bank never stores them, so the bank type rejects the value.
type GeneratedQuestionOrigin = 'original' | 'generated';

export interface ExamBankSolution {
  idealAnswer: string;
  rubricPoints: string[];
}

export type ExamLearningResult = 'correct' | 'wrong';

export interface ExamLearning {
  attempts: number;
  // Wrong attempts only. Hard questions are the ones missed twice or more; this count is what makes that computable.
  wrongCount?: number;
  lastResult: ExamLearningResult | null;
  flagged: boolean;
  lastAt?: string;
  // Leitner review schedule. No dueAt means due now.
  box?: number;
  streak?: number;
  dueAt?: string;
}

export const MAX_BOX = 5;

// What the app keeps for a course: nothing, only the student's own marks, or marks plus every attempt.
export type TrackingLevel = 'off' | 'marks' | 'full';

export type ExamDifficulty = 'easy' | 'medium' | 'hard' | 'superHard';
export type ExamMarkStatus = 'gotIt' | 'notSure';
// What the marks route takes: only what changes, with null to clear. Must redo is sent as a status.
export interface MarkPatch {
  difficulty?: ExamDifficulty | null;
  status?: ExamMarkStatus | 'redo' | null;
  starred?: boolean | null;
  note?: string | null;
  tags?: string[] | null;
}

// What "Clear my history" removes.
export type ClearScope = 'results' | 'marks' | 'all';

// The student's own judgement of a question, independent of right and wrong. Must redo is not stored here:
// it is learning.flagged, so flags set before marks existed carry over without a migration.
export interface ExamMarks {
  difficulty?: ExamDifficulty;
  status?: ExamMarkStatus;
  starred?: boolean;
  note?: string;
  tags?: string[];
  markedAt?: string;
}

export type ExamFigure =
  | { kind: 'image'; src: string; caption?: string; page?: number }
  | { kind: 'spec'; spec: VisualSpec; caption?: string };

export interface ExamBankQuestion {
  id: string;
  index: number;
  topic: string;
  type: ExamBankQuestionType;
  text: string;
  options: Record<string, string> | null;
  // A letter for single-select, a list of letters for multi-select, null when the key is missing.
  correctAnswer: string | string[] | null;
  solution: ExamBankSolution | null;
  explanation: string;
  origin: ExamBankOrigin;
  needsReview: boolean;
  tags: string[];
  // Optional in the type so older callers and generated items compile. validateExamBank always fills them.
  learning?: ExamLearning;
  marks?: ExamMarks;
  answerChecked?: boolean;
  figures?: ExamFigure[];
  // Pictures that are part of the answer, so they show only when the answer does.
  answerFigures?: ExamFigure[];
}

export interface ExamBankSource {
  filename: string;
  // 'manual' holds the questions a student typed or pasted: no file stands behind it.
  type: 'pdf' | 'manual';
  sha256: string;
  importedAt: string;
  subject: string;
  courseId?: string;
  totalQuestions: number;
  // The number the next new question id takes. Kept on disk so an id freed by a delete is never handed out again.
  // Optional in the type so callers building a source do not set it; validateExamBank always fills it.
  nextQuestionNumber?: number;
}

export interface ExamBank {
  source: ExamBankSource;
  questions: ExamBankQuestion[];
}

export interface GeneratedExamQuestion extends Omit<ExamBankQuestion, 'origin'> {
  origin: GeneratedQuestionOrigin;
}

export interface GeneratedExam {
  id: string;
  title: string;
  createdAt: string;
  courseId?: string;
  mode: 'original' | 'generated' | 'mix';
  counts: { multipleChoice: number; openEnded: number };
  questions: GeneratedExamQuestion[];
}

export type ExamBankValidation = { ok: true; bank: ExamBank } | { ok: false; errors: string[] };
