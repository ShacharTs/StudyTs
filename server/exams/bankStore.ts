/** The one place that reads and writes question banks on disk. Every write goes through a temp file and a rename, so a failed write never leaves a half-written bank. */
import path from 'path';
import fs from 'fs/promises';
import { createHash } from 'node:crypto';
import { DATA_ROOT } from '../runtime/appPaths.js';
import {
  validateExamBank,
  type ExamBank,
  type ExamBankQuestion,
  type ExamLearning,
} from '../../src/core/shared/examBank.js';
import { normalizeQuestionText } from './bankExtract.js';
import { errorMessage } from '../../src/core/shared/valueHelpers.js';
import { writeAtomic } from '../utils/atomicWrite.js';
import { scopedLog } from '../utils/log.js';
import { inTurn } from './slugMutex.js';

export { inTurn };

const examsLog = scopedLog('exams');

const EXAMS_ROOT = path.join(DATA_ROOT, 'exams');
export const BANKS_DIR = path.join(EXAMS_ROOT, 'banks');
export const SOURCES_DIR = path.join(EXAMS_ROOT, 'sources');
// Imported questions waiting for review. Kept out of banks/, so nothing that reads banks can show them.
export const DRAFTS_DIR = path.join(EXAMS_ROOT, 'drafts');
// A slug becomes a file name. Only these characters are allowed, so no separator or dot can climb out of the folder.
export const SLUG = /^[a-z0-9][a-z0-9_-]{0,119}$/;

export interface BankListItem {
  slug: string;
  source: ExamBank['source'];
  questionCount: number;
  multipleChoiceCount: number;
  openCount: number;
  needsReviewCount: number;
  answeredCount: number;
  reviewCount: number;
  // AI-solved answers the user has not checked yet; the lobby flags a course with a count above zero.
  uncheckedAiCount: number;
  // False for a bank saved by an agent or by hand: with no PDF kept, there is nothing to read again.
  hasSource: boolean;
}

export const isNotFound = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === 'ENOENT';

// Lowercase, dash-separated, with a timestamp so two imports of the same file name never collide.
export function slugFor(filename: string, now: Date): string {
  const base = path
    .basename(filename, path.extname(filename))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 60)
    .replace(/-+$/, '') || 'exam';
  const stamp = now.toISOString().replace(/\D/g, '').slice(0, 14);
  return `${base}_${stamp}`;
}

const claimed = new Set<string>();

// A slug for a new bank. The stamp only has seconds, so a name already taken gets a number. It is claimed before the
// disk is checked, so two imports running together cannot both get it.
export async function claimSlug(filename: string, now: Date): Promise<string> {
  const base = slugFor(filename, now);
  for (let copy = 1; ; copy += 1) {
    const slug = copy === 1 ? base : `${base}-${copy}`;
    if (claimed.has(slug)) continue;
    claimed.add(slug);
    if (!(await exists(bankFile(slug))) && !(await exists(draftFile(slug)))) return slug;
  }
}

export async function exists(file: string): Promise<boolean> {
  try {
    await fs.access(file);
    return true;
  } catch (error) {
    if (isNotFound(error)) return false;
    throw error;
  }
}

export function resolveInside(dir: string, slug: string, extension: string): string {
  if (!SLUG.test(slug)) throw new Error(`Invalid exam bank slug "${slug}"`);
  const file = path.resolve(dir, `${slug}${extension}`);
  if (!file.startsWith(dir + path.sep)) throw new Error('Refusing to touch a file outside the exam folder');
  return file;
}

export const bankFile = (slug: string) => resolveInside(BANKS_DIR, slug, '.json');
export const sourceFile = (slug: string) => resolveInside(SOURCES_DIR, slug, '.pdf');
export const draftFile = (slug: string) => resolveInside(DRAFTS_DIR, slug, '.json');


// Files on disk are not trusted: a hand-edited or damaged bank is refused with its slug in the message.
export async function readValidated(file: string, slug: string): Promise<ExamBank> {
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (error) {
    if (isNotFound(error)) throw new Error(`Unknown exam bank "${slug}"`, { cause: error });
    throw error;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error(`Exam bank "${slug}" is not valid JSON`);
  }
  const result = validateExamBank(raw);
  if (!result.ok) throw new Error(`Exam bank "${slug}" is invalid: ${result.errors.join('; ')}`);
  return result.bank;
}

