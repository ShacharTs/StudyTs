/** Typed client for /api/exam-bank. Shapes mirror the server routes; the client never imports from server/. */
import type { AiGrade } from '@core/shared/examGrade';
import { readJsonBody } from '@core/apiClient';
import { API_PATHS } from '@core/shared/apiPaths';
import type { ClearScope, ExamBank, ExamBankSource, GeneratedExam, TrackingLevel } from '@core/shared/examBank';
import { STORAGE_KEYS } from '@core/shared/storageKeys';
import { readPref } from '@core/shared/prefs';
import { browserKeyFor, isOmnirouteSelected, selectedDirectProvider } from '@core/aiConnection';
import type { MarkPatch } from '@core/shared/examBank';
import type { TypedQuestion } from '../drafts/addDrafts';

export interface ExamBankListItem {
  slug: string;
  source: ExamBankSource;
  questionCount: number;
  // Missing on older list responses; answeredCountOf treats that as every question.
  answeredCount: number;
  multipleChoiceCount: number;
  openCount: number;
  needsReviewCount: number;
  // Missing on older list responses, where the badge simply does not count flags.
  reviewCount?: number;
  // Missing on older list responses, where Read again stays offered and the server answers if it cannot.
  hasSource?: boolean;
  // Missing on older list responses; the lobby then shows no Study line.
  uncheckedAiCount?: number;
}

// A bank file that failed to load still appears in the list, so the user can delete it.
interface ExamBankListError {
  slug: string;
  error: string;
}

export type ExamBankListEntry = ExamBankListItem | ExamBankListError;

export interface GeneratedExamSummary {
  id: string;
  title: string;
  createdAt: string;
  mode: GeneratedExam['mode'];
  counts: GeneratedExam['counts'];
}

export interface ImportResult {
  slug: string;
  warnings: string[];
}

export interface GenerateRequest {
  bankSlugs: string[];
  mode: GeneratedExam['mode'];
  multipleChoice: number;
  openEnded: number;
  // False keeps the questions for this session only; the server stores them otherwise.
  persist?: boolean;
}

export interface GenerateResult {
  exam: GeneratedExam;
  warnings: string[];
}

// The code is the server's own when it sends one. A 409 from import carries no code, so it is named here for the UI.
export class ExamStudioApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly slug?: string;

  constructor(status: number, message: string, code?: string, slug?: string) {
    super(message);
    this.name = 'ExamStudioApiError';
    this.status = status;
    this.code = code;
    this.slug = slug;
  }
}

const BASE = API_PATHS.examBank;

async function unwrap<T>(response: Response): Promise<T> {
  const body = (await readJsonBody(response)) as { error?: string; code?: string; slug?: string } | null;
  if (!response.ok) {
    const code = body?.code ?? (response.status === 409 ? 'duplicate' : undefined);
    throw new ExamStudioApiError(response.status, body?.error ?? `Request failed (${response.status})`, code, body?.slug);
  }
  return body as T;
}

// The name travels in a header, which must be Latin-1, so it is percent-encoded; the server decodes it.
function encodeHeader(value: string): string {
  return encodeURIComponent(value);
}

export async function listBanks(): Promise<ExamBankListEntry[]> {
  return unwrap(await fetch(BASE));
}

export async function listGeneratedExams(): Promise<GeneratedExamSummary[]> {
  return unwrap(await fetch(`${BASE}/generated`));
}

export async function getGeneratedExam(id: string): Promise<GeneratedExam> {
  return unwrap(await fetch(`${BASE}/generated/${encodeURIComponent(id)}`));
}

export async function getBank(slug: string): Promise<ExamBank> {
  return unwrap(await fetch(`${BASE}/${encodeURIComponent(slug)}`));
}

export async function deleteBank(slug: string): Promise<{ removed: string }> {
  return unwrap(await fetch(`${BASE}/${encodeURIComponent(slug)}`, { method: 'DELETE' }));
}

