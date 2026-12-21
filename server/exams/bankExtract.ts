/** Turns PDF pages into a validated question bank. Pages and the AI client come in as arguments, so this file never reads a file or calls the network itself. */
import {
  normaliseTopic,
  topicGroupKey,
  validateExamBank,
  type ExamBank,
  type ExamBankQuestion,
} from '../../src/core/shared/examBank.js';
import type { AiTextClient } from './aiTextClient.js';
import { errorMessage } from '../../src/core/shared/valueHelpers.js';

export const SCANNED_PDF_MESSAGE =
  'Scanned or image-only PDF detected. Digital text extraction is required (OCR is not supported in v1).';

// The routes map this class to a specific response, so they can tell a scan apart from a broken file.
export class ScannedPdfError extends Error {
  constructor() {
    super(SCANNED_PDF_MESSAGE);
    this.name = 'ScannedPdfError';
  }
}

// Conservative default: leaves room in a typical context window for the prompt and the reply.
// ponytail: one budget for every provider, tune per provider once the chat proxy reports its context limit.
const maxCharsPerChunk = 24000;
const minAverageCharsPerPage = 50;
// Repeated text at a chunk boundary, so a stem or key cut by the split is seen whole in the next chunk.
const overlapWords = 250;

export interface ExtractBankInput {
  pages: string[];
  filename: string;
  sha256: string;
  subject?: string;
  courseId?: string;
  autoSolveMissingAnswers: boolean;
  client: AiTextClient;
  onStage?: (stage: string) => void;
}

export interface ExtractBankResult {
  bank: ExamBank;
  warnings: string[];
}

// An average is used instead of a per-page check, so one page with a stray caption does not hide a scanned document.
function assertDigitalText(pages: string[]): void {
  const total = pages.reduce((sum, page) => sum + page.trim().length, 0);
  if (pages.length === 0 || total / pages.length < minAverageCharsPerPage) throw new ScannedPdfError();
}

// Whole pages only. A page larger than the budget goes out alone, because splitting it would cut questions in half.
function chunkPages(pages: string[]): string[] {
  const chunks: string[] = [];
  let current: string[] = [];
  let size = 0;
  for (const page of pages) {
    if (current.length > 0 && size + page.length > maxCharsPerChunk) {
      chunks.push(current.join('\n'));
      current = [];
      size = 0;
    }
    current.push(page);
    size += page.length;
  }
  if (current.length > 0) chunks.push(current.join('\n'));
  return chunks;
}

function tailWords(text: string, count: number): string {
  return text.split(/\s+/).filter(Boolean).slice(-count).join(' ');
}

// Lowercase, no punctuation, single spaces. Unicode letters stay, so Hebrew questions still compare correctly.
export function normalizeQuestionText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Subject-agnostic on purpose: the rules are about the question shape, not the course.
// One spelling per topic, the first one seen. Keys on the group key, so "Flow control" and " flow  CONTROL" are one topic.
function canonicalTopics(topics: string[]): Map<string, string> {
  const canonical = new Map<string, string>();
  for (const topic of topics) {
    const key = topicGroupKey(topic);
    if (!canonical.has(key)) canonical.set(key, normaliseTopic(topic));
  }
  return canonical;
}

function buildExtractPrompt(
  text: string,
  overlap: string,
  knownTopics: string[],
  autoSolveMissingAnswers: boolean,
): string {
  const solvingRule = autoSolveMissingAnswers
    ? 'If a question has no answer key (or an open question has no model answer), solve it yourself, set origin to "aiSolved", and fill correctAnswer or solution.'
    : 'If a question has no answer key, leave correctAnswer and solution null. Do not solve anything; keep origin "original".';
  return [
    'You extract exam questions from the text below.',
    'Preserve the original wording exactly. Do not translate, correct, shorten or paraphrase.',
    'Write text, options, explanation, solution and tags as Markdown. Math goes in $...$ inline and $$...$$ on its own line for display. Code goes in fenced blocks with a language tag, such as ```python.',
    'When a question refers to a figure, diagram or image that plain text cannot show, write [Figure n] in its place, using the number the text gives (Figure 3 becomes [Figure 3]).',
    'Multiple choice: type "multipleChoice". text is the stem. options maps capital letters to the option text. correctAnswer is the key letter, a list of letters when several are correct, or null when the text gives no key. explanation is the explanation the text gives, or "".',
    'Open-ended: type "openEnded", options null, correctAnswer null. text is the statement. solution has idealAnswer (the model answer from the text) and rubricPoints (the grading points from the text, or an empty list). solution is null when the text gives neither.',
    solvingRule,
    'Never invent a question or an option. Give an answer only when the text gives one or the solving rule above asks you to.',
    'The earlier text may repeat questions you already extracted. Still extract them; duplicates are removed later.',
    'Reply with a JSON array only: no prose, and no code fence around the whole reply. Markdown goes inside the string values. Each item is {"topic": string, "type": "multipleChoice" | "openEnded", "text": string, "options": {"A": string} | null, "correctAnswer": string | string[] | null, "solution": {"idealAnswer": string, "rubricPoints": string[]} | null, "explanation": string, "origin": "original" | "aiSolved", "needsReview": boolean, "tags": string[]}.',
    'topic is the subject area of the question in two to four words. Reuse a name from the topics already used, copying its spelling, when the question fits it. Set needsReview to true when the text is unclear or cut off.',
    '',
    `Topics already used in earlier text: ${knownTopics.length > 0 ? knownTopics.join(', ') : '(none yet)'}`,
    '',
    'Earlier text, for context only:',
    overlap || '(none)',
    '',
    'Text to extract from:',
    text,
  ].join('\n');
}

