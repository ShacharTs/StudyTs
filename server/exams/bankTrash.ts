/** Deleted questions wait 30 days under exams/trash, one file per bank, until they are restored or purged. */
import path from 'path';
import fs from 'fs/promises';
import { DATA_ROOT } from '../runtime/appPaths.js';
import { validateExamBank, type ExamBank, type ExamBankQuestion } from '../../src/core/shared/examBank.js';
import { SLUG, inTurn, isNotFound, readBank, resolveInside, unknownQuestion, withoutId, writeBank } from './bankStore.js';
import { writeAtomic } from '../utils/atomicWrite.js';
import { scopedLog } from '../utils/log.js';

const examsLog = scopedLog('exams');

const TRASH_DIR = path.join(DATA_ROOT, 'exams', 'trash');
const KEPT_MS = 30 * 24 * 60 * 60 * 1000;

export interface TrashedQuestion {
  deletedAt: string;
  question: ExamBankQuestion;
}

// The source travels with the questions, so one whose bank is gone can still come back.
interface TrashFile {
  source: ExamBank['source'];
  entries: TrashedQuestion[];
  // Every id in the order it stood, trashed ones included, so a restore in any sequence lands in the old place.
  order?: string[];
}

// Adds the ids not seen yet, each right after the one before it in the bank.
function mergedOrder(known: string[], ids: string[]): string[] {
  const order = [...known];
  ids.forEach((id, at) => {
    if (order.includes(id)) return;
    // With nothing known after it, it was added at the end, so it also follows whatever was trashed from there.
    const atEnd = ids.slice(at + 1).every((later) => !known.includes(later));
    const after = at === 0 ? 0 : order.indexOf(ids[at - 1]) + 1;
    order.splice(atEnd ? order.length : after, 0, id);
  });
  return order;
}

// Before the first question that followed it; at the end when none is left or its place is not known.
function placedBack(questions: ExamBankQuestion[], returning: ExamBankQuestion, order: string[]): ExamBankQuestion[] {
  const was = order.indexOf(returning.id);
  const next = was === -1 ? -1 : questions.findIndex((question) => order.indexOf(question.id) > was);
  const at = next === -1 ? questions.length : next;
  return [...questions.slice(0, at), returning, ...questions.slice(at)];
}

const trashFile = (slug: string) => resolveInside(TRASH_DIR, slug, '.json');

// Each entry is checked on its own: a rebuilt bank can reuse an id, so two entries may share one.
function checkedEntry(source: unknown, entry: TrashedQuestion, slug: string): { source: ExamBank['source']; entry: TrashedQuestion } {
  const check = validateExamBank({ source, questions: [entry?.question] });
  if (!check.ok || Number.isNaN(Date.parse(entry.deletedAt))) throw new Error(`Trash of exam bank "${slug}" is invalid`);
  return { source: check.bank.source, entry: { deletedAt: entry.deletedAt, question: check.bank.questions[0] } };
}

async function readTrash(slug: string): Promise<TrashFile | null> {
  let text: string;
  try {
    text = await fs.readFile(trashFile(slug), 'utf8');
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
  const raw = JSON.parse(text) as TrashFile;
  const checked = raw.entries.map((entry) => checkedEntry(raw.source, entry, slug));
  return { source: raw.source, entries: checked.map(({ entry }) => entry), order: raw.order };
}

async function writeTrash(slug: string, trash: TrashFile): Promise<void> {
  if (trash.entries.length === 0) await fs.rm(trashFile(slug), { force: true });
  else await writeAtomic(trashFile(slug), JSON.stringify(trash, null, 2));
}

async function trashSlugs(): Promise<string[]> {
  try {
    return (await fs.readdir(TRASH_DIR)).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -'.json'.length)).filter((slug) => SLUG.test(slug));
  } catch (error) {
    if (isNotFound(error)) return [];
    throw error;
  }
}

// Every question still waiting in any trash file. Throws on a damaged file, so a caller never mistakes it for empty.
export async function allTrashedQuestions(): Promise<ExamBankQuestion[]> {
  const questions: ExamBankQuestion[] = [];
  for (const slug of await trashSlugs()) questions.push(...((await readTrash(slug))?.entries ?? []).map((entry) => entry.question));
  return questions;
}

// The trash is written first: if the bank write then fails, the question is in both places and nothing is lost.
export function trashQuestion(slug: string, questionId: string, now = new Date()): Promise<void> {
  return trashQuestions(slug, [questionId], now);
}

