/** Removes the uploaded pictures of a purged question, once no question in any bank or in the trash shows them. */
import path from 'path';
import fs from 'fs/promises';
import { assetFileOfUrl, courseAssetsDir } from '../utils/assetPaths.js';
import type { ExamBankQuestion, ExamFigure } from '../../src/core/shared/examBank.js';
import { listBanks, readBank } from './bankStore.js';
import { allTrashedQuestions } from './bankTrash.js';
import { scopedLog } from '../utils/log.js';

const examsLog = scopedLog('exams');

// Only pictures uploaded for Study: plain course and file names, one level deep, so nothing else under assets can match.
const PICTURE_SRC = /^\/assets\/([A-Za-z0-9][A-Za-z0-9_-]*)\/exam-studio\/([A-Za-z0-9_-]+\.[A-Za-z0-9]+)$/;

// The file behind an exam-studio picture path, or null for any other path. The resolved file must stay in its folder.
export function pictureFileOf(src: string): string | null {
  const match = PICTURE_SRC.exec(src);
  if (!match) return null;
  const folder = path.resolve(courseAssetsDir(match[1]), 'exam-studio');
  const file = path.resolve(folder, match[2]);
  return file.startsWith(folder + path.sep) ? file : null;
}

const imageSrcs = (figures: ExamFigure[] | undefined): string[] =>
  (figures ?? []).flatMap((figure) => (figure.kind === 'image' ? [figure.src] : []));

export const picturesOf = (question: ExamBankQuestion): string[] => [...imageSrcs(question.figures), ...imageSrcs(question.answerFigures)];

// Compared as files, not strings, so another spelling of the same path still counts as in use. Lowercase because
// Windows and macOS disks ignore case; on a case-sensitive disk this can only keep a file, never remove a used one.
const fileOfAnyAsset = (src: string): string => (assetFileOfUrl(src.toLowerCase()) ?? src).toLowerCase();

// Every picture file any question still shows, trashed ones included, since they can be restored. Null when a bank or
// trash file cannot be read, since it may show any of them.
// exams/generated is not scanned because generated practice exams do not copy pictures today (toDraft in bankGenerate.ts).
// If toDraft ever copies figures, this scan must include the generated exams too, or their pictures will be removed.
async function picturesInUse(): Promise<Set<string> | null> {
  let questions: ExamBankQuestion[];
  try {
    questions = await allTrashedQuestions();
  } catch (error) {
    examsLog.warn('The trash could not be read, so no picture is removed', undefined, error);
    return null;
  }
  for (const entry of await listBanks()) {
    if (!('source' in entry)) return null;
    questions.push(...(await readBank(entry.slug)).questions);
  }
  return new Set(questions.flatMap(picturesOf).map(fileOfAnyAsset));
}

// Call after the question is gone from its bank and from the trash. Returns the paths removed.
// ponytail: a picture attached to another question while this scan runs could be removed; add a lock across banks if that shows up.
export async function removeUnusedPictures(question: ExamBankQuestion): Promise<string[]> {
  const candidates = [...new Set(picturesOf(question))].filter((src) => pictureFileOf(src) !== null);
  if (candidates.length === 0) return [];
  const used = await picturesInUse();
  if (used === null) return [];
  const unused = candidates.filter((src) => !used.has(fileOfAnyAsset(src)));
  for (const src of unused) await fs.rm(pictureFileOf(src) as string, { force: true });
  return unused;
}
