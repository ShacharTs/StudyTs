/** Pure rules for study sessions driven by the student's marks: counts, which questions a session takes, and the "Next up" lines. No React, no i18n. */
import { type ExamBankQuestion, type ExamDifficulty, type ExamMarkStatus, type TrackingLevel } from '@core/shared/examBank';
import { isAnswered, type StudyItem } from './studyModel';

export type SessionType = 'next' | 'redo' | 'hard' | 'notSure' | 'starred' | 'notSeen' | 'mock' | 'lastLook';
export type Status = ExamMarkStatus | 'redo';

const DAY_MS = 86_400_000;
const LIGHT_PASS_DAYS = 7;
const LIGHT_PASS_SIZE = 2;
const DIFFICULTY_RANK: Record<ExamDifficulty, number> = { easy: 1, medium: 2, hard: 3, superHard: 4 };

// Must redo is stored as the learning flag, so it wins over any other status.
export function statusOf(question: Pick<ExamBankQuestion, 'marks' | 'learning'>): Status | undefined {
  return question.learning?.flagged ? 'redo' : question.marks?.status;
}

// A note or a tag says nothing about how the question went, so it does not count as seen.
export function isNotSeen(question: ExamBankQuestion, tracking: TrackingLevel): boolean {
  const unmarked = !statusOf(question) && !question.marks?.difficulty && !question.marks?.starred;
  return unmarked && (tracking !== 'full' || (question.learning?.attempts ?? 0) === 0);
}

// Due is judged by the calendar day, so a question due this evening is already on this morning's list.
function isDue(question: ExamBankQuestion, now: Date): boolean {
  const learning = question.learning;
  if (!learning || learning.attempts === 0) return false;
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  return learning.dueAt === undefined || Date.parse(learning.dueAt) < tomorrow;
}

// Whole days from today to the exam day; negative once it has passed.
export function daysToExam(examDate: string | undefined, now: Date): number | undefined {
  if (!examDate) return undefined;
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((Date.parse(examDate) - today) / DAY_MS);
}

export interface MarkCounts {
  redo: number;
  notSure: number;
  gotIt: number;
  superHard: number;
  hard: number;
  medium: number;
  easy: number;
  starred: number;
  notSeen: number;
  noKey: number;
  // Only counted at Track everything, the one level that keeps a schedule.
  due: number;
}

export function markCounts(items: StudyItem[], tracking: TrackingLevel, now: Date): MarkCounts {
  const counts: MarkCounts = { redo: 0, notSure: 0, gotIt: 0, superHard: 0, hard: 0, medium: 0, easy: 0, starred: 0, notSeen: 0, noKey: 0, due: 0 };
  for (const { question } of items) {
    countMarks(counts, question);
    if (isNotSeen(question, tracking)) counts.notSeen += 1;
    if (!isAnswered(question)) counts.noKey += 1;
    if (tracking === 'full' && isDue(question, now)) counts.due += 1;
  }
  return counts;
}

// The tallies a question's own marks feed: status, difficulty and star.
function countMarks(counts: MarkCounts, question: ExamBankQuestion): void {
  const status = statusOf(question);
  if (status) counts[status] += 1;
  if (question.marks?.difficulty) counts[question.marks.difficulty] += 1;
  if (question.marks?.starred) counts.starred += 1;
}

