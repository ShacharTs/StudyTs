/** Questions read from a PDF wait here until the student accepts them. A draft, the bank it becomes and its PDF share one slug. */
import fs from 'fs/promises';
import type { ExamBank, ExamBankQuestion } from '../../src/core/shared/examBank.js';
import { validateExamBank } from '../../src/core/shared/examBank.js';
import {
  DRAFTS_DIR, courseQuestionKeys, draftFile, exists, inTurn, readBankIfAny, readValidated, removeSource,
  repeatKey, slugsIn, unknownQuestion, withoutId, writeBank,
} from './bankStore.js';
import { writeAtomic } from '../utils/atomicWrite.js';
import { scopedLog } from '../utils/log.js';

const examsLog = scopedLog('exams');

export interface DraftSummary {
  slug: string;
  filename: string;
  count: number;
}

export interface DraftView extends ExamBank {
  slug: string;
  // Ids of questions some bank of the course already holds.
  repeats: string[];
}

export class UnknownDraftError extends Error {
  constructor(slug: string) {
    super(`Unknown draft "${slug}"`);
  }
}

async function readDraft(slug: string): Promise<ExamBank> {
  const file = draftFile(slug);
  if (!(await exists(file))) throw new UnknownDraftError(slug);
  return readValidated(file, slug);
}

export async function writeDraft(slug: string, draft: unknown): Promise<void> {
  const result = validateExamBank(draft);
  if (!result.ok) throw new Error(`Invalid draft: ${result.errors.join('; ')}`);
  await writeAtomic(draftFile(slug), JSON.stringify(result.bank, null, 2));
}

export async function listDrafts(courseId: string): Promise<DraftSummary[]> {
  const found: DraftSummary[] = [];
  for (const slug of await slugsIn(DRAFTS_DIR)) {
    try {
      const draft = await readDraft(slug);
      if (draft.source.courseId === courseId) found.push({ slug, filename: draft.source.filename, count: draft.questions.length });
    } catch (error) {
      // One damaged file must not hide the other drafts; the log keeps the cause.
      examsLog.warn(`Draft "${slug}" could not be read`, undefined, error);
    }
  }
  return found.sort((a, b) => a.slug.localeCompare(b.slug));
}

export async function viewDraft(slug: string): Promise<DraftView> {
  const draft = await readDraft(slug);
  const known = draft.source.courseId ? await courseQuestionKeys(draft.source.courseId) : new Set<string>();
  return { slug, ...draft, repeats: draft.questions.filter((question) => known.has(repeatKey(question))).map((question) => question.id) };
}

// An empty draft is removed. Its PDF goes too, unless questions accepted earlier made a bank that still reads it.
async function keepRemaining(slug: string, draft: ExamBank, questions: ExamBankQuestion[]): Promise<number> {
  if (questions.length > 0) {
    await writeDraft(slug, { source: draft.source, questions });
    return questions.length;
  }
  await fs.rm(draftFile(slug), { force: true });
  if (!(await readBankIfAny(slug))) await removeSource(slug);
  return 0;
}

export type DraftPatch = Partial<Pick<ExamBankQuestion, 'text' | 'options' | 'correctAnswer' | 'solution'>>;
export const DRAFT_FIELDS: ReadonlySet<string> = new Set(['text', 'options', 'correctAnswer', 'solution']);

export function patchDraftQuestion(slug: string, questionId: string, patch: DraftPatch): Promise<void> {
  return inTurn(slug, async () => {
    const draft = await readDraft(slug);
    if (!draft.questions.some((question) => question.id === questionId)) throw unknownQuestion(slug, questionId);
    // A key the student writes is theirs and needs no review. The validator flags the question again if it has none.
    const keyed = Boolean(patch.correctAnswer) || Boolean(patch.solution);
    const theirs = keyed ? { origin: 'original' as const, needsReview: false, answerChecked: true } : {};
    await writeDraft(slug, { source: draft.source, questions: draft.questions.map((question) => (question.id === questionId ? { ...question, ...patch, ...theirs } : question)) });
  });
}

export function acceptDrafts(slug: string, questionIds: string[]): Promise<{ added: number; skipped: number; remaining: number }> {
  return inTurn(slug, async () => {
    const draft = await readDraft(slug);
    const picked = draft.questions.filter((question) => questionIds.includes(question.id));
    const seen = draft.source.courseId ? await courseQuestionKeys(draft.source.courseId) : new Set<string>();
    // Repeats are left out, so trying again after a half-finished accept cannot add a copy.
    const fresh = picked.filter((question) => !seen.has(repeatKey(question)) && Boolean(seen.add(repeatKey(question))));
    if (fresh.length > 0) {
      const current = await readBankIfAny(slug);
      await writeBank(slug, { source: current?.source ?? draft.source, questions: [...(current?.questions ?? []), ...fresh.map(withoutId)] });
    }
    // The bank is written first, so a failure here leaves the questions in the draft rather than losing them.
    const remaining = await keepRemaining(slug, draft, draft.questions.filter((question) => !questionIds.includes(question.id)));
    return { added: fresh.length, skipped: picked.length - fresh.length, remaining };
  });
}

export function discardDrafts(slug: string, questionIds: string[]): Promise<{ remaining: number }> {
  return inTurn(slug, async () => {
    const draft = await readDraft(slug);
    return { remaining: await keepRemaining(slug, draft, draft.questions.filter((question) => !questionIds.includes(question.id))) };
  });
}