// Moves one question, with its marks, history and pictures, to the 30-day trash.
export async function removeQuestion(slug: string, questionId: string): Promise<{ removed: string }> {
  return unwrap(await fetch(`${BASE}/${encodeURIComponent(slug)}/questions/${encodeURIComponent(questionId)}`, { method: 'DELETE' }));
}

export interface TrashEntry {
  slug: string;
  source: Pick<ExamBankSource, 'type' | 'filename'>;
  deletedAt: string;
  question: ExamBank['questions'][number];
}

export async function listTrash(courseId: string): Promise<{ entries: TrashEntry[] }> {
  return unwrap(await fetch(`${BASE}/trash?courseId=${encodeURIComponent(courseId)}`));
}

export async function restoreTrashed(slug: string, questionId: string): Promise<{ restored: string }> {
  return unwrap(await fetch(`${BASE}/trash/${encodeURIComponent(slug)}/${encodeURIComponent(questionId)}/restore`, { method: 'POST' }));
}

async function postIds<T>(slug: string, action: 'bulk-delete' | 'bulk-marks', body: object): Promise<T> {
  return unwrap(
    await fetch(`${BASE}/${encodeURIComponent(slug)}/questions/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

export async function removeQuestions(slug: string, questionIds: string[]): Promise<{ removed: string[] }> {
  return postIds(slug, 'bulk-delete', { questionIds });
}

export async function patchMarksMany(slug: string, questionIds: string[], marks: MarkPatch): Promise<{ marked: string[] }> {
  return postIds(slug, 'bulk-marks', { questionIds, marks });
}

// One bank of a backup file, and what restoring it would do here.
export interface BackupRow {
  slug: string;
  filename: string;
  type: ExamBankSource['type'];
  questionCount: number;
  currentCount: number;
  state: 'new' | 'same' | 'differs';
}

// The text is saved exactly as the server sent it; it is only read here to learn whether something was left out.
export async function downloadCourseBackup(courseId: string): Promise<{ text: string; unreadable: string[] }> {
  const response = await fetch(`${BASE}/export?courseId=${encodeURIComponent(courseId)}`);
  if (!response.ok) await unwrap(response);
  const text = await response.text();
  return { text, unreadable: (JSON.parse(text) as { unreadable: string[] }).unreadable };
}

// Sent as raw bytes: with pictures the file is larger than the server's JSON limit.
async function postBackup<T>(path: string, text: string): Promise<T> {
  return unwrap(await fetch(`${BASE}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: text }));
}

export async function previewBackupFile(courseId: string, text: string): Promise<{ banks: BackupRow[] }> {
  return postBackup(`restore/preview?courseId=${encodeURIComponent(courseId)}`, text);
}

export async function sendBackupRestore(courseId: string, text: string, replace: string[]): Promise<{ added: string[]; replaced: string[]; kept: string[]; pictures: number }> {
  return postBackup(`restore?courseId=${encodeURIComponent(courseId)}&replace=${encodeURIComponent(replace.join(','))}`, text);
}

export interface ImportOptions {
  // The questions wait for review instead of entering the bank.
  draft?: boolean;
  autoSolveMissingAnswers: boolean;
  courseId?: string;
}

// The user's AI key lives in browser storage and chat sends it per request; the server vault is usually empty, so the
// exam calls that need the model carry the same provider and key. The server never stores or logs them.
function aiHeaders(): Record<string, string> {
  // OmniRoute is its own choice, not a direct provider; its key and model are sent the same way chat sends them.
  if (isOmnirouteSelected()) {
    const omniKey = readPref(STORAGE_KEYS.aiOmnirouteKey);
    const omniModel = readPref(STORAGE_KEYS.aiOmnirouteModel);
    const omniHeaders: Record<string, string> = { 'x-ai-provider': 'omniroute' };
    if (omniKey) omniHeaders['x-ai-key'] = omniKey;
    if (omniModel) omniHeaders['x-ai-model'] = omniModel;
    return omniHeaders;
  }
  // Same default as the chat settings (useAiSettings('gemini')): a provider nobody switched away from is still the active one.
  const provider = selectedDirectProvider();
  const key = browserKeyFor(provider);
  // A key saved in the server vault is not in the browser at all (chat sends a blank key then), so the provider name alone must still go,
  // or the server cannot tell which vault key to use.
  return key ? { 'x-ai-provider': provider, 'x-ai-key': key } : { 'x-ai-provider': provider };
}

