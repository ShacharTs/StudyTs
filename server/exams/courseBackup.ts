/** One file holding a course's question banks, their history and their pictures, and the way back in. A restore never
 * replaces a bank unless it is named, and a replaced bank is saved aside first. */
import path from 'path';
import fs from 'fs/promises';
import { DATA_ROOT } from '../runtime/appPaths.js';
import { assertValidMagicBytes, InvalidUploadError } from '../../vite-plugins/uploadValidation.js';
import { validateExamBank, type ExamBank } from '../../src/core/shared/examBank.js';
import { isRecord } from '../../src/core/shared/valueHelpers.js';
import { SLUG, inTurn, listBanks, readBank, writeBank } from './bankStore.js';
import { writeAtomic } from '../utils/atomicWrite.js';
import { picturesOf, pictureFileOf } from './questionPictures.js';
import { scopedLog } from '../utils/log.js';

const examsLog = scopedLog('exams');

const FORMAT = 'studyts-course-backup';
const VERSION = 1;
const REPLACED_DIR = path.join(DATA_ROOT, 'exams', 'replaced');
// Only still pictures: anything else in the assets folder, such as SVG, could run script when the app serves it.
const PICTURE_TYPES = new Set(['png', 'jpg', 'jpeg', 'webp']);

export interface BackupBank {
  slug: string;
  bank: ExamBank;
}

export interface CourseBackup {
  format: typeof FORMAT;
  version: number;
  courseId: string;
  createdAt: string;
  banks: BackupBank[];
  // Picture path to its bytes in base64.
  pictures: Record<string, string>;
  // Banks on disk that could not be read, so the student knows the backup may be missing one.
  unreadable: string[];
}

async function readPicture(src: string): Promise<string | null> {
  const file = pictureFileOf(src);
  if (file === null) return null;
  try {
    return (await fs.readFile(file)).toString('base64');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    examsLog.warn(`A picture is missing, so the backup goes without it: ${src}`);
    return null;
  }
}

export async function buildBackup(courseId: string, now = new Date()): Promise<CourseBackup> {
  const banks: BackupBank[] = [];
  const unreadable: string[] = [];
  for (const entry of await listBanks()) {
    if (!('source' in entry)) unreadable.push(entry.slug);
    else if (entry.source.courseId === courseId) banks.push({ slug: entry.slug, bank: await readBank(entry.slug) });
  }
  const pictures: Record<string, string> = {};
  for (const src of new Set(banks.flatMap(({ bank }) => bank.questions.flatMap(picturesOf)))) {
    const bytes = await readPicture(src);
    if (bytes !== null) pictures[src] = bytes;
  }
  return { format: FORMAT, version: VERSION, courseId, createdAt: now.toISOString(), banks, pictures, unreadable };
}

const refuse = (reason: string) => new Error(`Invalid backup: ${reason}`);

function checkedBank(entry: unknown, courseId: string): BackupBank {
  if (!isRecord(entry) || typeof entry.slug !== 'string' || !SLUG.test(entry.slug)) throw refuse('a question set has no usable name');
  const result = validateExamBank(entry.bank);
  if (!result.ok) throw refuse(`"${entry.slug}" is damaged: ${result.errors.slice(0, 3).join('; ')}`);
  if (result.bank.source.courseId !== courseId) throw refuse(`"${entry.slug}" belongs to another course`);
  return { slug: entry.slug, bank: result.bank };
}

// The file comes from outside, so every part is checked before anything is written.
function checkedBackup(courseId: string, raw: unknown): { banks: BackupBank[]; pictures: Record<string, unknown> } {
  if (!isRecord(raw) || raw.format !== FORMAT) throw refuse('this is not a StudyTs course backup');
  if (raw.version !== VERSION) throw refuse('it was made by another version of the app');
  if (raw.courseId !== courseId) throw refuse('it is the backup of another course');
  if (!Array.isArray(raw.banks)) throw refuse('it lists no question sets');
  return { banks: raw.banks.map((entry) => checkedBank(entry, courseId)), pictures: isRecord(raw.pictures) ? raw.pictures : {} };
}

interface Match {
  incoming: BackupBank;
  // The bank on disk it would replace, which may be named differently when the same PDF was read on two computers.
  target: string;
  current: ExamBank | null;
}

type BankEntry = Awaited<ReturnType<typeof listBanks>>[number];

