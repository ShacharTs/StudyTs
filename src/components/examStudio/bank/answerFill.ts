/** Client-side answer filling for one course: solves unanswered questions one at a time. The state lives outside React so a tab switch or remount keeps the progress, and the page never waits on it. */
import { useSyncExternalStore } from 'react';
import { ExamStudioApiError, getBank, listBanks, solveQuestion, type StudySettings } from '../shared/examStudioApi';
import { isAnswered } from '../shared/studyModel';
import { failureFor, type ExamStudioErrorKey } from '../shared/examStudioErrors';

export type AnswerFillState =
  | { kind: 'idle' }
  | { kind: 'running'; done: number; total: number }
  // stop is null for a clean finish or a cancel; refreshed is set once the tab has reloaded the banks for this run.
  | { kind: 'finished'; filled: number; stop: ExamStudioErrorKey | null; refreshed: boolean };

// What the status line shows, in priority order. The view turns this into translated text.
export type FillStatus =
  | { kind: 'off' }
  | { kind: 'running'; done: number; total: number }
  | { kind: 'unchecked'; count: number }
  | { kind: 'mcp' }
  | { kind: 'noConnection' }
  | { kind: 'none' };

const IDLE: AnswerFillState = { kind: 'idle' };
const states = new Map<string, AnswerFillState>();
const running = new Set<string>();
const cancelled = new Set<string>();
const listeners = new Set<() => void>();
// Per course, the item keys ("slug/questionId") whose last AI solve gave an unusable reply. Replaced, never mutated, so React sees a new snapshot.
const failures = new Map<string, ReadonlySet<string>>();
const NO_FAILURES: ReadonlySet<string> = new Set();

function publish(courseId: string, next: AnswerFillState): void {
  states.set(courseId, next);
  for (const listener of listeners) listener();
}

function setFailures(courseId: string, next: ReadonlySet<string>): void {
  failures.set(courseId, next);
  for (const listener of listeners) listener();
}

function keyOf(slug: string, questionId: string): string {
  return `${slug}/${questionId}`;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAnswerFill(courseId: string): AnswerFillState {
  return useSyncExternalStore(subscribe, () => states.get(courseId) ?? IDLE);
}

export function useAnswerFailures(courseId: string): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, () => failures.get(courseId) ?? NO_FAILURES);
}

interface FillTarget {
  slug: string;
  questionId: string;
}

// Reads the banks fresh: the import that triggered the run may have finished after this tab last loaded them.
// Hidden sources are skipped: the user chose to leave them out of study, so their questions are not paid for.
async function unansweredOf(courseId: string, hidden: ReadonlySet<string>): Promise<FillTarget[]> {
  const targets: FillTarget[] = [];
  // A question that already failed is not paid for again on every tab open; "Try again" is the way back to it.
  const failed = failures.get(courseId) ?? NO_FAILURES;
  for (const entry of await listBanks()) {
    if (!('source' in entry) || entry.source.courseId !== courseId) continue;
    if (hidden.has(entry.slug)) continue;
    const { questions } = await getBank(entry.slug);
    for (const question of questions) {
      if (!isAnswered(question) && !failed.has(keyOf(entry.slug, question.id))) targets.push({ slug: entry.slug, questionId: question.id });
    }
  }
  return targets;
}

// Solves one question; true when it was filled.
async function fillOne(courseId: string, target: FillTarget): Promise<boolean> {
  try {
    await solveQuestion(target.slug, target.questionId);
    clearFailure(courseId, target.slug, target.questionId);
    return true;
  } catch (error) {
    // A reply the AI gave but we could not use is about that one question: record it and move on. Other errors (no key, network) stop the run.
    if (!isUnusableReply(error)) throw error;
    markFailure(courseId, target.slug, target.questionId);
    return false;
  }
}

