// Schema and validator for question banks. Banks come from AI output and from external agents over MCP,
// so every bank passes through validateExamBank before it is stored. Pure: no imports from server/ or components/.
import type { VisualSpec } from '../types/visualSpec';
import {
  MAX_BOX,
  type ExamBankQuestion, type ExamBankQuestionType, type ExamBankOrigin, type ExamBankSolution, type ExamBankSource,
  type ExamBankValidation, type ExamFigure, type ExamLearning, type ExamLearningResult, type ExamMarks,
} from './examBankTypes';
import { isRecord } from './valueHelpers';

export * from './examBankTypes';

type PlainObject = Record<string, unknown>;
type SourceFields = Omit<ExamBankSource, 'totalQuestions' | 'nextQuestionNumber'>;
type QuestionFields = Omit<ExamBankQuestion, 'id' | 'index'>;

const SOURCE_TYPES: ReadonlySet<unknown> = new Set<unknown>(['pdf', 'manual']);
const QUESTION_TYPES: ReadonlySet<string> = new Set(['multipleChoice', 'openEnded']);
const ORIGINS: ReadonlySet<string> = new Set(['original', 'aiSolved']);
const OPTION_KEY = /^[A-Z]$/;
const SHA256_HEX = /^[a-f0-9]{64}$/;

// Returns the trimmed text, or '' after recording the problem. Callers check errors.length before using the value.
function requireText(value: unknown, label: string, errors: string[]): string {
  if (typeof value !== 'string') {
    errors.push(`${label} must be a string`);
    return '';
  }
  const trimmed = value.trim();
  if (trimmed === '') errors.push(`${label} must not be empty`);
  return trimmed;
}

// Required text that must also pass a format check; an empty value already has its own error.
function requireMatching(value: unknown, label: string, ok: (text: string) => boolean, problem: string, errors: string[]): string {
  const text = requireText(value, label, errors);
  if (text !== '' && !ok(text)) errors.push(`${label} ${problem}`);
  return text;
}

const isIsoDate = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value));
const orDefault = (value: unknown, fallback: unknown): unknown => (value === undefined ? fallback : value);

// A count left out is 0; one that is there must be a whole number, 0 or more.
function countField(value: unknown, label: string, errors: string[]): number {
  const count = orDefault(value, 0);
  if (!Number.isInteger(count) || (count as number) < 0) errors.push(`${label} must be a whole number, 0 or more`);
  return count as number;
}

function requireStringList(value: unknown, label: string, errors: string[]): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    errors.push(`${label} must be a list of strings`);
    return [];
  }
  const trimmed = (value as string[]).map((item) => item.trim());
  if (trimmed.some((item) => item === '')) errors.push(`${label} must not contain empty items`);
  return trimmed;
}

