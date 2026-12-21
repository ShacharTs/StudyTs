import { errorMessage } from '../../../src/core/shared/valueHelpers.js';
/** MCP tools for question banks. Each handler goes through bankStore, the same store the app's HTTP routes use, so an agent's change looks like one made in the app. */
import fs from 'fs/promises';
import path from 'path';
import { createHash } from 'node:crypto';
import type { McpToolDefinition } from './BaseMcpServer.js';
import {
  validateExamBank,
  type ExamBankQuestion,
  type ExamFigure,
} from '../../../src/core/shared/examBank.js';
import { assertValidMagicBytes, sanitizeUploadFilename } from '../../../vite-plugins/uploadValidation.js';
import { assetFileOfUrl, courseAssetsDir } from '../../utils/assetPaths.js';
import { ScannedPdfError } from '../../exams/bankExtract.js';
import { readPdfPages } from '../../exams/examPdfPages.js';
import { MARK_FIELDS, setQuestionMarks } from '../../exams/bankMarks.js';
import { hasUsableKey, inTurn, listBanks, readBank, readSource, claimSlug, updateQuestion, writeBank, addTypedQuestions } from '../../exams/bankStore.js';
import { MAX_TYPED_PER_SAVE, PLAIN_COURSE_ID, isPlainBody } from '../../routes/examBankSupport.js';

// Same threshold as bankExtract.ts, so the app's import and the agent's reader refuse the same PDFs.
const MIN_AVERAGE_CHARS_PER_PAGE = 50;
const MAX_FIGURE_BYTES = 25 * 1024 * 1024;
// Figures live next to the course's other assets, under one folder for exam questions.
const FIGURE_TOPIC = 'exam-studio';
const ASSET_PREFIX = '/assets/';

export const EXAM_TOOLS: McpToolDefinition[] = [
  {
    name: 'add_exam_questions',
    description:
      'Saves exam questions: with filename + subject, a new bank; without, appends to the course bank, all or none. Answers await review; returns skipped repeats.',
    inputSchema: {
      type: 'object',
      properties: {
        courseId: { type: 'string', description: 'Required when appending; optional for a new bank' },
        filename: { type: 'string', description: 'New bank: file name' },
        subject: { type: 'string', description: 'New bank: subject (required with filename)' },
        questions: { type: 'array', items: { type: 'object' } },
      },
      required: ['questions'],
    },
  },
  {
    name: 'update_question',
    description:
      'Changes one question; send only what changes. answer, or solution {idealAnswer, rubricPoints} (AI, marked for review). One figure: imagePath, dataBase64 or visualSpec. difficulty/status/starred/note/tags are the student\'s marks: only on their request.',
    inputSchema: {
      type: 'object',
      properties: {
        slug: { type: 'string' },
        questionId: { type: 'string' },
        answer: { type: ['string', 'array'], items: { type: 'string' } },
        solution: { type: 'object' },
        imagePath: { type: 'string' },
        dataBase64: { type: 'string' },
        visualSpec: { type: 'object' },
        caption: { type: 'string' },
        difficulty: { type: ['string', 'null'], enum: ['easy', 'medium', 'hard', 'superHard', null] },
        status: { type: ['string', 'null'], enum: ['redo', 'gotIt', 'notSure', null] },
        starred: { type: ['boolean', 'null'] },
        note: { type: ['string', 'null'] },
        tags: { type: ['array', 'null'], items: { type: 'string' } },
      },
      required: ['slug', 'questionId'],
    },
  },
];

async function addExamQuestions(args: Record<string, unknown>) {
  const { courseId, questions } = args;
  // The id becomes part of a file name, so the app's route and this tool accept the same ids.
  if (typeof courseId !== 'string' || !PLAIN_COURSE_ID.test(courseId)) throw new Error('courseId must be a plain course id');
  if (!Array.isArray(questions) || questions.length === 0 || questions.length > MAX_TYPED_PER_SAVE || !questions.every(isPlainBody)) {
    throw new Error(`questions must be a list of 1 to ${MAX_TYPED_PER_SAVE} questions`);
  }
  return addTypedQuestions(courseId, questions, { fromAgent: true });
}

