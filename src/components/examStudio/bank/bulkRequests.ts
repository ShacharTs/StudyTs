/** A selection can span several banks, and the server writes one bank per request. */
import type { StudyItem } from '../shared/studyModel';
import { areaLog } from '../../../core/logger';

const examsLog = areaLog('exams');

export interface BankRun {
  // The questions whose request succeeded.
  done: StudyItem[];
  // Every bank that was asked, so each is reloaded whatever its request ended with.
  slugs: string[];
  failed: boolean;
}

export async function perBank(items: StudyItem[], send: (slug: string, questionIds: string[]) => Promise<unknown>): Promise<BankRun> {
  const slugs = [...new Set(items.map((item) => item.slug))];
  const done: StudyItem[] = [];
  let failed = false;
  await Promise.all(slugs.map(async (slug) => {
    const own = items.filter((item) => item.slug === slug);
    try {
      await send(slug, own.map((item) => item.question.id));
      done.push(...own);
    } catch (error) {
      examsLog.warn(`A change to several questions of "${slug}" failed`, undefined, error);
      failed = true;
    }
  }));
  return { done, slugs, failed };
}
