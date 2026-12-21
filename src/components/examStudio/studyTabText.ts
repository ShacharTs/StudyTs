/** Plain helpers for the Study tab: the view in the address bar and the status and error lines. */
import type { SourceRow } from './sources/SourcesPanel';
import type { ImportFailure, ImportJob } from './sources/useSourceImport';
import type { ExamStudioErrorKey } from './shared/examStudioErrors';
import type { AnswerFillState, FillStatus } from './bank/answerFill';
import { fill } from './shared/studyModel';
import { VIEWS, type StudyViewKey } from './studyViews';
import type { StudyLabels, StudyText } from './shared/studyLabels';

// The view lives in the address, so a reload or a shared link opens the same one.
export function viewFromAddress(): StudyViewKey {
  const asked = new URLSearchParams(window.location.search).get('view');
  return VIEWS.find((view) => view.key === asked)?.key ?? 'overview';
}

// ?view=add opens the Add questions dialog over the Overview.
export const addAskedByAddress = (): boolean => new URLSearchParams(window.location.search).get('view') === 'add';

export function writeViewToAddress(view: StudyViewKey): void {
  const url = new URL(window.location.href);
  url.searchParams.set('view', view);
  window.history.replaceState(window.history.state, '', url);
}

export function statusTextFor(labels: StudyLabels, status: FillStatus): string | null {
  switch (status.kind) {
    case 'off': return labels.statusFillOff;
    case 'running': return fill(labels.statusFilling, { done: status.done, total: status.total });
    case 'unchecked': return fill(labels.statusUnchecked, { count: status.count });
    case 'mcp': return labels.statusMcp;
    case 'noConnection': return labels.statusNoConnection;
    default: return null;
  }
}

// One line per stop reason; every line says how many answers were filled before the run stopped.
export function fillStopText(labels: StudyLabels, stop: ExamStudioErrorKey, filled: number): string {
  if (stop === 'errorNoAiKey') return fill(labels.fillStopNoKey, { filled });
  if (stop === 'errorAiProvider') return fill(labels.fillStopProvider, { filled });
  if (stop === 'errorScannedPdf') return fill(labels.fillStopScanned, { filled });
  return fill(labels.fillStopGeneric, { filled });
}

// How the latest Read again of a source ended; nothing while it runs or when there was none.
export function rereadOutcome(job: ImportJob | undefined, t: StudyText, labels: StudyLabels): SourceRow['outcome'] {
  if (job?.status === 'ready') return { text: t('rereadDone'), failed: false };
  if (job?.status !== 'failed') return undefined;
  const known: Partial<Record<ImportFailure, string>> = { scannedPdf: labels.errorScannedPdf, noAi: t('rereadNoAi'), noPdf: t('rereadNoSavedPdf') };
  return { text: known[job.failure ?? 'failed'] ?? t('rereadFailed', { reason: job.reason ?? '' }), failed: true };
}

// Why the last answer fill stopped, if it stopped early.
export function fillErrorOf(labels: StudyLabels, answerFill: AnswerFillState): string | null {
  return answerFill.kind === 'finished' && answerFill.stop ? fillStopText(labels, answerFill.stop, answerFill.filled) : null;
}

// One error line for the page: the last failed action first, then a stopped fill, then settings that did not load.
export function pageErrorText(pageError: string | null, fillError: string | null, loadFailed: boolean, generic: string): string | null {
  if (!pageError && !fillError && !loadFailed) return null;
  return pageError ?? fillError ?? generic;
}