// Same bank store and validator as the HTTP import, so a bank saved by an agent looks like one saved from the app.
async function saveExamBank(args: Record<string, unknown>) {
  const source = {
    filename: args.filename,
    // The validator accepts only "pdf" in v1, so an agent-saved bank is tagged the same way.
    type: 'pdf',
    // No uploaded file exists here, so the hash of the submitted questions gives the bank a stable identity.
    sha256: createHash('sha256').update(JSON.stringify(args.questions ?? null)).digest('hex'),
    importedAt: new Date().toISOString(),
    subject: args.subject,
    ...(args.courseId !== undefined ? { courseId: args.courseId } : {}),
  };
  const result = validateExamBank({ source, questions: args.questions });
  if (!result.ok) throw new Error(`Invalid exam bank: ${result.errors.join('; ')}`);
  const slug = await claimSlug(String(args.filename), new Date());
  await writeBank(slug, result.bank);
  return {
    slug,
    questionCount: result.bank.questions.length,
    needsReviewCount: result.bank.questions.filter((question) => question.needsReview).length,
  };
}

async function listExamBanks(args: Record<string, unknown>) {
  const courseId = String(args.courseId);
  // Damaged banks have no source to match, so they are left out of a course listing.
  return (await listBanks()).flatMap((entry) => ('source' in entry && entry.source.courseId === courseId
    ? [{
      slug: entry.slug,
      filename: entry.source.filename,
      subject: entry.source.subject,
      questionCount: entry.questionCount,
      answeredCount: entry.answeredCount,
      needsReviewCount: entry.needsReviewCount,
    }]
    : []));
}

async function listUnansweredQuestions(args: Record<string, unknown>) {
  const courseId = String(args.courseId);
  const rows: { slug: string; questionId: string; type: string; text: string; options: Record<string, string> | null }[] = [];
  for (const entry of await listBanks()) {
    if (!('source' in entry) || entry.source.courseId !== courseId) continue;
    const bank = await readBank(entry.slug);
    for (const question of bank.questions) {
      if (hasUsableKey(question)) continue;
      rows.push({ slug: entry.slug, questionId: question.id, type: question.type, text: question.text, options: question.options });
    }
  }
  return rows;
}

// Reads the bank and finds one question, so every tool reports an unknown slug or id the same way.
async function questionOf(slug: string, questionId: string) {
  const bank = await readBank(slug);
  const question = bank.questions.find((entry) => entry.id === questionId);
  if (!question) throw new Error(`Unknown question "${questionId}" in exam bank "${slug}"`);
  return { bank, question };
}

function answerPatch(question: ExamBankQuestion, answer: unknown): Partial<ExamBankQuestion> {
  if (question.type !== 'multipleChoice') throw new Error('answer is only for multiple choice; use solution for open questions');
  const letters = (Array.isArray(answer) ? answer : [answer]).map(String);
  checkOptionLetters(letters, Object.keys(question.options ?? {}));
  return { correctAnswer: Array.isArray(answer) ? letters : letters[0] };
}

function checkOptionLetters(letters: string[], known: string[]): void {
  if (letters.length === 0 || letters.some((letter) => !known.includes(letter))) {
    throw new Error(`answer must be option letters from ${known.join(', ')}`);
  }
}

function solutionPatch(question: ExamBankQuestion, raw: unknown): Partial<ExamBankQuestion> {
  if (question.type !== 'openEnded') throw new Error('solution is only for open questions; use answer for multiple choice');
  const solution = raw as { idealAnswer?: unknown; rubricPoints?: unknown } | null;
  if (typeof solution?.idealAnswer !== 'string' || !Array.isArray(solution.rubricPoints)) {
    throw new Error('solution needs idealAnswer (text) and rubricPoints (list)');
  }
  return { solution: { idealAnswer: solution.idealAnswer, rubricPoints: solution.rubricPoints.map(String) } };
}

async function setQuestionAnswer(args: Record<string, unknown>) {
  const slug = String(args.slug);
  const questionId = String(args.questionId);
  if ((args.answer === undefined) === (args.solution === undefined)) throw new Error('Give exactly one of answer or solution');
  return inTurn(slug, async () => {
    const { question } = await questionOf(slug, questionId);
    // An original key is the teacher's; an AI answer must never replace it.
    if (hasUsableKey(question)) throw new Error(`Question "${questionId}" already has an answer key`);

    const patch = args.answer !== undefined ? answerPatch(question, args.answer) : solutionPatch(question, args.solution);
    const origin = args.origin === 'original' ? 'original' : 'aiSolved';
    const answerChecked = origin === 'original';
    await updateQuestion(slug, questionId, { ...patch, origin, answerChecked });
    return { slug, questionId, origin, answerChecked };
  });
}