// Accepts a bare array or an object with a questions array, with or without a code fence around it.
export function parseQuestionReply(reply: string): unknown[] {
  const trimmed = reply.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const parsed: unknown = JSON.parse(fenced ? fenced[1] : trimmed);
  if (Array.isArray(parsed)) return parsed;
  const wrapped = (parsed as { questions?: unknown } | null)?.questions;
  if (Array.isArray(wrapped)) return wrapped;
  throw new Error('the reply is not a JSON array of questions');
}

function buildSource(input: ExtractBankInput, subject: string) {
  return {
    filename: input.filename,
    type: 'pdf',
    sha256: input.sha256,
    importedAt: new Date().toISOString(),
    subject,
    ...(input.courseId ? { courseId: input.courseId } : {}),
  };
}

// Valid questions go to `extracted`; each invalid one adds a warning and is skipped.
function collectValid(
  rawQuestions: unknown[],
  source: ReturnType<typeof buildSource>,
  chunkNumber: number,
  extracted: ExamBankQuestion[],
  warnings: string[],
): void {
  rawQuestions.forEach((raw, questionPosition) => {
    const result = validateExamBank({ source, questions: [raw] });
    if (result.ok) {
      extracted.push(result.bank.questions[0]);
    } else {
      warnings.push(`Chunk ${chunkNumber}, question ${questionPosition + 1} skipped: ${result.errors.join('; ')}`);
    }
  });
}

// One bad reply costs its own questions, not the whole bank.
function readReply(reply: string, chunkNumber: number, chunkCount: number, warnings: string[]): unknown[] | null {
  try {
    return parseQuestionReply(reply);
  } catch (error) {
    warnings.push(`Chunk ${chunkNumber} of ${chunkCount}: ${errorMessage(error)}. Its questions were skipped.`);
    return null;
  }
}

// Reads one chunk with the AI and adds its valid questions to `extracted`.
async function extractChunk(
  input: ExtractBankInput,
  chunks: string[],
  position: number,
  source: ReturnType<typeof buildSource>,
  extracted: ExamBankQuestion[],
  warnings: string[],
): Promise<void> {
  const chunkNumber = position + 1;
  input.onStage?.(`Reading chunk ${chunkNumber} of ${chunks.length}`);
  const overlap = position === 0 ? '' : tailWords(chunks[position - 1], overlapWords);
  // Later chunks reuse the topic names of earlier ones, so the same subject does not split into two rail groups.
  const knownTopics = [...canonicalTopics(extracted.map((question) => question.topic)).values()];
  const reply = await input.client.complete(
    buildExtractPrompt(chunks[position], overlap, knownTopics, input.autoSolveMissingAnswers),
  );
  const rawQuestions = readReply(reply, chunkNumber, chunks.length, warnings);
  if (rawQuestions) collectValid(rawQuestions, source, chunkNumber, extracted, warnings);
}

export async function extractBank(input: ExtractBankInput): Promise<ExtractBankResult> {
  assertDigitalText(input.pages);
  const chunks = chunkPages(input.pages);
  const subject = input.subject?.trim() || 'Unspecified';
  const source = buildSource(input, subject);

  const warnings: string[] = [];
  const extracted: ExamBankQuestion[] = [];
  for (let position = 0; position < chunks.length; position += 1) {
    await extractChunk(input, chunks, position, source, extracted, warnings);
  }

  input.onStage?.('Merging questions');
  return { bank: mergeExtracted(extracted, source), warnings };
}

// Drops repeated questions, unifies topic spelling, then re-validates the whole bank.
function mergeExtracted(extracted: ExamBankQuestion[], source: ReturnType<typeof buildSource>): ExamBank {
  // The first copy wins, so the overlap repeat (later in document order) is the one dropped.
  const seen = new Set<string>();
  const unique = extracted.filter((question) => {
    const key = normalizeQuestionText(question.text);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Chunks can still disagree on case or spacing, so every copy of a topic takes the spelling seen first.
  const topicSpelling = canonicalTopics(unique.map((question) => question.topic));
  const unified = unique.map((question) => ({
    ...question,
    topic: topicSpelling.get(topicGroupKey(question.topic)) ?? question.topic,
  }));

  // Re-validating gives indexes 1..N in document order and ids that do not repeat (see assignIds in examBank.ts).
  // The input is already valid, so a failure here is a bug.
  const merged = validateExamBank({ source, questions: unified });
  if (!merged.ok) throw new Error(`Merged exam bank is invalid: ${merged.errors.join('; ')}`);
  return merged.bank;
}