export async function slugsIn(dir: string): Promise<string[]> {
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch (error) {
    if (isNotFound(error)) return [];
    throw error;
  }
  return names
    .filter((name) => name.endsWith('.json'))
    .map((name) => name.slice(0, -'.json'.length))
    .filter((slug) => SLUG.test(slug));
}

const bankSlugs = () => slugsIn(BANKS_DIR);

// A question is answered when it can be graded: a letter key for multiple choice, or a solution for open questions.
export function hasUsableKey(question: ExamBankQuestion): boolean {
  return question.type === 'multipleChoice' ? question.correctAnswer !== null : question.solution !== null;
}

export async function readBank(slug: string): Promise<ExamBank> {
  return readValidated(bankFile(slug), slug);
}

// Read in the bank's turn, so a reload that arrives right after a save does not get the copy from before it.
export function readSettledBank(slug: string): Promise<ExamBank> {
  return inTurn(slug, () => readBank(slug));
}

// The unknown input is validated here, so callers from routes and MCP tools cannot bypass the validator.
export async function writeBank(slug: string, bank: unknown): Promise<void> {
  const file = bankFile(slug);
  const result = validateExamBank(bank);
  if (!result.ok) throw new Error(`Refusing to write an invalid exam bank: ${result.errors.join('; ')}`);
  await inTurn(slug, () => writeAtomic(file, JSON.stringify(result.bank, null, 2)));
}

// A damaged bank is reported in the list instead of failing it, so one bad file never hides the rest.
export interface BankListError {
  slug: string;
  error: string;
}

export type BankListEntry = BankListItem | BankListError;

// A listing that hangs (a stuck drive, a locked file) answers with an error instead of keeping the page waiting.
export const LIST_TIMEOUT_MS = 10_000;