// One piece of the list: "2" or "1-3".
function pagesOfPart(part: string, text: string, pageCount: number): number[] {
  const match = /^(\d+)(?:-(\d+))?$/.exec(part);
  if (!match) throw new Error(`pages must look like "2" or "1-3,5", got "${text}"`);
  const from = Number(match[1]);
  const to = match[2] === undefined ? from : Number(match[2]);
  if (from < 1 || to > pageCount || from > to) throw new Error(`pages "${part}" is outside 1-${pageCount}`);
  return Array.from({ length: to - from + 1 }, (_, offset) => from + offset);
}

// "2", "1-3,5" -> sorted page numbers. Anything else is refused so a typo cannot read the whole PDF by accident.
function parsePages(raw: unknown, pageCount: number): number[] {
  if (raw === undefined) return Array.from({ length: pageCount }, (_, index) => index + 1);
  const text = String(raw);
  const pages = new Set<number>();
  for (const part of text.split(',').map((item) => item.trim()).filter(Boolean)) {
    for (const page of pagesOfPart(part, text, pageCount)) pages.add(page);
  }
  if (pages.size === 0) throw new Error(`pages "${text}" selects no page`);
  return [...pages].sort((a, b) => a - b);
}

async function readExamSource(args: Record<string, unknown>) {
  const slug = String(args.slug);
  const buffer = await readSource(slug);
  let pages: string[];
  try {
    pages = await readPdfPages(buffer);
  } catch {
    // The PDF library's message is about its internals; the caller needs to know the file is the problem.
    throw new Error('Could not read this PDF');
  }
  // The scan check looks at every page, so one blank page the caller did not ask for cannot hide a scanned file.
  const total = pages.reduce((sum, page) => sum + page.trim().length, 0);
  if (pages.length === 0 || total / pages.length < MIN_AVERAGE_CHARS_PER_PAGE) throw new ScannedPdfError();
  const selected = parsePages(args.pages, pages.length);
  return { slug, pageCount: pages.length, pages: selected.map((page) => ({ page, text: pages[page - 1] })) };
}

// Only PNG, JPEG and WebP are kept as figures. The magic bytes decide the type, not the caller's word.
function imageExtensionOf(buffer: Buffer): string {
  for (const extension of ['png', 'jpg', 'webp']) {
    try {
      assertValidMagicBytes(buffer, extension);
      return extension;
    } catch {
      // Not this format; the next candidate is tried. If none matches, the throw below reports it.
    }
  }
  throw new Error('File content does not match a PNG, JPEG or WebP signature');
}

// Validation runs before any write, so a refused image leaves no file behind.
async function storeFigureImage(courseId: string, buffer: Buffer): Promise<string> {
  if (buffer.length === 0 || buffer.length > MAX_FIGURE_BYTES) throw new Error('Figure must be between 1 byte and 25 MB');
  const extension = imageExtensionOf(buffer);
  const name = sanitizeUploadFilename(`figure.${extension}`);
  // courseAssetsDir checks the course id as a path segment, so a hostile id cannot leave the assets folder.
  const file = path.join(courseAssetsDir(courseId), FIGURE_TOPIC, name);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, buffer);
  return `${ASSET_PREFIX}${courseId}/${FIGURE_TOPIC}/${name}`;
}

// An agent can point at an image already in the assets folder; the path must stay inside it and exist.
async function checkStoredAsset(src: string): Promise<string> {
  if (!src.startsWith(ASSET_PREFIX)) throw new Error(`imagePath must be a stored /assets/ path, got "${src}"`);
  const file = assetFileOfUrl(src);
  if (!file) throw new Error(`imagePath "${src}" points outside the assets folder`);
  try {
    await fs.access(file);
  } catch {
    throw new Error(`imagePath "${src}" does not exist`);
  }
  return src;
}