export { hasAiConnection } from '@core/aiConnection';

// The server reads raw bytes, so the PDF is the body and its metadata travels in headers.
export async function importBank(file: File, options: ImportOptions): Promise<ImportResult> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/pdf',
    'x-upload-filename': encodeHeader(file.name),
    'x-auto-solve': options.autoSolveMissingAnswers ? 'true' : 'false',
    ...aiHeaders(),
  };
  if (options.courseId) headers['x-upload-course'] = encodeHeader(options.courseId);
  if (options.draft) headers['x-draft'] = 'true';
  return unwrap(await fetch(`${BASE}/import`, { method: 'POST', headers, body: file }));
}

export async function reparseBank(slug: string, autoSolveMissingAnswers: boolean): Promise<ImportResult> {
  return unwrap(
    await fetch(`${BASE}/${encodeURIComponent(slug)}/reparse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...aiHeaders() },
      body: JSON.stringify({ autoSolveMissingAnswers }),
    }),
  );
}

export async function solveQuestion(slug: string, questionId: string): Promise<{ question: ExamBank['questions'][number] }> {
  const path = `${BASE}/${encodeURIComponent(slug)}/questions/${encodeURIComponent(questionId)}/solve`;
  return unwrap(await fetch(path, { method: 'POST', headers: aiHeaders() }));
}

export async function gradeAnswer(slug: string, questionId: string, answer: string): Promise<AiGrade> {
  const path = `${BASE}/${encodeURIComponent(slug)}/questions/${encodeURIComponent(questionId)}/grade`;
  return unwrap(await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...aiHeaders() }, body: JSON.stringify({ answer }) }));
}

export interface WaitingDraft {
  slug: string;
  filename: string;
  count: number;
}

export type DraftDetail = ExamBank & { slug: string; repeats: string[] };

const draftPath = (slug: string) => `${BASE}/drafts/${encodeURIComponent(slug)}`;
const jsonBody = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export async function fetchWaitingDrafts(courseId: string): Promise<WaitingDraft[]> {
  return unwrap(await fetch(`${BASE}/drafts?courseId=${encodeURIComponent(courseId)}`));
}

export async function fetchDraft(slug: string): Promise<DraftDetail> {
  return unwrap(await fetch(draftPath(slug)));
}

export async function sendDraftEdit(slug: string, questionId: string, patch: object): Promise<DraftDetail> {
  return unwrap(await fetch(`${draftPath(slug)}/questions/${encodeURIComponent(questionId)}`, jsonBody('PATCH', patch)));
}

export async function sendDraftAccept(slug: string, questionIds: string[]): Promise<{ added: number; skipped: number; remaining: number }> {
  return unwrap(await fetch(`${draftPath(slug)}/accept`, jsonBody('POST', { questionIds })));
}

export async function sendDraftDiscard(slug: string, questionIds: string[]): Promise<{ remaining: number }> {
  return unwrap(await fetch(`${draftPath(slug)}/discard`, jsonBody('POST', { questionIds })));
}

// The count the generate dialog shows: a missing field is read as "all answered", the pre-field behaviour.
export function answeredCountOf(entry: ExamBankListItem): number {
  return typeof entry.answeredCount === 'number' ? entry.answeredCount : entry.questionCount;
}

// A manual pick is a plain letter, so no AI key is sent; the server writes it as the question's key.
export async function setAnswer(slug: string, questionId: string, correctAnswer: string): Promise<{ question: ExamBank['questions'][number] }> {
  const path = `${BASE}/${encodeURIComponent(slug)}/questions/${encodeURIComponent(questionId)}`;
  return unwrap(
    await fetch(path, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ correctAnswer }),
    }),
  );
}

export interface StudySettings {
  fillMissingAnswers: 'auto' | 'off';
  answerSource: 'app' | 'mcp';
  tracking: TrackingLevel;
  showDueDates: boolean;
  showExamCountdown: boolean;
  showStreak: boolean;
  hiddenSources: string[];
  // YYYY-MM-DD.
  examDate?: string;
  dailyTarget?: number;
}

// A save may name only some fields; the server keeps the rest. null removes an optional one.
export type StudySettingsPatch = Partial<Omit<StudySettings, 'examDate' | 'dailyTarget'>> & {
  fillMissingAnswers: StudySettings['fillMissingAnswers'];
  answerSource: StudySettings['answerSource'];
  examDate?: string | null;
  dailyTarget?: number | null;
};

export async function patchMarks(slug: string, questionId: string, marks: MarkPatch): Promise<{ question: ExamBank['questions'][number] }> {
  return unwrap(
    await fetch(`${BASE}/${encodeURIComponent(slug)}/questions/${encodeURIComponent(questionId)}/marks`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(marks),
    }),
  );
}

export async function postTypedQuestions(courseId: string, questions: TypedQuestion[]): Promise<{ slug: string; added: number }> {
  return unwrap(
    await fetch(`${BASE}/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ courseId, questions }),
    }),
  );
}

