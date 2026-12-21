/** Per-course study settings. One small JSON file per course under exams/settings, written atomically like the banks. */
import path from 'path';
import fs from 'fs/promises';
import { DATA_ROOT } from '../runtime/appPaths.js';
import { writeAtomic } from '../utils/atomicWrite.js';
import { removeInside } from '../utils/safeRemove.js';
import type { TrackingLevel } from '../../src/core/shared/examBank.js';
import { scopedLog } from '../utils/log.js';

const examsLog = scopedLog('exams');

export type FillMissingAnswers = 'auto' | 'off';
export type AnswerSource = 'app' | 'mcp';

export interface StudySettings {
  fillMissingAnswers: FillMissingAnswers;
  answerSource: AnswerSource;
  tracking: TrackingLevel;
  showDueDates: boolean;
  showExamCountdown: boolean;
  showStreak: boolean;
  hiddenSources: string[];
  // YYYY-MM-DD.
  examDate?: string;
  dailyTarget?: number;
}

const DEFAULTS: StudySettings = {
  fillMissingAnswers: 'auto', answerSource: 'app', tracking: 'marks',
  showDueDates: false, showExamCountdown: false, showStreak: false, hiddenSources: [],
};
const SETTINGS_DIR = path.resolve(DATA_ROOT, 'exams', 'settings');
// A course id becomes a file name, so only plain id characters are allowed: no separator, no dot at the start.
const COURSE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/;
const FILL_VALUES: ReadonlySet<unknown> = new Set<unknown>(['auto', 'off']);
const SOURCE_VALUES: ReadonlySet<unknown> = new Set<unknown>(['app', 'mcp']);
const TRACKING_VALUES: ReadonlySet<unknown> = new Set<unknown>(['off', 'marks', 'full']);

// Date.parse rolls an impossible day such as 30 February into the next month, so the parsed date is compared back.
function isCalendarDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

interface Rule {
  valid: (value: unknown) => boolean;
  expected: string;
}

const isBoolean: Rule = { valid: (value) => typeof value === 'boolean', expected: 'true or false' };

// One rule per field: the strict write names the broken one, and the lenient read falls back for it alone.
const RULES: Record<keyof StudySettings, Rule> = {
  fillMissingAnswers: { valid: (value) => FILL_VALUES.has(value), expected: '"auto" or "off"' },
  answerSource: { valid: (value) => SOURCE_VALUES.has(value), expected: '"app" or "mcp"' },
  tracking: { valid: (value) => TRACKING_VALUES.has(value), expected: '"off", "marks" or "full"' },
  showDueDates: isBoolean,
  showExamCountdown: isBoolean,
  showStreak: isBoolean,
  hiddenSources: { valid: (value) => Array.isArray(value) && value.every((item) => typeof item === 'string'), expected: 'a list of bank slugs' },
  examDate: { valid: isCalendarDay, expected: 'a date as YYYY-MM-DD, or null' },
  dailyTarget: { valid: (value) => Number.isInteger(value) && (value as number) >= 1, expected: 'a whole number from 1, or null' },
};
const OPTIONAL: ReadonlySet<string> = new Set(['examDate', 'dailyTarget']);
const REQUIRED_ON_WRITE = ['fillMissingAnswers', 'answerSource'] as const;

// A course id becomes a file name here, so it is checked before use: a crafted id must not reach outside the settings folder.
function settingsFile(courseId: string): string {
  const file = path.resolve(SETTINGS_DIR, `${courseId}.json`);
  if (!COURSE_ID.test(courseId) || !file.startsWith(SETTINGS_DIR + path.sep)) throw new Error(`Invalid courseId "${courseId}"`);
  return file;
}

// Strict, for input from the settings screen or an API client: a value outside the allowed set is refused by name.
// A field that is left out keeps its stored value, so a client that knows fewer fields erases nothing.
function validateStudySettings(raw: unknown, stored: StudySettings = DEFAULTS): StudySettings {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error('Invalid study settings: expected an object');
  const fields = raw as Record<string, unknown>;
  const next: Record<string, unknown> = { ...stored };
  for (const [name, rule] of Object.entries(RULES)) applyField(next, name, rule, fields[name]);
  return next as unknown as StudySettings;
}

// Writes one validated field into `next`; absent optional fields stay as stored.
function applyField(next: Record<string, unknown>, name: string, rule: Rule, value: unknown): void {
  const left = value === undefined && !(REQUIRED_ON_WRITE as readonly string[]).includes(name);
  if (left) return;
  if (value === null && OPTIONAL.has(name)) delete next[name];
  else if (rule.valid(value)) next[name] = value;
  else throw new Error(`Invalid study settings: ${name} must be ${rule.expected}`);
}

// A damaged hidden list keeps its good entries; any other damaged field is simply left at its default.
function repaired(fields: Record<string, unknown>): StudySettings {
  const result: Record<string, unknown> = { ...DEFAULTS };
  for (const [name, rule] of Object.entries(RULES)) {
    const value = name === 'hiddenSources' && Array.isArray(fields[name])
      ? (fields[name] as unknown[]).filter((item) => typeof item === 'string')
      : fields[name];
    if (rule.valid(value)) result[name] = value;
  }
  return result as unknown as StudySettings;
}

// Lenient, for the file on disk: a damaged field falls back to its default so one bad value never breaks the course page.
export async function readStudySettings(courseId: string): Promise<StudySettings> {
  const file = settingsFile(courseId);
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { ...DEFAULTS };
    throw error;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error(`Study settings for "${courseId}" are not valid JSON`);
  }
  return repaired((typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>);
}

export async function writeStudySettings(courseId: string, raw: unknown): Promise<StudySettings> {
  const file = settingsFile(courseId);
  const stored = await readStudySettings(courseId).catch((error: unknown) => {
    // Saving is how the user repairs a damaged file, so it must not be blocked by that file.
    examsLog.warn(`Study settings for "${courseId}" are replaced, the stored file could not be read`, undefined, error);
    return DEFAULTS;
  });
  const settings = validateStudySettings(raw, stored);
  await writeAtomic(file, JSON.stringify(settings, null, 2));
  return settings;
}

export async function deleteStudySettings(courseId: string): Promise<boolean> {
  return removeInside(SETTINGS_DIR, settingsFile(courseId));
}