// Fisher-Yates driven by a small seeded generator (mulberry32), so one seed always gives one order.
function shuffled<T>(list: T[], seed: number): T[] {
  let state = seed >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const rank = ({ question }: StudyItem) => (question.marks?.difficulty ? DIFFICULTY_RANK[question.marks.difficulty] : 0);
// A mark with no date was set before dates were kept, so it counts as the oldest.
const markedAt = ({ question }: StudyItem) => question.marks?.markedAt ?? '';
const oldestFirst = (a: StudyItem, b: StudyItem) => markedAt(a).localeCompare(markedAt(b));
const hardestFirst = (a: StudyItem, b: StudyItem) => rank(b) - rank(a) || oldestFirst(a, b);

export interface SessionOptions {
  count: number;
  tracking: TrackingLevel;
  showDueDates: boolean;
  now: Date;
  seed: number;
  examDate?: string;
}

const schedules = ({ tracking, showDueDates }: Pick<SessionOptions, 'tracking' | 'showDueDates'>) => tracking === 'full' && showDueDates;

// Next up: ordered groups, at most half the session from each on the first pass so it stays mixed, then filled in order.
function nextUp(items: StudyItem[], options: SessionOptions): StudyItem[] {
  const { count, tracking, now, seed } = options;
  const withDue = schedules(options);
  const keyed = items.filter(({ question }) => isAnswered(question));
  const open = keyed.filter(({ question }) => statusOf(question) !== 'gotIt');
  const where = (test: (question: ExamBankQuestion) => boolean) => open.filter(({ question }) => test(question));
  const unhandled = (question: ExamBankQuestion) => statusOf(question) !== 'redo' && statusOf(question) !== 'notSure';
  const groups = [
    // A due Got it question comes back, so this group draws from every keyed question.
    withDue ? keyed.filter(({ question }) => isDue(question, now)) : [],
    where((question) => statusOf(question) === 'redo').sort(hardestFirst),
    where((question) => statusOf(question) === 'notSure').sort(oldestFirst),
    where((question) => unhandled(question) && question.marks?.difficulty === 'superHard'),
    where((question) => unhandled(question) && question.marks?.difficulty === 'hard'),
    shuffled(where((question) => isNotSeen(question, tracking)), seed),
    // Everything left: Medium and Easy first by rule, plus starred or already answered questions with no other mark.
    [...open].sort((a, b) => rank(b) - rank(a)),
  ];

  const picked = new Set<StudyItem>();
  const cap = Math.ceil(count / 2);
  for (const group of groups) {
    for (const entry of group.filter((candidate) => !picked.has(candidate)).slice(0, cap)) {
      if (picked.size < count) picked.add(entry);
    }
  }
  for (const entry of groups.flat()) {
    if (picked.size >= count) break;
    picked.add(entry);
  }
  return [...picked, ...lightPass(keyed, picked, options)];
}

// In the last week before the exam, each session ends with a short look at what already feels safe.
function lightPass(keyed: StudyItem[], picked: ReadonlySet<StudyItem>, { examDate, now }: SessionOptions): StudyItem[] {
  const days = daysToExam(examDate, now);
  if (days === undefined || days < 0 || days > LIGHT_PASS_DAYS) return [];
  return keyed
    .filter((entry) => !picked.has(entry) && (statusOf(entry.question) === 'gotIt' || entry.question.marks?.difficulty === 'easy'))
    .slice(0, LIGHT_PASS_SIZE);
}

// The lists take every marked question, with or without a key: without one the student grades it themselves.
export function pickSession(items: StudyItem[], type: SessionType, options: SessionOptions): StudyItem[] {
  const { count, tracking, seed } = options;
  const where = (test: (question: ExamBankQuestion) => boolean) => items.filter(({ question }) => test(question));
  switch (type) {
    case 'redo':
      return where((question) => statusOf(question) === 'redo').sort(hardestFirst);
    case 'notSure':
      return where((question) => statusOf(question) === 'notSure').sort(oldestFirst);
    case 'starred':
      return where((question) => question.marks?.starred === true).sort(oldestFirst);
    case 'lastLook':
      return where((question) => question.marks?.starred === true || statusOf(question) === 'redo')
        .sort((a, b) => Number(statusOf(b.question) === 'redo') - Number(statusOf(a.question) === 'redo') || hardestFirst(a, b));
    case 'hard':
      return where((question) => question.marks?.difficulty === 'hard' || question.marks?.difficulty === 'superHard')
        .sort(hardestFirst)
        .slice(0, count);
    case 'notSeen':
      return shuffled(where((question) => isNotSeen(question, tracking)), seed).slice(0, count);
    case 'mock':
      return shuffled(where(isAnswered), seed).slice(0, count);
    case 'next':
      return nextUp(items, options);
  }
}

export type NextUpLine =
  | { kind: 'due' | 'redo' | 'superHard' | 'notSure' | 'notSeen'; count: number }
  | { kind: 'nothingMarked' };

const MAX_LINES = 3;

// At most three lines in plain words. The component turns each kind into a sentence.
export function nextUpLines(items: StudyItem[], options: Pick<SessionOptions, 'tracking' | 'showDueDates' | 'now'>): NextUpLine[] {
  const counts = markCounts(items, options.tracking, options.now);
  const lines: NextUpLine[] = [];
  if (schedules(options) && counts.due > 0) lines.push({ kind: 'due', count: counts.due });
  if (counts.redo > 0) lines.push({ kind: 'redo', count: counts.redo });
  if (counts.superHard > 0) lines.push({ kind: 'superHard', count: counts.superHard });
  if (counts.notSure > 0) lines.push({ kind: 'notSure', count: counts.notSure });
  if (counts.notSeen > 0) lines.push({ kind: 'notSeen', count: counts.notSeen });
  return lines.length > 0 ? lines.slice(0, MAX_LINES) : [{ kind: 'nothingMarked' }];
}