// Trims and collapses whitespace, so two spellings of one topic are stored the same way.
export function normaliseTopic(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

// The rail groups by this key only; the stored topic keeps its casing.
export function topicGroupKey(value: string): string {
  return normaliseTopic(value).toLowerCase();
}

const LEARNING_RESULTS: ReadonlySet<unknown> = new Set<unknown>(['correct', 'wrong', null]);

// The last result, the flag and the last-practised date, each checked on its own.
function checkLearningFlags(raw: PlainObject, at: string, errors: string[]): { lastResult: unknown; flagged: unknown } {
  const lastResult = orDefault(raw.lastResult, null);
  if (!LEARNING_RESULTS.has(lastResult)) errors.push(`${at}.learning.lastResult must be "correct", "wrong" or null`);
  const flagged = orDefault(raw.flagged, false);
  if (typeof flagged !== 'boolean') errors.push(`${at}.learning.flagged must be a boolean`);
  if (raw.lastAt !== undefined && !isIsoDate(raw.lastAt)) errors.push(`${at}.learning.lastAt must be an ISO date`);
  return { lastResult, flagged };
}

// A missing learning record is a question never practised, so the defaults are the same as a new question.
function validateLearning(raw: unknown, at: string, errors: string[]): ExamLearning | null {
  if (raw === undefined) return { attempts: 0, wrongCount: 0, lastResult: null, flagged: false, box: 0, streak: 0 };
  if (!isRecord(raw)) {
    errors.push(`${at}.learning must be an object`);
    return null;
  }
  const before = errors.length;
  const attempts = countField(raw.attempts, `${at}.learning.attempts`, errors);
  // Older records have no wrongCount; they start at 0 and are not reconstructed from history.
  const wrongCount = countField(raw.wrongCount, `${at}.learning.wrongCount`, errors);
  const { lastResult, flagged } = checkLearningFlags(raw, at, errors);
  const schedule = validateSchedule(raw, at, errors);
  if (errors.length > before) return null;
  const lastAt = typeof raw.lastAt === 'string' ? raw.lastAt : undefined;
  return {
    attempts,
    wrongCount,
    lastResult: lastResult as ExamLearningResult | null,
    flagged: flagged as boolean,
    ...(lastAt ? { lastAt } : {}),
    ...schedule,
  };
}


interface FieldRule {
  field: string;
  valid: (value: unknown) => boolean;
  expected: string;
}

// Optional fields checked from a table: a missing one is fine, a wrong one is named in its own error.
function checkFields(raw: PlainObject, rules: FieldRule[], at: string, errors: string[]): void {
  for (const { field, valid, expected } of rules) {
    if (raw[field] !== undefined && !valid(raw[field])) errors.push(`${at}.${field} must be ${expected}`);
  }
}

const isWholeUpTo = (max: number) => (value: unknown) => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max;

const SCHEDULE_RULES: FieldRule[] = [
  { field: 'box', valid: isWholeUpTo(MAX_BOX), expected: `a whole number from 0 to ${MAX_BOX}` },
  { field: 'streak', valid: isWholeUpTo(Number.MAX_SAFE_INTEGER), expected: 'a whole number, 0 or more' },
  { field: 'dueAt', valid: isIsoDate, expected: 'an ISO date' },
];

function validateSchedule(raw: PlainObject, at: string, errors: string[]): Pick<ExamLearning, 'box' | 'streak' | 'dueAt'> {
  checkFields(raw, SCHEDULE_RULES, `${at}.learning`, errors);
  const { box = 0, streak = 0, dueAt } = raw as Pick<ExamLearning, 'box' | 'streak' | 'dueAt'>;
  return { box, streak, ...(dueAt ? { dueAt } : {}) };
}

const DIFFICULTIES: ReadonlySet<unknown> = new Set<unknown>(['easy', 'medium', 'hard', 'superHard']);
// 'redo' is accepted from agents and imports, then moved to learning.flagged.
const MARK_STATUSES: ReadonlySet<unknown> = new Set<unknown>(['gotIt', 'notSure', 'redo']);

const MARK_RULES: FieldRule[] = [
  { field: 'difficulty', valid: (value) => DIFFICULTIES.has(value), expected: 'easy, medium, hard or superHard' },
  { field: 'status', valid: (value) => MARK_STATUSES.has(value), expected: 'gotIt, notSure or redo' },
  { field: 'starred', valid: (value) => typeof value === 'boolean', expected: 'a boolean' },
  { field: 'note', valid: (value) => typeof value === 'string', expected: 'a string' },
  { field: 'tags', valid: (value) => Array.isArray(value) && value.every((tag) => typeof tag === 'string'), expected: 'a list of strings' },
  { field: 'markedAt', valid: isIsoDate, expected: 'an ISO date' },
];

// Empty values are dropped, so an unmarked question carries no marks object. A flagged question keeps no other status.
function cleanMarks(raw: ExamMarks, flagged: boolean): ExamMarks {
  const note = raw.note?.trim() ?? '';
  const tags = (raw.tags ?? []).map((tag) => tag.trim()).filter(Boolean);
  const entries: [keyof ExamMarks, unknown][] = [
    ['difficulty', raw.difficulty],
    ['status', flagged ? undefined : raw.status],
    ['starred', raw.starred || undefined],
    ['note', note || undefined],
    ['tags', tags.length > 0 ? tags : undefined],
    ['markedAt', raw.markedAt],
  ];
  return Object.fromEntries(entries.filter(([, value]) => value !== undefined)) as ExamMarks;
}

interface MarksCheck {
  marks?: ExamMarks;
  redo: boolean;
}

function validateMarks(raw: unknown, flagged: boolean, at: string, errors: string[]): MarksCheck {
  if (raw === undefined) return { redo: false };
  if (!isRecord(raw)) {
    errors.push(`${at}.marks must be an object`);
    return { redo: false };
  }
  const before = errors.length;
  checkFields(raw, MARK_RULES, `${at}.marks`, errors);
  if (errors.length > before) return { redo: false };
  const redo = (raw.status as string | undefined) === 'redo';
  const marks = cleanMarks(raw as ExamMarks, redo || flagged);
  // The date alone says nothing, unless it dates a Must redo, which the redo list is ordered by.
  const marked = redo || flagged || Object.keys(marks).some((key) => key !== 'markedAt');
  return { redo, ...(marked && Object.keys(marks).length > 0 ? { marks } : {}) };
}

// Old banks have no answerChecked; they were all hand-checked or original, so they default to true.
function validateAnswerChecked(raw: unknown, at: string, errors: string[]): boolean {
  if (raw === undefined) return true;
  if (typeof raw !== 'boolean') {
    errors.push(`${at}.answerChecked must be a boolean`);
    return true;
  }
  return raw;
}

// Figures are rendered as <img src>, so an image must be a plain /assets/ path. Nothing may climb out of it.
function isSafeAssetPath(src: string): boolean {
  return src.startsWith('/assets/') && !src.includes('\\') && !src.split('/').includes('..');
}

function optionalText(raw: unknown, label: string, errors: string[]): string | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string') {
    errors.push(`${label} must be a string`);
    return undefined;
  }
  const trimmed = raw.trim();
  return trimmed === '' ? undefined : trimmed;
}