export function withTimeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms`)), ms);
  });
  return Promise.race([work, expired]).finally(() => clearTimeout(timer));
}

export function listBanks(): Promise<BankListEntry[]> {
  return withTimeout(scanBanks(), LIST_TIMEOUT_MS, 'Listing exam banks');
}

// What the list shows of one bank, worked out from the whole file.
function summaryOf(slug: string, bank: ExamBank): Omit<BankListItem, 'hasSource'> {
  return {
    slug,
    source: bank.source,
    questionCount: bank.questions.length,
    // Split by type so the panel can say "N multiple choice, M open" without loading the whole bank.
    multipleChoiceCount: bank.questions.filter((question) => question.type === 'multipleChoice').length,
    openCount: bank.questions.filter((question) => question.type === 'openEnded').length,
    needsReviewCount: bank.questions.filter((question) => question.needsReview).length,
    // Shown on the bank card so a bank with no AI key still reads as "N of M answered".
    answeredCount: bank.questions.filter(hasUsableKey).length,
    // The Study tab badge: Must redo only. A wrong result counts only if the student adds it to that list, because at
    // Just my marks results are not updated, so an old one would keep the badge on for ever.
    reviewCount: bank.questions.filter((question) => question.learning?.flagged === true).length,
    // Same rule as isAiUnchecked on the client: solved by the AI and not marked as checked.
    uncheckedAiCount: bank.questions.filter((question) => question.origin === 'aiSolved' && question.answerChecked === false).length,
  };
}

// The Lobby, the course page and Study for exams all list the banks. Every write replaces the file, which changes its
// time and size, so a bank whose file is unchanged reuses its summary instead of being read and checked again.
const summaries = new Map<string, { stamp: string; summary: Omit<BankListItem, 'hasSource'> }>();

async function summaryFor(slug: string): Promise<Omit<BankListItem, 'hasSource'>> {
  const file = bankFile(slug);
  const info = await fs.stat(file).catch(() => null);
  const stamp = info ? `${info.mtimeMs}:${info.size}` : '';
  const cached = summaries.get(slug);
  if (cached && stamp && cached.stamp === stamp) return cached.summary;
  const summary = summaryOf(slug, await readBank(slug));
  if (stamp) summaries.set(slug, { stamp, summary });
  return summary;
}

async function scanBanks(): Promise<BankListEntry[]> {
  const items: BankListItem[] = [];
  const failures: BankListError[] = [];
  const slugs = await bankSlugs();
  for (const slug of summaries.keys()) if (!slugs.includes(slug)) summaries.delete(slug);
  for (const slug of slugs) {
    try {
      const summary = await summaryFor(slug);
      items.push({ ...summary, hasSource: await hasSavedSource(slug) });
    } catch (error) {
      // Kept in the list so the user can delete it; logged so the cause is not lost.
      examsLog.warn(`Exam bank "${slug}" could not be read`, undefined, error);
      failures.push({ slug, error: errorMessage(error) });
    }
  }
  // Newest import first, so the list reads like a history. Broken banks go last, in slug order.
  items.sort((a, b) => b.source.importedAt.localeCompare(a.source.importedAt));
  failures.sort((a, b) => a.slug.localeCompare(b.slug));
  return [...items, ...failures];
}

// Returns the slug of the course's bank that already holds this file, so a second import of the same PDF is caught.
// Another course may hold the same exam. A bank with no course matches only an import with no course.
export async function findBySha256(sha256: string, courseId?: string): Promise<string | null> {
  // Drafts count too, so a PDF waiting for review is not imported a second time.
  const places = [
    ...(await bankSlugs()).map((slug) => ({ slug, file: bankFile(slug) })),
    ...(await slugsIn(DRAFTS_DIR)).map((slug) => ({ slug, file: draftFile(slug) })),
  ];
  for (const { slug, file } of places) {
    let bank: ExamBank;
    try {
      bank = await readValidated(file, slug);
    } catch {
      // A damaged bank cannot match a hash, and listBanks already reports it; one bad file must not block every import.
      continue;
    }
    if (bank.source.sha256 === sha256 && bank.source.courseId === courseId) return slug;
  }
  return null;
}

export async function saveSource(slug: string, bytes: Buffer): Promise<void> {
  await writeAtomic(sourceFile(slug), bytes);
}

const hasSavedSource = (slug: string): Promise<boolean> => exists(sourceFile(slug));

export const removeSource = (slug: string): Promise<void> => fs.rm(sourceFile(slug), { force: true });

// Banks saved by an agent have no PDF, so a missing copy is an expected answer, not a server fault.
export async function readSource(slug: string): Promise<Buffer> {
  try {
    return await fs.readFile(sourceFile(slug));
  } catch (error) {
    if (isNotFound(error)) throw new Error(`No saved source PDF for exam bank "${slug}"`, { cause: error });
    throw error;
  }
}

export function deleteBank(slug: string): Promise<void> {
  return inTurn(slug, async () => {
    try {
      await fs.unlink(bankFile(slug));
    } catch (error) {
      if (isNotFound(error)) throw new Error(`Unknown exam bank "${slug}"`, { cause: error });
      throw error;
    }
    // The source copy and any drafts still waiting go with the bank; a bank without them has nothing to remove here.
    await removeSource(slug);
    await fs.rm(draftFile(slug), { force: true });
  });
}

// Changes to one bank run one after another via the re-entrant per-slug mutex in slugMutex.ts.

// Only these fields are settable through a patch. Id, index, type and needsReview are the store's to keep.
const PATCHABLE_FIELDS: ReadonlySet<string> = new Set([
  'text', 'options', 'topic', 'correctAnswer', 'solution', 'explanation', 'origin', 'answerChecked', 'learning', 'figures', 'answerFigures',
]);

// Reads the bank, lets the change rewrite its questions, validates the whole result, then writes it once.
// A refused change leaves the file untouched, and its message starts with "Invalid" so routes answer 400.
export function rewriteQuestions(
  bankSlug: string,
  rewrite: (questions: ExamBankQuestion[]) => ExamBankQuestion[],
): Promise<void> {
  return inTurn(bankSlug, async () => {
    const bank = await readBank(bankSlug);
    const check = validateExamBank({ ...bank, questions: rewrite(bank.questions) });
    if (!check.ok) throw new Error(`Invalid question update: ${check.errors.join('; ')}`);
    await writeBank(bankSlug, check.bank);
  });
}

export const unknownQuestion = (bankSlug: string, questionId: string) =>
  new Error(`Unknown question "${questionId}" in exam bank "${bankSlug}"`);

// A question that was never practised has no learning record yet, so it starts from the same defaults the validator uses.
export const learningOf = (question: ExamBankQuestion): ExamLearning =>
  question.learning ?? { attempts: 0, wrongCount: 0, lastResult: null, flagged: false, box: 0, streak: 0 };

export async function updateQuestion(bankSlug: string, questionId: string, patch: Partial<ExamBankQuestion>): Promise<void> {
  // An undefined value would silently erase a field, so only the keys the caller actually set are applied.
  const defined = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined)) as Partial<ExamBankQuestion>;
  const foreign = Object.keys(defined).filter((key) => !PATCHABLE_FIELDS.has(key));
  if (foreign.length > 0) throw new Error(`Invalid question update: ${foreign.join(', ')} cannot be changed here`);

  const settlesKey = 'correctAnswer' in defined || 'solution' in defined;
  await rewriteQuestions(bankSlug, (questions) => {
    const position = questions.findIndex((question) => question.id === questionId);
    if (position === -1) throw unknownQuestion(bankSlug, questionId);
    // Setting a key or solution settles the question. The validator still re-queues it if the key ends up empty.
    const updated: ExamBankQuestion = {
      ...questions[position],
      ...defined,
      ...(settlesKey ? { needsReview: false } : {}),
    };
    return questions.map((question, index) => (index === position ? updated : question));
  });
}

const hasLearning = (question: ExamBankQuestion): boolean =>
  question.learning?.flagged === true || (question.learning?.attempts ?? 0) > 0;

const hasStudy = (question: ExamBankQuestion): boolean => question.marks !== undefined || hasLearning(question);

// The old key's letters must all exist among the new reading's options.
function answerFitsOptions(old: ExamBankQuestion, fresh: ExamBankQuestion): boolean {
  const letters = old.correctAnswer === null ? [] : [old.correctAnswer].flat();
  return letters.every((letter) => letter in (fresh.options ?? {}));
}

// The old key stays when the new reading found none, or when the new one is the AI's guess against a key already settled.
function keptKey(old: ExamBankQuestion, fresh: ExamBankQuestion): Partial<ExamBankQuestion> {
  const settled = old.origin === 'original' && old.answerChecked !== false && fresh.origin === 'aiSolved';
  if (!hasUsableKey(old) || (hasUsableKey(fresh) && !settled)) return {};
  if (!answerFitsOptions(old, fresh)) return {};
  const { correctAnswer, solution, origin, answerChecked, needsReview } = old;
  return { correctAnswer, solution, origin, answerChecked, needsReview };
}

// Questions numbered on their own (a fresh reading, a typed batch) lose that number, so the bank gives them new ids.
export const withoutId = ({ id: _id, ...rest }: ExamBankQuestion): Omit<ExamBankQuestion, 'id'> => rest;

// A second reading of the PDF replaces the questions but never what the student did with them: it is carried across by
// question text, together with the old id, and a studied question the new reading lost is kept at the end.
export function replaceExtraction(bankSlug: string, fresh: ExamBank): Promise<void> {
  return inTurn(bankSlug, async () => {
    const current = await readBank(bankSlug);
    const waiting = new Map(current.questions.map((question) => [normalizeQuestionText(question.text), question]));
    const questions = fresh.questions.map((question) => {
      const key = normalizeQuestionText(question.text);
      const old = waiting.get(key);
      if (!old) return withoutId(question);
      waiting.delete(key);
      return { ...question, ...keptKey(old, question), id: old.id, learning: old.learning, marks: old.marks, figures: old.figures ?? question.figures, answerFigures: old.answerFigures };
    });
    // The counter is the current bank's, so an id used before this reading is not handed out again.
    const source = { ...fresh.source, nextQuestionNumber: current.source.nextQuestionNumber };
    await writeBank(bankSlug, { source, questions: [...questions, ...[...waiting.values()].filter(hasStudy)] });
  });
}

// The only fields a typed question may set. History, ids and origin are the store's: a typed key is the student's own.
function typedQuestion(draft: Record<string, unknown>, topic: string): Record<string, unknown> {
  return {
    topic,
    type: draft.type,
    text: draft.text,
    options: draft.options ?? null,
    correctAnswer: draft.correctAnswer ?? null,
    solution: draft.solution ?? null,
    explanation: draft.explanation ?? '',
    marks: draft.marks,
    figures: draft.figures,
    answerFigures: draft.answerFigures,
    origin: draft.origin === 'aiSolved' ? 'aiSolved' : 'original',
    needsReview: typeof draft.needsReview === 'boolean' ? draft.needsReview : false,
    tags: Array.isArray(draft.tags) ? draft.tags : [],
  };
}

// An agent writes no marks, which are the student's, and no figures, which attach_question_figure checks and stores.
// A key it supplies is an AI answer unless explicitly marked original.
function fromAgentDraft(draft: Record<string, unknown>): Record<string, unknown> {
  return {
    ...draft,
    origin: draft.origin === 'original' ? 'original' : 'aiSolved',
    marks: undefined,
    figures: undefined,
    answerFigures: undefined,
  };
}

function asAgentQuestion(question: ExamBankQuestion): ExamBankQuestion {
  const keyed = question.correctAnswer !== null || question.solution !== null;
  if (!keyed || question.origin === 'original') return question;
  return { ...question, origin: 'aiSolved', answerChecked: false };
}

// Options count too: two "Which is correct?" questions with different options are different questions.
export const repeatKey = (question: ExamBankQuestion) =>
  [question.text, ...Object.values(question.options ?? {}).sort()].map(normalizeQuestionText).join('\n');

// ponytail: the other banks are read outside their queues, so a question saved to one at the same moment is not seen.
export async function courseQuestionKeys(courseId: string): Promise<Set<string>> {
  const slugs = (await listBanks()).flatMap((entry) => ('source' in entry && entry.source.courseId === courseId ? [entry.slug] : []));
  const banks = await Promise.all(slugs.map(readBank));
  return new Set(banks.flatMap((bank) => bank.questions.map(repeatKey)));
}

// Returns the questions to keep and the positions, as the caller numbered them, of those already there.
async function withoutRepeats(courseId: string, questions: ExamBankQuestion[]) {
  const seen = await courseQuestionKeys(courseId);
  const skipped: number[] = [];
  const fresh = questions.filter((question, position) => {
    const key = repeatKey(question);
    if (seen.has(key)) {
      skipped.push(position);
      return false;
    }
    seen.add(key);
    return true;
  });
  return { fresh, skipped };
}

export async function readBankIfAny(slug: string): Promise<ExamBank | undefined> {
  try {
    return await readBank(slug);
  } catch (error) {
    if (!(error instanceof Error && error.message.startsWith('Unknown exam bank'))) throw error;
    return undefined;
  }
}

// Adds typed or pasted questions to the course's own bank, creating it the first time. All of them are saved or none.
// Only the agent's batches are checked against questions the course already has.
async function dropRepeats(courseId: string, questions: ExamBankQuestion[], fromAgent: boolean) {
  if (!fromAgent) return { fresh: questions, skipped: undefined };
  return withoutRepeats(courseId, questions.map(asAgentQuestion));
}

function validatedTyped(source: ReturnType<typeof manualSource>, drafts: Record<string, unknown>[], courseId: string, fromAgent: boolean): ExamBankQuestion[] {
  const rows = fromAgent ? drafts.map(fromAgentDraft) : drafts;
  const added = validateExamBank({ source, questions: rows.map((draft) => typedQuestion(draft, courseId)) });
  if (!added.ok) throw new Error(`Invalid question: ${added.errors.join('; ')}`);
  return added.bank.questions;
}

function manualSource(courseId: string) {
  return {
    filename: 'Added by you',
    type: 'manual',
    sha256: createHash('sha256').update(`manual:${courseId}`).digest('hex'),
    importedAt: new Date().toISOString(),
    subject: courseId,
    courseId,
  };
}

export function addTypedQuestions(
  courseId: string,
  drafts: Record<string, unknown>[],
  { fromAgent = false }: { fromAgent?: boolean } = {},
): Promise<{ slug: string; added: number; skipped?: number[] }> {
  const slug = `manual_${courseId.toLowerCase()}`;
  return inTurn(slug, async () => {
    const source = manualSource(courseId);
    // Checked on their own first, so an error names the row as the caller numbered it. The topic is the course itself.
    const added = validatedTyped(source, drafts, courseId, fromAgent);
    const { fresh, skipped } = await dropRepeats(courseId, added, fromAgent);
    const result = { slug, added: fresh.length, ...(skipped ? { skipped } : {}) };
    if (fresh.length === 0) return result;
    const current = await readBankIfAny(slug);
    // The new questions take fresh ids from the bank's counter; the raw source has none, so a new bank starts at q1.
    await writeBank(slug, { source: current?.source ?? source, questions: [...(current?.questions ?? []), ...fresh.map(withoutId)] });
    return result;
  });
}
