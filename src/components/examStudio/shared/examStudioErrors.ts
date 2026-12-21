/** Turns an Exam Studio API failure into an i18n key plus an optional short server message; the component translates the key. */
import { ExamStudioApiError } from './examStudioApi';

export type ExamStudioErrorKey =
  | 'errorScannedPdf'
  | 'errorDuplicate'
  | 'errorImportFailed'
  | 'errorDocx'
  | 'errorGeneric'
  | 'errorNoAiKey'
  | 'errorAiProvider';

// A failed card-level action returns its reason to the card instead of the page-level error line.
export interface ExamStudioFailure {
  key: ExamStudioErrorKey;
  detail: string | null;
}

// A 409, a scanned PDF, a missing AI key or a provider failure has a known cause; anything else gets the action's fallback key.
function errorKeyFor(error: unknown, fallback: ExamStudioErrorKey): ExamStudioErrorKey {
  if (error instanceof ExamStudioApiError) {
    if (error.code === 'scannedPdf') return 'errorScannedPdf';
    if (error.code === 'duplicate') return 'errorDuplicate';
    if (error.status === 415 && /DOCX/i.test(error.message)) return 'errorDocx';
    if (error.status === 401) return 'errorNoAiKey';
    if (error.status === 502) return 'errorAiProvider';
  }
  return fallback;
}

// The server's message is shown only for an unknown failure, only when it is short, and never when it looks like a key.
const DETAIL_MAX_LENGTH = 200;
function detailFor(error: unknown): string | null {
  if (!(error instanceof ExamStudioApiError)) return null;
  const message = error.message.trim();
  if (message === '' || message.length > DETAIL_MAX_LENGTH || /\bsk-[A-Za-z0-9]|AIza|bearer\s/i.test(message)) return null;
  return message;
}

export function failureFor(error: unknown, fallback: ExamStudioErrorKey): ExamStudioFailure {
  const key = errorKeyFor(error, fallback);
  return { key, detail: key === fallback ? detailFor(error) : null };
}
