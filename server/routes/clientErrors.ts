import { Request, Response, Router } from 'express';
import { scopedLog } from '../utils/log.js';
import { LOG_LIMITS } from '../logging/logConfig.js';

const SOURCES = ['window.onerror', 'unhandledrejection', 'error-boundary', 'log'] as const;
const AREA = /^[\w-]{1,24}$/;
const REQUEST_ID = /^[\w-]{6,64}$/;
const MAX_CAUSES = 5;
type ClientErrorSource = (typeof SOURCES)[number];
const WINDOW_MS = 60_000;

export function createClientErrorLimiter(now: () => number = Date.now): () => boolean {
  let windowStart = now();
  let count = 0;
  return () => {
    if (now() - windowStart > WINDOW_MS) {
      windowStart = now();
      count = 0;
    }
    count += 1;
    return count <= LOG_LIMITS.clientReportsPerMinute;
  };
}

const clip = (value: unknown): string | undefined =>
  typeof value === 'string' ? value.slice(0, LOG_LIMITS.maxFieldChars) : undefined;

function isSource(value: unknown): value is ClientErrorSource {
  return typeof value === 'string' && (SOURCES as readonly string[]).includes(value);
}

function checkReportValidation(req: Request): { status: number; error?: string } | null {
  const declared = Number(req.headers['content-length'] ?? 0);
  if (declared > LOG_LIMITS.maxClientReportBytes) return { status: 413 };

  const body = req.body as Record<string, unknown> | undefined;
  if (!body || typeof body.message !== 'string' || !body.message) {
    return { status: 400, error: 'message is required' };
  }
  if (body.source !== undefined && !isSource(body.source)) {
    return { status: 400, error: 'unknown source' };
  }
  return null;
}

export const clientErrorsRouter = Router();
const allow = createClientErrorLimiter();

interface SentError { name?: unknown; message?: unknown; stack?: unknown; code?: unknown; causes?: unknown }

// The window's error rebuilt as an Error, with its causes, so it prints with the same stack and cause lines.
function rebuildOne(sent: SentError): Error {
  const err = new Error(clip(sent.message) ?? '(no message)');
  err.name = clip(sent.name) ?? 'Error';
  err.stack = clip(sent.stack) ?? `${err.name}: ${err.message}`;
  const code = clip(typeof sent.code === 'number' ? String(sent.code) : sent.code);
  if (code) (err as Error & { code?: string }).code = code;
  return err;
}

export function rebuildClientError(sent: unknown): Error | undefined {
  if (!sent || typeof sent !== 'object') return undefined;
  const top = rebuildOne(sent as SentError);
  const causes = Array.isArray((sent as SentError).causes) ? ((sent as SentError).causes as SentError[]).slice(0, MAX_CAUSES) : [];
  let tail = top;
  for (const cause of causes) {
    if (!cause || typeof cause !== 'object') break;
    const next = rebuildOne(cause);
    tail.cause = next;
    tail = next;
  }
  return top;
}

function clippedFields(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(value as Record<string, unknown>).slice(0, 20)) {
    out[key.slice(0, 40)] = typeof field === 'string' ? clip(field) : field;
  }
  return out;
}

// Request id, source, the report's own fields, component stack and page.
function reportFields(body: Record<string, unknown>, source: ClientErrorSource): Record<string, unknown> {
  return {
    // The failed /api request's own id, so its server entries and this one share it.
    // '' rather than the id of this report's own request, which says nothing about the error.
    id: typeof body.requestId === 'string' && REQUEST_ID.test(body.requestId) ? body.requestId : '',
    ...(source === 'log' ? {} : { source }),
    ...clippedFields(body.fields),
    componentStack: clip(body.componentStack),
    page: clip(body.url)?.replace(/^https?:\/\/[^/]+/, ''),
  };
}

// The report's error; older windows sent the stack loose, not inside `error`.
function reportError(body: Record<string, unknown>): Error | undefined {
  if (body.error) return rebuildClientError(body.error);
  return typeof body.stack === 'string' ? rebuildClientError({ message: body.message, stack: body.stack }) : undefined;
}

function sendProblem(res: Response, problem: { status: number; error?: string }): void {
  if (problem.error) res.status(problem.status).json({ error: problem.error });
  else res.status(problem.status).end();
}

// Writes a window report to the log at the level the window gave it.
function logReport(body: Record<string, unknown>): void {
  const source = (body.source as ClientErrorSource | undefined) ?? 'window.onerror';
  const logger = scopedLog(typeof body.area === 'string' && AREA.test(body.area) ? body.area : 'window');
  const fields = reportFields(body, source);
  const err = reportError(body);
  const message = clip(body.message) ?? '';
  if (body.level === 'warn') logger.warn(message, fields, err);
  else logger.error(source === 'log' ? message : `Window error (${source}): ${message}`, fields, err);
}

clientErrorsRouter.post('/client-errors', (req: Request, res: Response) => {
  const validationProblem = checkReportValidation(req);
  if (validationProblem) return void sendProblem(res, validationProblem);
  if (!allow()) return void res.status(429).end();

  logReport(req.body as Record<string, unknown>);
  return void res.status(204).end();
});
