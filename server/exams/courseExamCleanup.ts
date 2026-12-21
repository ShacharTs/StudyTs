import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_ROOT } from '../runtime/appPaths.js';
import { removeInside, verifiedInside } from '../utils/safeRemove.js';
import { scopedLog } from '../utils/log.js';
import { deleteCourseGeneratedExams } from './bankGenerate.js';
import {
  BANKS_DIR,
  DRAFTS_DIR,
  SOURCES_DIR,
  bankFile,
  draftFile,
  exists,
  inTurn,
  readValidated,
  resolveInside,
  slugsIn,
  sourceFile,
} from './bankStore.js';
import { deleteStudySettings } from './studySettings.js';

const examsLog = scopedLog('exams');
const COURSE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/;
const TRASH_DIR = path.join(DATA_ROOT, 'exams', 'trash');

export interface CourseExamCleanupResult {
  banks: number;
  drafts: number;
  trash: number;
  generated: number;
  settings: boolean;
}

async function readCourseIdFromBankFile(file: string, slug: string): Promise<string | undefined> {
  try {
    return (await readValidated(file, slug)).source.courseId;
  } catch {
    return undefined;
  }
}

async function cleanCourseBanks(courseId: string): Promise<number> {
  let removed = 0;
  for (const slug of await slugsIn(BANKS_DIR)) {
    await inTurn(slug, async () => {
      const file = bankFile(slug);
      if (!(await verifiedInside(BANKS_DIR, file))) return;
      if ((await readCourseIdFromBankFile(file, slug)) !== courseId) return;
      if (await removeInside(BANKS_DIR, file)) removed += 1;
      await removeInside(SOURCES_DIR, sourceFile(slug));
      await removeInside(DRAFTS_DIR, draftFile(slug));
    });
  }
  return removed;
}

async function cleanCourseDrafts(courseId: string): Promise<number> {
  let removed = 0;
  for (const slug of await slugsIn(DRAFTS_DIR)) {
    await inTurn(slug, async () => {
      const file = draftFile(slug);
      if (!(await verifiedInside(DRAFTS_DIR, file))) return;
      if ((await readCourseIdFromBankFile(file, slug)) !== courseId) return;
      if (await removeInside(DRAFTS_DIR, file)) removed += 1;
      if (!(await exists(bankFile(slug)))) await removeInside(SOURCES_DIR, sourceFile(slug));
    });
  }
  return removed;
}

async function cleanCourseTrash(courseId: string): Promise<number> {
  let removed = 0;
  for (const slug of await slugsIn(TRASH_DIR)) {
    await inTurn(slug, async () => {
      const file = resolveInside(TRASH_DIR, slug, '.json');
      const verified = await verifiedInside(TRASH_DIR, file);
      if (!verified) return;
      try {
        const parsed = JSON.parse(await fs.readFile(verified, 'utf8')) as { source?: { courseId?: unknown } };
        if (parsed.source?.courseId === courseId && await removeInside(TRASH_DIR, file)) removed += 1;
      } catch (error) {
        examsLog.warn(`Skipping damaged exam trash "${slug}" during cleanup`, undefined, error);
      }
    });
  }
  return removed;
}

export async function deleteCourseExamArtifacts(courseId: string): Promise<CourseExamCleanupResult> {
  if (!COURSE_ID.test(courseId)) {
    return { banks: 0, drafts: 0, trash: 0, generated: 0, settings: false };
  }
  const banks = await cleanCourseBanks(courseId);
  const drafts = await cleanCourseDrafts(courseId);
  const trash = await cleanCourseTrash(courseId);
  const generated = await deleteCourseGeneratedExams(courseId);
  const settings = await deleteStudySettings(courseId);
  return { banks, drafts, trash, generated, settings };
}