// Stores a picture with the course's files and gives back the path a question keeps.
export async function uploadPicture(courseId: string, file: File): Promise<string> {
  // A pasted picture has no useful name, so the extension is taken from its type.
  const extension = file.type === 'image/jpeg' ? 'jpg' : file.type.replace('image/', '');
  const uploaded = await unwrap<{ path: string }>(
    await fetch('/api/canvas-editor/upload', {
      method: 'POST',
      headers: { 'Content-Type': file.type, 'x-upload-course': courseId, 'x-upload-topic': 'exam-studio', 'x-upload-filename': `picture.${extension}` },
      body: file,
    }),
  );
  return uploaded.path;
}

export async function clearStudyHistory(courseId: string, scope: ClearScope): Promise<{ cleared: number }> {
  return unwrap(
    await fetch(`${BASE}/history/clear`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ courseId, scope }),
    }),
  );
}

// Mirrors server/exams/studySettings.ts; the client never imports from server/.
export async function getStudySettings(courseId: string): Promise<StudySettings> {
  return unwrap(await fetch(`${BASE}/settings?courseId=${encodeURIComponent(courseId)}`));
}

export async function saveStudySettings(courseId: string, settings: StudySettingsPatch): Promise<StudySettings> {
  return unwrap(
    await fetch(`${BASE}/settings?courseId=${encodeURIComponent(courseId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    }),
  );
}

export async function setQuestionFlag(slug: string, questionId: string, flagged: boolean): Promise<{ question: ExamBank['questions'][number] }> {
  return unwrap(
    await fetch(`${BASE}/${encodeURIComponent(slug)}/questions/${encodeURIComponent(questionId)}/learning`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ flagged }),
    }),
  );
}

// Only the fields given are sent. The server marks a key or solution as the user's own, so callers send changed fields only.
export interface QuestionPatch {
  text?: string;
  topic?: string;
  correctAnswer?: string | null;
  answerChecked?: boolean;
  solution?: ExamBank['questions'][number]['solution'];
  figures?: ExamBank['questions'][number]['figures'];
  answerFigures?: ExamBank['questions'][number]['answerFigures'];
}

export async function patchQuestion(slug: string, questionId: string, patch: QuestionPatch): Promise<{ question: ExamBank['questions'][number] }> {
  return unwrap(
    await fetch(`${BASE}/${encodeURIComponent(slug)}/questions/${encodeURIComponent(questionId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),
  );
}

export async function generateExam(request: GenerateRequest): Promise<GenerateResult> {
  return unwrap(
    await fetch(`${BASE}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...aiHeaders() },
      body: JSON.stringify(request),
    }),
  );
}
