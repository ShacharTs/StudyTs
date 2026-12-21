/** Pure rules for the Study tab: what counts as answered, the practice lists, filtering and the save patch. No React, no i18n. */
import type { ExamBankQuestion } from '@core/shared/examBank';
import type { QuestionPatch } from './examStudioApi';

export interface StudyItem {
  slug: string;
  bankFilename: string;
  question: ExamBankQuestion;
}

// Question ids repeat across banks, so every card, flag and open state is keyed by bank and question.
export function itemKey(item: StudyItem): string {
  return `${item.slug}/${item.question.id}`;
}

type TypeFilter = 'all' | 'multipleChoice' | 'openEnded';

// Derived lists the user practises from. Redo and Answered wrong overlap, so the badge counts them once.
export type PracticeList = 'redo' | 'wrong' | 'hard' | 'untried';

// What the list shows: every question, one practice list, or one topic (by topicGroupKey).
type StudyView = { kind: 'all' } | { kind: 'list'; list: PracticeList } | { kind: 'topic'; key: string };

export interface StudyFilter {
  view: StudyView;
  type: TypeFilter;
  query: string;
}

export function isAnswered(question: ExamBankQuestion): boolean {
  if (question.type === 'multipleChoice') return question.correctAnswer !== null;
  return question.solution !== null && question.solution.idealAnswer.trim() !== '';
}

export function isAiUnchecked(question: ExamBankQuestion): boolean {
  return question.origin === 'aiSolved' && question.answerChecked === false;
}

export function isWeak(question: ExamBankQuestion): boolean {
  return question.learning?.flagged === true || question.learning?.lastResult === 'wrong';
}

// Hard is computed from wrongCount, so a question missed twice stays Hard even after a later right answer.
type Learning = ExamBankQuestion['learning'];

const PRACTICE_TESTS: Record<PracticeList, (learning: Learning) => boolean> = {
  redo: (learning) => learning?.flagged === true,
  wrong: (learning) => learning?.lastResult === 'wrong',
  hard: (learning) => (learning?.attempts ?? 0) >= 2 && (learning?.wrongCount ?? 0) >= 2,
  untried: (learning) => (learning?.attempts ?? 0) === 0,
};

export function inPracticeList(question: ExamBankQuestion, list: PracticeList): boolean {
  return PRACTICE_TESTS[list](question.learning);
}

export interface Readiness {
  total: number;
  answered: number;
  weak: number;
  uncheckedAi: number;
}

export function readinessOf(items: StudyItem[]): Readiness {
  let answered = 0;
  let weak = 0;
  let uncheckedAi = 0;
  for (const { question } of items) {
    if (isAnswered(question)) answered += 1;
    if (isWeak(question)) weak += 1;
    if (isAiUnchecked(question)) uncheckedAi += 1;
  }
  return { total: items.length, answered, weak, uncheckedAi };
}

export interface TopicGroup {
  key: string;
  label: string;
  count: number;
}

export interface QuestionDraft {
  text: string;
  // Null means no key. Open questions never carry one.
  correctAnswer: string | null;
  // The model answer of an open question.
  idealAnswer?: string;
  figures?: ExamBankQuestion['figures'];
  answerFigures?: ExamBankQuestion['answerFigures'];
}

// An emptied model answer removes the solution; the rubric points stay with a changed one.
function solutionPatch(original: ExamBankQuestion, draft: QuestionDraft): QuestionPatch {
  if (original.type !== 'openEnded' || draft.idealAnswer === undefined) return {};
  const answer = draft.idealAnswer.trim();
  if (answer === (original.solution?.idealAnswer ?? '')) return {};
  return { solution: solutionFor(answer, original) };
}

function solutionFor(answer: string, original: ExamBankQuestion): ExamBankQuestion['solution'] | null {
  return answer ? { idealAnswer: answer, rubricPoints: original.solution?.rubricPoints ?? [] } : null;
}

function picturePatch(original: ExamBankQuestion, draft: QuestionDraft): QuestionPatch {
  const changed = (next: ExamBankQuestion['figures'], was: ExamBankQuestion['figures']) => next !== undefined && JSON.stringify(next) !== JSON.stringify(was ?? []);
  return {
    ...(changed(draft.figures, original.figures) ? { figures: draft.figures } : {}),
    ...(changed(draft.answerFigures, original.answerFigures) ? { answerFigures: draft.answerFigures } : {}),
  };
}

// Sends only what changed. A text edit must not repeat the key, because the server marks any sent key as the user's checked answer.
export function diffQuestionPatch(original: ExamBankQuestion, draft: QuestionDraft): QuestionPatch {
  const patch: QuestionPatch = {};
  const text = draft.text.trim();
  if (text !== original.text) patch.text = text;
  Object.assign(patch, solutionPatch(original, draft), picturePatch(original, draft));
  if (original.type === 'multipleChoice') {
    // A multi-select key cannot be shown in the single-letter select, so it counts as unchanged until the user picks one.
    const current = typeof original.correctAnswer === 'string' ? original.correctAnswer : null;
    if (draft.correctAnswer !== current) patch.correctAnswer = draft.correctAnswer;
  }
  return patch;
}

// Replaces {name} placeholders. Kept here so every label template fills the same way.
export function fill(template: string, values: Record<string, string | number>): string {
  return Object.keys(values).reduce((text, name) => text.split(`{${name}}`).join(String(values[name])), template);
}

// What the student tried on this page. Nothing here is saved: results come from practice sessions.
export interface Tried {
  picks: string[];
  shown: boolean;
  text: string;
}

export const NOT_TRIED: Tried = { picks: [], shown: false, text: '' };