// Several questions of one bank in one write of each file: all of them or none.
export function trashQuestions(slug: string, questionIds: string[], now = new Date()): Promise<void> {
  return inTurn(slug, async () => {
    const bank = await readBank(slug);
    const missing = questionIds.find((id) => !bank.questions.some((entry) => entry.id === id));
    if (missing !== undefined) throw unknownQuestion(slug, missing);
    const leaving = bank.questions.filter((entry) => questionIds.includes(entry.id));
    const trash = await readTrash(slug);
    const order = mergedOrder(trash?.order ?? [], bank.questions.map((entry) => entry.id));
    await writeTrash(slug, { source: bank.source, order, entries: [...(trash?.entries ?? []), ...leaving.map((question) => ({ deletedAt: now.toISOString(), question }))] });
    // The bank stays even with no questions left: its PDF can still be read again.
    await writeBank(slug, { ...bank, questions: bank.questions.filter((entry) => !leaving.includes(entry)) });
  });
}

async function bankOrNull(slug: string): Promise<ExamBank | null> {
  try {
    return await readBank(slug);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Unknown exam bank')) return null;
    throw error;
  }
}

// The bank's questions with `question` back in, or null when the delete never reached the bank (same id and same text).
function restoredQuestions(current: ExamBankQuestion[], question: ExamBankQuestion, order: string[]): Array<ExamBankQuestion | Omit<ExamBankQuestion, 'id'>> | null {
  const holder = current.find((entry) => entry.id === question.id);
  if (holder?.text === question.text) return null;
  // An id now held by another question means the old place is gone, so it joins the end with a new id.
  return holder ? [...current, withoutId(question)] : placedBack(current, question, order);
}

// The bank is written before the trash entry goes, so a failure in between leaves a copy to restore again.
export function restoreQuestion(slug: string, questionId: string): Promise<void> {
  return inTurn(slug, async () => {
    const trash = await readTrash(slug);
    // The latest one wins when a rebuilt bank put the same id in the trash twice.
    const found = trash?.entries.filter((entry) => entry.question.id === questionId).pop();
    if (!trash || !found) throw new Error(`Unknown question "${questionId}" in the trash of exam bank "${slug}"`);
    const bank = (await bankOrNull(slug)) ?? { source: trash.source, questions: [] };
    const questions = restoredQuestions(bank.questions, found.question, trash.order ?? []);
    if (questions) await writeBank(slug, { source: bank.source, questions });
    await writeTrash(slug, { ...trash, entries: trash.entries.filter((entry) => entry !== found) });
  });
}

export interface TrashListEntry extends TrashedQuestion {
  slug: string;
  // Names the row's source, which may have no bank left to ask.
  source: Pick<ExamBank['source'], 'type' | 'filename'>;
}

const isExpired = (entry: TrashedQuestion, now: Date) => now.getTime() - Date.parse(entry.deletedAt) >= KEPT_MS;

// Reading the trash is what empties it. The caller removes the pictures of the purged questions, which are already gone here.
// ponytail: nothing is purged until the trash is read; add a startup sweep if old entries piling up ever matters.
export async function readCourseTrash(courseId: string, now = new Date()): Promise<{ entries: TrashListEntry[]; purged: ExamBankQuestion[] }> {
  const entries: TrashListEntry[] = [];
  const purged: ExamBankQuestion[] = [];
  for (const slug of await trashSlugs()) {
    await inTurn(slug, async () => {
      let trash: TrashFile | null;
      try {
        trash = await readTrash(slug);
      } catch (error) {
        // One damaged file must not hide the rest; it stays on disk and is logged.
        examsLog.warn(`Trash of exam bank "${slug}" could not be read`, undefined, error);
        return;
      }
      if (!trash || trash.source.courseId !== courseId) return;
      const kept = trash.entries.filter((entry) => !isExpired(entry, now));
      if (kept.length < trash.entries.length) {
        await writeTrash(slug, { ...trash, entries: kept });
        purged.push(...trash.entries.filter((entry) => isExpired(entry, now)).map((entry) => entry.question));
      }
      const source = { type: trash.source.type, filename: trash.source.filename };
      entries.push(...kept.map((entry) => ({ slug, source, ...entry })));
    });
  }
  entries.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  return { entries, purged };
}