// The figure the caller described: a VisualSpec, a stored image path, or inline image data.
async function figureFromArgs(args: Record<string, unknown>, courseId: string): Promise<ExamFigure> {
  const caption = args.caption === undefined ? {} : { caption: String(args.caption) };
  if (args.visualSpec !== undefined) {
    return { kind: 'spec', spec: args.visualSpec as Extract<ExamFigure, { kind: 'spec' }>['spec'], ...caption };
  }
  if (args.imagePath !== undefined) return { kind: 'image', src: await checkStoredAsset(String(args.imagePath)), ...caption };
  const src = await storeFigureImage(courseId, Buffer.from(String(args.dataBase64), 'base64'));
  return { kind: 'image', src, ...caption };
}

async function attachQuestionFigure(args: Record<string, unknown>) {
  const slug = String(args.slug);
  const questionId = String(args.questionId);
  const given = ['imagePath', 'dataBase64', 'visualSpec'].filter((key) => args[key] !== undefined);
  if (given.length !== 1) throw new Error('Give exactly one of imagePath, dataBase64 or visualSpec');
  return inTurn(slug, async () => {
    const { bank, question } = await questionOf(slug, questionId);
    const courseId = bank.source.courseId;
    if (!courseId) throw new Error('This exam bank has no courseId, so a figure has no assets folder');

    const figure = await figureFromArgs(args, courseId);
    // The store validator checks the figure's shape, so a bad VisualSpec is refused before the bank is written.
    await updateQuestion(slug, questionId, { figures: [...(question.figures ?? []), figure] });
    return { slug, questionId, figureCount: (question.figures ?? []).length + 1 };
  });
}

async function setMarks(args: Record<string, unknown>) {
  const slug = String(args.slug);
  const questionId = String(args.questionId);
  await setQuestionMarks(slug, questionId, Object.fromEntries(MARK_FIELDS.map((field) => [field, args[field]])));
  const { question } = await questionOf(slug, questionId);
  return { slug, questionId, mustRedo: question.learning?.flagged === true, marks: question.marks ?? {} };
}

// add_exam_questions: a filename means a new bank, otherwise questions are appended to the course bank.
function saveExamQuestions(args: Record<string, unknown>) {
  return args.filename === undefined ? addExamQuestions(args) : saveExamBank(args);
}

// update_question: runs each part that was sent (answer, figure, marks). Parts are checked in turn, so an error stops the rest.
type QuestionStage = 'answer' | 'figure' | 'marks';
type QuestionStageStatus = 'applied' | 'failed' | 'notRun';

const QUESTION_PARTS: Array<{ part: QuestionStage; keys: ReadonlyArray<string>; run: (args: Record<string, unknown>) => Promise<unknown> }> = [
  { part: 'answer', keys: ['answer', 'solution'], run: setQuestionAnswer },
  { part: 'figure', keys: ['imagePath', 'dataBase64', 'visualSpec'], run: attachQuestionFigure },
  { part: 'marks', keys: MARK_FIELDS, run: setMarks },
];

function updateQuestionTool(args: Record<string, unknown>) {
  return inTurn(String(args.slug), () => applyQuestionStages(args));
}

async function applyQuestionStages(args: Record<string, unknown>) {
  const sent = QUESTION_PARTS.filter(({ keys }) => keys.some((key) => args[key] !== undefined));
  if (sent.length === 0) throw new Error('Send an answer, solution, figure or mark to change');
  const done: Record<string, unknown> = {};
  const stages = Object.fromEntries(sent.map(({ part }) => [part, 'notRun'])) as Partial<Record<QuestionStage, QuestionStageStatus>>;
  for (const { part, run } of sent) {
    try {
      done[part] = await run(args);
      stages[part] = 'applied';
    } catch (error) {
      stages[part] = 'failed';
      const status = Object.keys(done).length > 0 ? 'partial' : 'failed';
      const detail = { status, slug: args.slug, questionId: args.questionId, stages };
      throw new Error(`update_question ${part} failed: ${errorMessage(error)}\nStage status: ${JSON.stringify(detail)}`, { cause: error });
    }
  }
  return { slug: args.slug, questionId: args.questionId, ...done, stages };
}

export function createExamTools(): Record<string, (args: Record<string, unknown>) => Promise<unknown>> {
  return {
    list_exam_banks: listExamBanks,
    read_exam_source: readExamSource,
    list_unanswered_questions: listUnansweredQuestions,
    add_exam_questions: saveExamQuestions,
    update_question: updateQuestionTool,
  };
}
