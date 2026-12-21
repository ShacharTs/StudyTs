/** Builds practice exams from saved question banks, optionally with AI-written questions, and stores them under DATA_ROOT/exams/generated. */
import path from 'path';
import fs from 'fs/promises';
import { randomUUID } from 'node:crypto';
import { DATA_ROOT } from '../runtime/appPaths.js';
import { LIST_TIMEOUT_MS, withTimeout } from './bankStore.js';
import {
  validateExamBank,
  type ExamBank,
  type ExamBankQuestion,
  type ExamBankSource,
  type GeneratedExam,
  type GeneratedExamQuestion,
} from '../../src/core/shared/examBank.js';
import type { AiTextClient } from './aiTextClient.js';
import { normalizeQuestionText, parseQuestionReply } from './bankExtract.js';
import { errorMessage } from '../../src/core/shared/valueHelpers.js';
import { writeAtomic } from '../utils/atomicWrite.js';
import { removeInside, verifiedInside } from '../utils/safeRemove.js';
import { scopedLog } from '../utils/log.js';

const examsLog = scopedLog('exams');

export type GenerateMode = GeneratedExam['mode'];

export interface GenerateExamInput {
  banks: ExamBank[];
  mode: GenerateMode;
  multipleChoice: number;
  openEnded: number;
  client: AiTextClient;
  courseId?: string;
  title?: string;
  onStage?: (stage: string) => void;
}

export interface GenerateExamResult {
  exam: GeneratedExam;
  warnings: string[];
}

type QuestionKind = ExamBankQuestion['type'];
type Draft = Omit<GeneratedExamQuestion, 'id' | 'index'>;

// The bank validator checks question shape only. A generated item has no bank behind it, so it is checked against this placeholder.
const PLACEHOLDER_SOURCE: ExamBankSource = {
  filename: 'generated',
  type: 'pdf',
  sha256: '0'.repeat(64),
  importedAt: '1970-01-01T00:00:00.000Z',
  subject: 'Generated',
  totalQuestions: 0,
};

// Sample size for the prompt. Enough to show the style, small enough to keep the prompt short.
const SAMPLE_STEMS = 15;
const SAMPLE_TOPICS = 40;

