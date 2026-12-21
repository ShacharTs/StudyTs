/** Practice runner calls: one finished run's attempts per bank. */
import { readJsonBody, serverErrorOf } from '@core/apiClient';
import { API_PATHS } from '@core/shared/apiPaths';
import type { AttemptResult } from '@core/shared/reviewSchedule';
import { ExamStudioApiError } from '../shared/examStudioApi';

export interface PracticeAttempt {
  questionId: string;
  result: AttemptResult;
}

// The server takes one list per bank and records it as one run, so callers group by slug before calling.
export async function postAttempts(slug: string, attempts: PracticeAttempt[]): Promise<void> {
  const response = await fetch(`${API_PATHS.examBank}/${encodeURIComponent(slug)}/attempts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ attempts }),
  });
  if (response.ok) return;
  const body = await readJsonBody(response);
  throw new ExamStudioApiError(response.status, serverErrorOf(body) ?? `Request failed (${response.status})`, undefined, slug);
}