// The spec is checked for its required keys only. The full visual spec rules belong to the spec validator, not the bank.
function validateImageFigure(raw: PlainObject, at: string, errors: string[]): Omit<Extract<ExamFigure, { kind: 'image' }>, 'caption'> {
  const src = requireMatching(raw.src, `${at}.src`, isSafeAssetPath, 'must be a /assets/ path without ".."', errors);
  if (raw.page === undefined) return { kind: 'image', src };
  const pageOk = Number.isInteger(raw.page) && (raw.page as number) >= 1;
  if (!pageOk) errors.push(`${at}.page must be a whole number from 1`);
  return { kind: 'image', src, ...(pageOk ? { page: raw.page as number } : {}) };
}

function validateSpecFigure(raw: PlainObject, at: string, errors: string[]): Omit<Extract<ExamFigure, { kind: 'spec' }>, 'caption'> {
  const spec = raw.spec;
  const shapeOk = isRecord(spec)
    && typeof spec.id === 'string'
    && typeof spec.viewBox === 'string'
    && Array.isArray(spec.elements)
    && Array.isArray(spec.steps);
  if (!shapeOk) errors.push(`${at}.spec must be a visual spec with id, viewBox, elements and steps`);
  return { kind: 'spec', spec: spec as VisualSpec };
}

const FIGURE_KINDS = { image: validateImageFigure, spec: validateSpecFigure } as const;

function validateFigure(raw: unknown, at: string, errors: string[]): ExamFigure | null {
  if (!isRecord(raw)) {
    errors.push(`${at} must be an object`);
    return null;
  }
  const before = errors.length;
  const caption = optionalText(raw.caption, `${at}.caption`, errors);
  const validateKind = raw.kind === 'image' || raw.kind === 'spec' ? FIGURE_KINDS[raw.kind] : null;
  if (!validateKind) {
    errors.push(`${at}.kind must be "image" or "spec"`);
    return null;
  }
  const figure = validateKind(raw, at, errors);
  if (errors.length > before) return null;
  return { ...figure, ...(caption ? { caption } : {}) } as ExamFigure;
}

function validateFigures(raw: unknown, at: string, errors: string[]): ExamFigure[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) {
    errors.push(`${at} must be a list`);
    return undefined;
  }
  const parsed = raw.map((item, position) => validateFigure(item, `${at}[${position}]`, errors));
  return parsed.filter((figure): figure is ExamFigure => figure !== null);
}

// The question's pictures and the answer's, each left out when the question has none.
function validatePictures(raw: PlainObject, at: string, errors: string[]): Pick<ExamBankQuestion, 'figures' | 'answerFigures'> {
  const figures = validateFigures(raw.figures, `${at}.figures`, errors);
  const answerFigures = validateFigures(raw.answerFigures, `${at}.answerFigures`, errors);
  return { ...(figures !== undefined ? { figures } : {}), ...(answerFigures !== undefined ? { answerFigures } : {}) };
}