// A question is only usable when its key (or model answer) is present and a person has not flagged it.
function hasKey(question: ExamBankQuestion): boolean {
  return question.type === 'multipleChoice' ? question.correctAnswer !== null : question.solution !== null;
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

// Picks from the banks only what can be shown as solved. The same question text in two banks counts once.
function pickOriginals(banks: ExamBank[], type: QuestionKind, count: number): Draft[] {
  const seen = new Set<string>();
  const pool: ExamBankQuestion[] = [];
  for (const bank of banks) {
    for (const question of bank.questions) {
      if (question.type !== type || question.needsReview || !hasKey(question)) continue;
      const key = normalizeQuestionText(question.text);
      if (seen.has(key)) continue;
      seen.add(key);
      pool.push(question);
    }
  }
  const picked = shuffle(pool)
    .slice(0, count)
    .map((question) => toDraft(question, 'original'));
  return picked;
}

// Bank ids and indexes are rebuilt when the exam is assembled, so only the content travels into the exam.
function toDraft(question: ExamBankQuestion, origin: Draft['origin']): Draft {
  return {
    topic: question.topic,
    type: question.type,
    text: question.text,
    options: question.options,
    correctAnswer: question.correctAnswer,
    solution: question.solution,
    explanation: question.explanation,
    origin,
    needsReview: question.needsReview,
    tags: question.tags,
  };
}

function buildGeneratePrompt(banks: ExamBank[], multipleChoice: number, openEnded: number): string {
  const topics = [...new Set(banks.flatMap((bank) => bank.questions.map((question) => question.topic)))].slice(0, SAMPLE_TOPICS);
  const allStems = banks.flatMap((bank) => bank.questions.map((question) => question.text));
  const stems = shuffle(allStems)
    .slice(0, SAMPLE_STEMS)
    .map((text) => text.slice(0, 300));
  return [
    'You write new exam questions in the subject and style of the sample material below. Write new questions; do not copy the samples.',
    `Write ${multipleChoice} multiple-choice questions and ${openEnded} open-ended questions.`,
    'Every multiple-choice question needs options (letters A, B, ...), correctAnswer (the letter, or a list of letters when several are correct), and an explanation.',
    'Every open-ended question needs solution with idealAnswer (a worked model answer) and rubricPoints (at least two grading points). Its options and correctAnswer are null.',
    'Reply with a JSON array only: no prose and no code fence. Each item is {"topic": string, "type": "multipleChoice" | "openEnded", "text": string, "options": {"A": string} | null, "correctAnswer": string | string[] | null, "solution": {"idealAnswer": string, "rubricPoints": string[]} | null, "explanation": string, "needsReview": false, "tags": string[]}.',
    '',
    JSON.stringify({ topics, sampleQuestions: stems }, null, 2),
  ].join('\n');
}

// The validator runs on each generated item, then the key rules apply. An item that fails any of them is dropped, never repaired.
function acceptGenerated(raw: unknown): Draft | null {
  const withOrigin = typeof raw === 'object' && raw !== null ? { ...raw, origin: 'aiSolved' } : raw;
  const result = validateExamBank({ source: PLACEHOLDER_SOURCE, questions: [withOrigin] });
  if (!result.ok) return null;
  const question = result.bank.questions[0];
  return isFullyKeyed(question) ? toDraft(question, 'generated') : null;
}

// A multiple choice item needs an answer and explanation; an open one needs a solution with rubric points.
function isFullyKeyed(question: ExamBankQuestion): boolean {
  return question.type === 'multipleChoice'
    ? question.correctAnswer !== null && question.explanation !== ''
    : question.solution !== null && question.solution.rubricPoints.length > 0;
}

async function generateItems(
  banks: ExamBank[],
  multipleChoice: number,
  openEnded: number,
  client: AiTextClient,
  warnings: string[],
): Promise<Draft[]> {
  const reply = await client.complete(buildGeneratePrompt(banks, multipleChoice, openEnded));
  let rawItems: unknown[];
  try {
    rawItems = parseQuestionReply(reply);
  } catch (error) {
    warnings.push(`The AI reply could not be read (${errorMessage(error)}). No new questions were added.`);
    return [];
  }
  const accepted = rawItems.map(acceptGenerated);
  const dropped = accepted.filter((item) => item === null).length;
  if (dropped > 0) warnings.push(`${dropped} generated question(s) were dropped: failed validation, or had no key or rubric.`);
  return accepted.filter((item): item is Draft => item !== null);
}

// Each type gets its own counts, so a short pool or a short reply is reported per type.
function reportShortfall(label: string, got: number, wanted: number, warnings: string[]): void {
  if (got < wanted) warnings.push(`Only ${got} of ${wanted} ${label} questions were available.`);
}

// How many of `total` come from the existing banks: none, half, or all.
function originalCount(mode: GenerateExamInput['mode'], total: number): number {
  if (mode === 'generated') return 0;
  return mode === 'mix' ? Math.floor(total / 2) : total;
}

export async function generateExam(input: GenerateExamInput): Promise<GenerateExamResult> {
  const warnings: string[] = [];
  // Mix splits each type in half, original first. The other modes put the whole count on one side.
  const originalMc = originalCount(input.mode, input.multipleChoice);
  const originalOpen = originalCount(input.mode, input.openEnded);
  const generatedMc = input.multipleChoice - originalMc;
  const generatedOpen = input.openEnded - originalOpen;

  input.onStage?.('Sampling questions from the banks');
  const originalMcPicked = pickOriginals(input.banks, 'multipleChoice', originalMc);
  const originalOpenPicked = pickOriginals(input.banks, 'openEnded', originalOpen);
  reportShortfall('multiple choice', originalMcPicked.length, originalMc, warnings);
  reportShortfall('open-ended', originalOpenPicked.length, originalOpen, warnings);

  let generatedItems: Draft[] = [];
  if (generatedMc + generatedOpen > 0) {
    input.onStage?.('Writing new questions with AI');
    generatedItems = await generateItems(input.banks, generatedMc, generatedOpen, input.client, warnings);
  }
  const generatedMcItems = generatedItems.filter((item) => item.type === 'multipleChoice').slice(0, generatedMc);
  const generatedOpenItems = generatedItems.filter((item) => item.type === 'openEnded').slice(0, generatedOpen);
  reportShortfall('new multiple choice', generatedMcItems.length, generatedMc, warnings);
  reportShortfall('new open-ended', generatedOpenItems.length, generatedOpen, warnings);

  input.onStage?.('Building the exam');
  const multipleChoice = shuffle([...originalMcPicked, ...generatedMcItems]);
  const openEndedItems = shuffle([...originalOpenPicked, ...generatedOpenItems]);
  const questions: GeneratedExamQuestion[] = [...multipleChoice, ...openEndedItems].map((item, position) => ({
    ...item,
    id: `q${position + 1}`,
    index: position + 1,
  }));

  return { exam: buildExam(input, questions, multipleChoice.length, openEndedItems.length), warnings };
}

function singleCourseId(banks: ExamBank[]): string | undefined {
  const ids = new Set(banks.map((bank) => bank.source.courseId).filter((id): id is string => Boolean(id)));
  return ids.size === 1 ? [...ids][0] : undefined;
}

function buildExam(input: GenerateExamInput, questions: GeneratedExamQuestion[], multipleChoice: number, openEnded: number): GeneratedExam {
  const createdAt = new Date().toISOString();
  const courseId = input.courseId ?? singleCourseId(input.banks);
  return {
    id: randomUUID(),
    title: input.title?.trim() || `Practice exam ${createdAt.slice(0, 10)}`,
    createdAt,
    ...(courseId ? { courseId } : {}),
    mode: input.mode,
    counts: { multipleChoice, openEnded },
    questions,
  };
}

// Generated exams live beside the banks, under the same data root as every other exam file.
const GENERATED_DIR = path.join(DATA_ROOT, 'exams', 'generated');
// randomUUID output only, so an id from the URL or MCP cannot name a file outside the folder.
const GENERATED_ID = /^[0-9a-f-]{36}$/;

export interface GeneratedExamSummary {
  id: string;
  title: string;
  createdAt: string;
  mode: GeneratedExam['mode'];
  counts: GeneratedExam['counts'];
}

function generatedFile(id: string): string {
  if (!GENERATED_ID.test(id)) throw new Error(`Invalid generated exam id "${id}"`);
  return path.join(GENERATED_DIR, `${id}.json`);
}


export async function saveGeneratedExam(exam: GeneratedExam): Promise<void> {
  await writeAtomic(generatedFile(exam.id), JSON.stringify(exam, null, 2));
}

export async function readGeneratedExam(id: string): Promise<GeneratedExam> {
  const file = generatedFile(id);
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new Error(`Unknown generated exam "${id}"`, { cause: error });
    throw error;
  }
  const parsed = JSON.parse(text) as Partial<GeneratedExam>;
  if (parsed.id !== id || !Array.isArray(parsed.questions)) throw new Error(`Generated exam "${id}" is damaged`);
  return parsed as GeneratedExam;
}