async function runFill(courseId: string, hidden: ReadonlySet<string>): Promise<void> {
  let filled = 0;
  try {
    const targets = await unansweredOf(courseId, hidden);
    if (targets.length === 0) {
      publish(courseId, IDLE);
      return;
    }
    publish(courseId, { kind: 'running', done: 0, total: targets.length });
    // One request at a time: a provider is never hit by parallel solves, and a stop is honoured between two questions.
    for (const target of targets) {
      if (cancelled.has(courseId)) break;
      if (await fillOne(courseId, target)) filled += 1;
      publish(courseId, { kind: 'running', done: filled, total: targets.length });
    }
    publish(courseId, { kind: 'finished', filled, stop: null, refreshed: false });
  } catch (error) {
    publish(courseId, { kind: 'finished', filled, stop: failureFor(error, 'errorGeneric').key, refreshed: false });
  }
}

// The solve route tags an empty, non-JSON or wrong-letter reply. A provider outage is also a 502, so the status alone is not enough.
function isUnusableReply(error: unknown): boolean {
  return error instanceof ExamStudioApiError && error.code === 'unusableReply';
}

function markFailure(courseId: string, slug: string, questionId: string): void {
  setFailures(courseId, new Set([...(failures.get(courseId) ?? NO_FAILURES), keyOf(slug, questionId)]));
}

function clearFailure(courseId: string, slug: string, questionId: string): void {
  const current = failures.get(courseId);
  const key = keyOf(slug, questionId);
  if (!current?.has(key)) return;
  setFailures(courseId, new Set([...current].filter((entry) => entry !== key)));
}

// Used by "Ask AI" and "Try again" on one question. Failures are recorded here too, so the card shows the state either way.
export async function solveOneAnswer(courseId: string, slug: string, questionId: string): Promise<void> {
  try {
    await solveQuestion(slug, questionId);
    clearFailure(courseId, slug, questionId);
  } catch (error) {
    if (isUnusableReply(error)) markFailure(courseId, slug, questionId);
    throw error;
  }
}

// A second start while a run is going is ignored, so two imports in a row never fill the same questions twice.
export function startAnswerFill(courseId: string, hiddenSlugs: readonly string[] = []): void {
  if (running.has(courseId)) return;
  running.add(courseId);
  cancelled.delete(courseId);
  void runFill(courseId, new Set(hiddenSlugs)).finally(() => {
    running.delete(courseId);
  });
}

// Takes effect before the next question; the answers already saved stay.
export function cancelAnswerFill(courseId: string): void {
  cancelled.add(courseId);
}

export function markAnswerFillRefreshed(courseId: string): void {
  const current = states.get(courseId);
  if (current?.kind === 'finished') publish(courseId, { ...current, refreshed: true });
}

// Whether a session may offer Check with AI: a connection exists and the course takes answers from the app.
export const canAiGrade = (connection: boolean | null, answerSource: 'app' | 'mcp'): boolean => connection === true && answerSource === 'app';

export function shouldAutoFill(settings: Pick<StudySettings, 'fillMissingAnswers' | 'answerSource'>, connected: boolean): boolean {
  return settings.fillMissingAnswers === 'auto' && settings.answerSource === 'app' && connected;
}

// Order matters: a running fill is shown ahead of the unchecked count so progress is visible while answers arrive.
export function fillStatusOf(
  settings: Pick<StudySettings, 'fillMissingAnswers' | 'answerSource'>,
  uncheckedAi: number,
  connected: boolean,
  fill: AnswerFillState,
): FillStatus {
  if (settings.fillMissingAnswers === 'off') return { kind: 'off' };
  if (fill.kind === 'running') return { kind: 'running', done: fill.done, total: fill.total };
  if (uncheckedAi > 0) return { kind: 'unchecked', count: uncheckedAi };
  if (settings.answerSource === 'mcp') return { kind: 'mcp' };
  if (!connected) return { kind: 'noConnection' };
  return { kind: 'none' };
}