function validateSource(raw: unknown, errors: string[]): SourceFields | null {
  if (!isRecord(raw)) {
    errors.push('source must be an object');
    return null;
  }
  const before = errors.length;
  const filename = requireText(raw.filename, 'source.filename', errors);
  if (!SOURCE_TYPES.has(raw.type)) errors.push('source.type must be "pdf" or "manual"');
  const sha256 = requireMatching(raw.sha256, 'source.sha256', (text) => SHA256_HEX.test(text), 'must be a 64-character hex digest', errors);
  const importedAt = requireMatching(raw.importedAt, 'source.importedAt', isIsoDate, 'must be an ISO date', errors);
  const subject = requireText(raw.subject, 'source.subject', errors);
  if (raw.courseId !== undefined && typeof raw.courseId !== 'string') errors.push('source.courseId must be a string when present');
  if (errors.length > before) return null;

  const courseId = typeof raw.courseId === 'string' ? raw.courseId.trim() : '';
  return { filename, type: raw.type as ExamBankSource['type'], sha256, importedAt, subject, ...(courseId ? { courseId } : {}) };
}

function validateOptions(raw: unknown, at: string, errors: string[]): Record<string, string> | null {
  if (!isRecord(raw)) {
    errors.push(`${at}.options must be an object mapping letters to text`);
    return null;
  }
  const options: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!OPTION_KEY.test(key)) {
      errors.push(`${at}.options keys must be single capital letters`);
      return null;
    }
    options[key] = requireText(value, `${at}.options.${key}`, errors);
  }
  if (Object.keys(options).length < 2) errors.push(`${at}.options needs at least two options`);
  return options;
}

// A key must point at options that exist. Open questions have no letters, so any value there is a mistake.
function validateCorrectAnswer(
  raw: unknown,
  type: ExamBankQuestionType,
  options: Record<string, string> | null,
  at: string,
  errors: string[],
): string | string[] | null {
  if (raw === null || raw === undefined) return null;
  if (type === 'openEnded') {
    errors.push(`${at}.correctAnswer must be null for an openEnded question`);
    return null;
  }
  // The options check already failed for this question, so there is nothing to match the letters against.
  if (options === null) return null;

  const known = new Set(Object.keys(options));
  const checkLetter = (letter: string) => {
    if (!known.has(letter)) errors.push(`${at}.correctAnswer "${letter}" is not one of the options`);
  };
  if (typeof raw === 'string') {
    const letter = raw.trim();
    checkLetter(letter);
    return letter;
  }
  if (Array.isArray(raw) && raw.every((item) => typeof item === 'string') && raw.length > 0) {
    const letters = (raw as string[]).map((item) => item.trim());
    letters.forEach(checkLetter);
    return letters;
  }
  errors.push(`${at}.correctAnswer must be a letter, a non-empty list of letters, or null`);
  return null;
}

function validateSolution(raw: unknown, at: string, errors: string[]): ExamBankSolution | null {
  if (raw === null || raw === undefined) return null;
  if (!isRecord(raw)) {
    errors.push(`${at}.solution must be an object or null`);
    return null;
  }
  const idealAnswer = requireText(raw.idealAnswer, `${at}.solution.idealAnswer`, errors);
  const rubricPoints = requireStringList(raw.rubricPoints, `${at}.solution.rubricPoints`, errors);
  return { idealAnswer, rubricPoints };
}

// What the student did with a question: the review record and their own marks. Must redo moves from one to the other.
function validateStudy(raw: PlainObject, at: string, errors: string[]): Pick<ExamBankQuestion, 'learning' | 'marks'> | null {
  const learning = validateLearning(raw.learning, at, errors);
  const { marks, redo } = validateMarks(raw.marks, learning?.flagged === true, at, errors);
  if (learning === null) return null;
  return { learning: redo ? { ...learning, flagged: true } : learning, ...(marks ? { marks } : {}) };
}

function checkQuestionFlags(raw: PlainObject, at: string, errors: string[]): void {
  if (typeof raw.origin !== 'string' || !ORIGINS.has(raw.origin)) errors.push(`${at}.origin must be "original" or "aiSolved"`);
  if (typeof raw.explanation !== 'string') errors.push(`${at}.explanation must be a string`);
  if (typeof raw.needsReview !== 'boolean') errors.push(`${at}.needsReview must be a boolean`);
}

// Only a multiple-choice question has options; an open-ended one must leave them out or null.
function validateQuestionOptions(raw: unknown, type: ExamBankQuestionType, at: string, errors: string[]): Record<string, string> | null {
  if (type === 'multipleChoice') return validateOptions(raw, at, errors);
  if (raw !== null && raw !== undefined) errors.push(`${at}.options must be null for an openEnded question`);
  return null;
}