export function listGeneratedExams(): Promise<GeneratedExamSummary[]> {
  return withTimeout(scanGeneratedExams(), LIST_TIMEOUT_MS, 'Listing practice exams');
}

export async function deleteCourseGeneratedExams(courseId: string): Promise<number> {
  let names: string[];
  try {
    names = await fs.readdir(GENERATED_DIR);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 0;
    throw error;
  }
  let removed = 0;
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    const id = name.slice(0, -'.json'.length);
    if (!GENERATED_ID.test(id) || !(await verifiedInside(GENERATED_DIR, generatedFile(id)))) continue;
    try {
      const exam = await readGeneratedExam(id);
      if (exam.courseId === courseId && await removeInside(GENERATED_DIR, generatedFile(id))) removed += 1;
    } catch (error) {
      examsLog.warn(`Skipping damaged practice exam "${id}" during cleanup`, undefined, error);
    }
  }
  return removed;
}

async function scanGeneratedExams(): Promise<GeneratedExamSummary[]> {
  let names: string[];
  try {
    names = await fs.readdir(GENERATED_DIR);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  // A damaged file is skipped and logged, so one bad file never hides the other practice exams.
  const exams = await Promise.all(
    names
      .filter((name) => name.endsWith('.json') && GENERATED_ID.test(name.slice(0, -'.json'.length)))
      .map(async (name) => {
        const id = name.slice(0, -'.json'.length);
        try {
          return await readGeneratedExam(id);
        } catch (error) {
          examsLog.warn(`Skipping damaged practice exam "${id}"`, undefined, error);
          return null;
        }
      }),
  );
  return exams
    .filter((exam): exam is GeneratedExam => exam !== null)
    .map(({ id, title, createdAt, mode, counts }) => ({ id, title, createdAt, mode, counts }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