// The bank already on disk for `incoming`: the same name, else the same PDF read here. A name held by another course is refused.
function findExisting(entries: BankEntry[], courseId: string, incoming: BackupBank): BankEntry | undefined {
  const named = entries.find((entry) => entry.slug === incoming.slug);
  if (named && (!('source' in named) || named.source.courseId !== courseId)) {
    throw refuse(`"${incoming.slug}" is already used by another course or by a damaged file`);
  }
  return named
    ?? entries.find((entry) => 'source' in entry && entry.source.courseId === courseId && entry.source.sha256 === incoming.bank.source.sha256);
}

async function matchBanks(courseId: string, banks: BackupBank[]): Promise<Match[]> {
  const entries = await listBanks();
  const matches: Match[] = [];
  for (const incoming of banks) {
    const found = findExisting(entries, courseId, incoming);
    const target = found?.slug ?? incoming.slug;
    matches.push({ incoming, target, current: found ? await readBank(target) : null });
  }
  if (new Set(matches.map((match) => match.target)).size !== matches.length) throw refuse('two of its question sets are the same one here');
  return matches;
}

type State = 'new' | 'same' | 'differs';

function stateOf({ incoming, current }: Match): State {
  if (current === null) return 'new';
  return JSON.stringify(current.questions) === JSON.stringify(incoming.bank.questions) ? 'same' : 'differs';
}

export interface RestorePreview {
  slug: string;
  filename: string;
  type: ExamBank['source']['type'];
  questionCount: number;
  currentCount: number;
  state: State;
}

export async function previewRestore(courseId: string, raw: unknown): Promise<RestorePreview[]> {
  const matches = await matchBanks(courseId, checkedBackup(courseId, raw).banks);
  return matches.map((match) => ({
    slug: match.incoming.slug,
    filename: match.incoming.bank.source.filename,
    type: match.incoming.bank.source.type,
    questionCount: match.incoming.bank.questions.length,
    currentCount: match.current?.questions.length ?? 0,
    state: stateOf(match),
  }));
}

// Written only when the file is not here yet, and only for a picture a restored question shows.
async function restorePicture(src: string, base64: unknown): Promise<boolean> {
  const file = pictureFileOf(src);
  const extension = path.extname(src).slice(1).toLowerCase();
  if (file === null || typeof base64 !== 'string' || !PICTURE_TYPES.has(extension)) return false;
  const bytes = Buffer.from(base64, 'base64');
  try {
    assertValidMagicBytes(bytes, extension);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, bytes, { flag: 'wx' });
    return true;
  } catch (error) {
    if (error instanceof InvalidUploadError) examsLog.warn(`A picture in the backup is not what its name says and was skipped: ${src}`);
    else if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    return false;
  }
}

async function replaceBank({ incoming, target }: Match, now: Date): Promise<void> {
  await inTurn(target, async () => {
    // Read again inside the bank's turn, so a change saved a moment ago is in the copy that is set aside.
    const current = await readBank(target);
    await writeAtomic(path.join(REPLACED_DIR, `${target}_${now.toISOString().replace(/\D/g, '')}.json`), JSON.stringify(current, null, 2));
    // The higher counter wins, so an id used on either side is never handed out again.
    const nextQuestionNumber = Math.max(current.source.nextQuestionNumber ?? 1, incoming.bank.source.nextQuestionNumber ?? 1);
    await writeBank(target, { source: { ...incoming.bank.source, nextQuestionNumber }, questions: incoming.bank.questions });
  });
}

export interface RestoreResult {
  added: string[];
  replaced: string[];
  kept: string[];
  pictures: number;
}

// `replace` names the backup's banks that may overwrite the ones here; every other existing bank is left as it is.
export async function restoreBackup(courseId: string, raw: unknown, replace: string[], now = new Date()): Promise<RestoreResult> {
  const { banks, pictures } = checkedBackup(courseId, raw);
  const matches = await matchBanks(courseId, banks);
  const result: RestoreResult = { added: [], replaced: [], kept: [], pictures: 0 };
  // Pictures go first, so a restored question is never shown without its picture.
  for (const src of new Set(banks.flatMap(({ bank }) => bank.questions.flatMap(picturesOf)))) {
    if (await restorePicture(src, pictures[src])) result.pictures += 1;
  }
  for (const match of matches) await restoreMatch(match, replace, now, result);
  return result;
}

async function restoreMatch(match: Match, replace: string[], now: Date, result: RestoreResult): Promise<void> {
  const state = stateOf(match);
  if (state === 'new') {
    await inTurn(match.target, () => writeBank(match.target, match.incoming.bank));
    result.added.push(match.target);
  } else if (state === 'differs' && replace.includes(match.incoming.slug)) {
    await replaceBank(match, now);
    result.replaced.push(match.target);
  } else if (state === 'differs') {
    result.kept.push(match.target);
  }
}
