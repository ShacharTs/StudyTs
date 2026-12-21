import { API_PATHS } from './shared/apiPaths';
import { redact } from './shared/redact';

// Sends the window's errors and warnings to the server, which writes them to the run log under [window] or their area.

type ClientErrorSource = 'window.onerror' | 'unhandledrejection' | 'error-boundary' | 'log';

// An Error as plain data, with its cause chain (the server rebuilds it to print the stack and causes).
export interface SerializedError {
  name: string;
  message: string;
  stack?: string;
  code?: string;
  causes?: Omit<SerializedError, 'causes'>[];
}

export interface ClientErrorReport {
  message: string;
  source: ClientErrorSource;
  level?: 'warn' | 'error';
  area?: string;
  fields?: Record<string, unknown>;
  error?: SerializedError;
  // The server's id of the request that failed, when the error came from an /api call.
  requestId?: string;
  stack?: string;
  componentStack?: string;
  url?: string;
}

const CLIENT_ERROR_ENDPOINT = API_PATHS.clientErrors;
const MAX_REPORTS_PER_SESSION = 200;
const DEDUPE_WINDOW_MS = 5_000;
const MAX_CAUSES = 5;

let sent = 0;
const recent = new Map<string, number>();

export function resetClientErrorReporterForTests(): void {
  sent = 0;
  recent.clear();
}

function isDuplicate(report: ClientErrorReport, now: number): boolean {
  const key = `${report.message}\n${report.error?.message ?? ''}\n${report.stack ?? report.error?.stack ?? ''}`;
  const last = recent.get(key);
  recent.set(key, now);
  return last !== undefined && now - last < DEDUPE_WINDOW_MS;
}

function transport(body: string): void {
  const blob = new Blob([body], { type: 'application/json' });
  if (navigator.sendBeacon?.(CLIENT_ERROR_ENDPOINT, blob)) return;
  void fetch(CLIENT_ERROR_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => undefined);
}

// Fire-and-forget; never throws or reports own failure to avoid infinite error loops.
export function reportClientError(report: ClientErrorReport): void {
  try {
    if (sent >= MAX_REPORTS_PER_SESSION || isDuplicate(report, Date.now())) return;
    sent += 1;
    const fields = report.fields ? (redact(report.fields) as Record<string, unknown>) : undefined;
    transport(JSON.stringify({ ...report, fields, url: report.url ?? location.href }));
  } catch {
    // Intentional: reporting is best-effort and failures must not crash the client
  }
}

function oneError(value: unknown): Omit<SerializedError, 'causes'> {
  if (!(value instanceof Error)) return { name: 'Value', message: String(value) };
  const code = (value as { code?: unknown; status?: unknown }).code ?? (value as { status?: unknown }).status;
  return { name: value.name, message: value.message, stack: value.stack, ...(code !== undefined ? { code: String(code) } : {}) };
}

// The thrown value as data, with up to five causes.
export function serializeError(value: unknown): SerializedError {
  const causes: Omit<SerializedError, 'causes'>[] = [];
  let cause = value instanceof Error ? value.cause : undefined;
  while (cause !== undefined && causes.length < MAX_CAUSES) {
    causes.push(oneError(cause));
    cause = cause instanceof Error ? cause.cause : undefined;
  }
  return { ...oneError(value), ...(causes.length ? { causes } : {}) };
}

// The server request id carried by the error or any of its causes (ApiError.requestId).
export function requestIdIn(value: unknown): string | undefined {
  for (let current = value, depth = 0; current instanceof Error && depth <= MAX_CAUSES; current = current.cause, depth++) {
    const id = (current as { requestId?: unknown }).requestId;
    if (typeof id === 'string') return id;
  }
  return undefined;
}

export function installGlobalErrorReporting(
  target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window
): () => void {
  const onError = (event: ErrorEvent) =>
    reportClientError({
      source: 'window.onerror',
      message: event.error instanceof Error ? event.error.message : event.message,
      ...(event.error !== undefined && event.error !== null ? { error: serializeError(event.error), requestId: requestIdIn(event.error) } : {}),
    });
  const onRejection = (event: PromiseRejectionEvent) =>
    reportClientError({
      source: 'unhandledrejection',
      message: event.reason instanceof Error ? event.reason.message : String(event.reason),
      error: serializeError(event.reason),
      requestId: requestIdIn(event.reason),
    });
  target.addEventListener('error', onError as EventListener);
  target.addEventListener('unhandledrejection', onRejection as EventListener);
  return () => {
    target.removeEventListener('error', onError as EventListener);
    target.removeEventListener('unhandledrejection', onRejection as EventListener);
  };
}
