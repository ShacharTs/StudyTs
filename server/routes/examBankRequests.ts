// Request checks for the exam bank routes. Each returns the message for a 400 (or 415), or null when the request is fine,
// so the route handlers stay a straight line of "check, then do".
import type { Request } from 'express';
import type { ExamBankQuestion } from '../../src/core/shared/examBank.js';
import { EDITABLE_FIELDS, MAX_ANSWER_CHARS, MAX_ATTEMPTS_PER_RUN, MAX_GENERATED_COUNT, MAX_TYPED_PER_SAVE, PLAIN_COURSE_ID, decodedHeader, isAttempt, isCount, isPlainBody } from './examBankSupport.js';

const GENERATE_MODES = ['original', 'generated', 'mix'];
const AUTO_SOLVE_VALUES = ['true', 'false'];
const NO_ANSWER: unknown[] = [undefined, null];

export function importHeaderProblem(req: Request): string | null {
  const encodedName = req.header('x-upload-filename');
  if (!encodedName || !Buffer.isBuffer(req.body) || req.body.length === 0) return 'x-upload-filename header and raw file bytes are required';
  const autoHeader = req.header('x-auto-solve') ?? 'true';
  if (!AUTO_SOLVE_VALUES.includes(autoHeader)) return 'x-auto-solve must be "true" or "false"';
  return null;
}

// The course the upload belongs to; a blank header means none.
export function uploadCourseId(req: Request): string | undefined {
  const courseHeader = req.header('x-upload-course');
  if (!courseHeader) return undefined;
  return decodedHeader(courseHeader).trim() || undefined;
}

// Import is PDF only in v1.
export function unsupportedImport(extension: string): string | null {
  if (extension === 'docx') return 'DOCX is not supported yet';
  return extension === 'pdf' ? null : 'Only PDF is supported in this version';
}

const isSlugList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length > 0 && value.every((slug) => typeof slug === 'string');

export function generateBodyProblem(body: Record<string, unknown>): string | null {
  const { bankSlugs, mode, multipleChoice, openEnded, persist = true } = body;
  if (!isSlugList(bankSlugs)) return 'bankSlugs must be a non-empty list of bank slugs';
  if (typeof mode !== 'string' || !GENERATE_MODES.includes(mode)) return 'mode must be original, generated or mix';
  if (!isCount(multipleChoice) || !isCount(openEnded)) return `multipleChoice and openEnded must be whole numbers from 0 to ${MAX_GENERATED_COUNT}`;
  if (typeof persist !== 'boolean') return 'persist must be true or false';
  if (multipleChoice + openEnded === 0) return 'Ask for at least one question';
  return null;
}

const isAnswerShape = (answer: unknown): boolean =>
  answer === undefined
  || answer === null
  || typeof answer === 'string'
  || (Array.isArray(answer) && answer.length > 0 && answer.every((letter) => typeof letter === 'string'));

const nonEmpty = (value: unknown) => typeof value === 'string' && value.trim() !== '';
const blankText = (body: Record<string, unknown>, key: string) => key in body && !nonEmpty(body[key]);

// A question edit, checked before the bank is read.
export function editBodyProblem(body: Record<string, unknown>, keys: string[]): string | null {
  const unknown = keys.filter((key) => !EDITABLE_FIELDS.has(key));
  if (unknown.length > 0) return `Unknown field: ${unknown.join(', ')}`;
  if (keys.length === 0) return 'Send at least one field to change';
  if (!isAnswerShape(body.correctAnswer)) return 'correctAnswer must be one letter, a non-empty list of letters, or null';
  if (blankText(body, 'text') || blankText(body, 'topic')) return 'text and topic must be non-empty strings';
  if ('answerChecked' in body && typeof body.answerChecked !== 'boolean') return 'answerChecked must be true or false';
  return null;
}

// A hand-set key must fit the question: multiple choice only, and only its own option letters.
// Checked here, not left to the store: the store's refusal is a server-side message, not a 400 the user can act on.
export function keyProblem(question: ExamBankQuestion, answer: unknown): string | null {
  if (NO_ANSWER.includes(answer)) return null;
  if (question.type !== 'multipleChoice') return 'Only multiple-choice questions take a hand-set key in this version';
  const letters = Object.keys(question.options ?? {});
  const picked = Array.isArray(answer) ? answer : [answer];
  const unknown = picked.filter((letter) => !letters.includes(letter));
  return unknown.length > 0 ? `${unknown.join(', ')} is not an option of this question (options: ${letters.join(', ')})` : null;
}

// Setting a key or solution is the user's decision, so it marks the answer as original and checked, unless the body says otherwise.
export function editPatch(body: Record<string, unknown>, keys: string[]): Partial<ExamBankQuestion> {
  const patch = Object.fromEntries(keys.map((key) => [key, body[key]])) as Partial<ExamBankQuestion>;
  if ('correctAnswer' in patch || 'solution' in patch) {
    patch.origin = 'original';
    if (!('answerChecked' in patch)) patch.answerChecked = true;
  }
  return patch;
}

export function gradeAnswerProblem(answer: unknown): string | null {
  const valid = typeof answer === 'string' && answer.trim() !== '' && answer.length <= MAX_ANSWER_CHARS;
  return valid ? null : `answer must be text of 1 to ${MAX_ANSWER_CHARS} characters`;
}

export function typedQuestionsProblem(courseId: unknown, questions: unknown): string | null {
  if (typeof courseId !== 'string' || !PLAIN_COURSE_ID.test(courseId)) return 'courseId must be a plain course id';
  const valid = Array.isArray(questions) && questions.length > 0 && questions.length <= MAX_TYPED_PER_SAVE && questions.every(isPlainBody);
  return valid ? null : `questions must be a list of 1 to ${MAX_TYPED_PER_SAVE} questions`;
}

export function attemptsProblem(list: unknown): string | null {
  const valid = Array.isArray(list) && list.length > 0 && list.length <= MAX_ATTEMPTS_PER_RUN && list.every(isAttempt);
  return valid ? null : `attempts must be a list of 1 to ${MAX_ATTEMPTS_PER_RUN} items, each with a questionId and a result of "correct", "wrong" or "partly"`;
}

export function figureBodyProblem(questionId: unknown, src: unknown): string | null {
  if (typeof questionId !== 'string') return 'questionId is required';
  return typeof src === 'string' ? null : 'src is required';
}