function validateQuestion(raw: unknown, position: number, errors: string[]): QuestionFields | null {
  const at = `questions[${position}]`;
  if (!isRecord(raw)) {
    errors.push(`${at} must be an object`);
    return null;
  }
  const before = errors.length;
  const topic = normaliseTopic(requireText(raw.topic, `${at}.topic`, errors));
  const text = requireText(raw.text, `${at}.text`, errors);
  const type = raw.type;
  if (typeof type !== 'string' || !QUESTION_TYPES.has(type)) {
    errors.push(`${at}.type must be "multipleChoice" or "openEnded"`);
    return null;
  }
  const questionType = type as ExamBankQuestionType;
  checkQuestionFlags(raw, at, errors);
  const tags = requireStringList(raw.tags, `${at}.tags`, errors);
  const options = validateQuestionOptions(raw.options, questionType, at, errors);
  const correctAnswer = validateCorrectAnswer(raw.correctAnswer, questionType, options, at, errors);
  const solution = validateSolution(raw.solution, at, errors);
  const study = validateStudy(raw, at, errors);
  const answerChecked = validateAnswerChecked(raw.answerChecked, at, errors);
  const pictures = validatePictures(raw, at, errors);
  if (errors.length > before || study === null) return null;

  // A question without its key cannot be graded or shown as solved, so it is queued for review instead of rejected.
  const keyMissing = questionType === 'multipleChoice' ? correctAnswer === null : solution === null;
  return {
    topic,
    type: questionType,
    text,
    options,
    correctAnswer,
    solution,
    explanation: (raw.explanation as string).trim(),
    origin: raw.origin as ExamBankOrigin,
    needsReview: keyMissing || (raw.needsReview as boolean),
    tags,
    ...study,
    answerChecked,
    ...pictures,
  };
}

// Marks, history, the redo list and UI keys hang off a question id, so an id never moves to another question.
const QUESTION_ID = /^q([1-9]\d{0,8})$/;

function validateCounter(raw: unknown, errors: string[]): number {
  if (raw === undefined) return 1;
  if (Number.isInteger(raw) && (raw as number) >= 1) return raw as number;
  errors.push('source.nextQuestionNumber must be a whole number from 1');
  return 1;
}

// A well-formed id is kept, the first time it appears. Every other question, new or with a repeated or malformed id,
// takes a number past both the counter and every kept id, so it cannot collide with one now or one deleted before.
function assignIds(rawIds: unknown[], counter: number): { ids: string[]; next: number } {
  const seen = new Set<string>();
  const kept = rawIds.map((id) => {
    if (typeof id !== 'string' || !QUESTION_ID.test(id) || seen.has(id)) return null;
    seen.add(id);
    return id;
  });
  let next = Math.max(counter, ...[...seen].map((id) => Number(id.slice(1)) + 1));
  const ids = kept.map((id) => {
    if (id !== null) return id;
    next += 1;
    return `q${next - 1}`;
  });
  return { ids, next };
}

// Indexes follow the position; ids are kept (see assignIds). Every problem is collected in one pass.
export function validateExamBank(raw: unknown): ExamBankValidation {
  if (!isRecord(raw)) return { ok: false, errors: ['bank must be an object'] };
  const errors: string[] = [];
  const sourceFields = validateSource(raw.source, errors);
  if (!Array.isArray(raw.questions)) {
    errors.push('questions must be an array');
    return { ok: false, errors };
  }
  const questions: QuestionFields[] = [];
  raw.questions.forEach((item, position) => {
    const question = validateQuestion(item, position, errors);
    if (question) questions.push(question);
  });
  const counter = validateCounter(isRecord(raw.source) ? raw.source.nextQuestionNumber : undefined, errors);
  if (errors.length > 0 || sourceFields === null) return { ok: false, errors };

  // Every question passed, so the raw list and the checked list line up one to one.
  const { ids, next } = assignIds(raw.questions.map((item) => (item as PlainObject).id), counter);
  return {
    ok: true,
    bank: {
      source: { ...sourceFields, totalQuestions: questions.length, nextQuestionNumber: next },
      questions: questions.map((question, position) => ({ ...question, id: ids[position], index: position + 1 })),
    },
  };
}
