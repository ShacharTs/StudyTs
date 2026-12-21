import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { scopedLog } from '../utils/log.js';
import { mapPrismaError } from '../utils/mapPrismaError.js';
import { getDefaultOrigins, isSameOrigin, LOOPBACK_HOST } from './serverOrigins.js';

// The API can spawn processes (POST /api/mcp/servers) and write course files, so a browser
// tab on any other site must not be able to call it. Requests with no Origin header
// (curl, server-side code, tests) or same-origin on a loopback host are allowed;
// other Origins must be in allowedOrigins.
// Override with ALLOWED_ORIGINS="https://a.test,https://b.test" (comma-separated).

export function allowedOrigins(env: string | undefined = process.env.ALLOWED_ORIGINS): string[] {
  return (env ?? getDefaultOrigins()).split(',').map((s) => s.trim()).filter(Boolean);
}

function isLocalRequest(host: string | undefined, origin: string | undefined): boolean {
  if (!LOOPBACK_HOST.test(host ?? '')) return false;
  return origin === undefined || isSameOrigin(origin, host) || allowedOrigins().includes(origin);
}

export function localOnly(req: Request, res: Response, next: NextFunction): void {
  // The pipe transport already proved the caller with its token; its Host is not a loopback address.
  if (res.locals?.pipeAuthenticated === true) {
    next();
    return;
  }
  const host = req.headers.host;
  const origin = req.headers.origin;
  if (!isLocalRequest(host, origin)) {
    httpLog.warn('Forbidden origin rejected', { id: (req as { id?: string } | undefined)?.id, host, origin });
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  next();
}

const httpLog = scopedLog('http');
const REQUEST_ID = /^[\w-]{6,64}$/;

// The window's own X-Request-Id when it is a plain short id, else a new one.
export function requestIdFrom(header: string | string[] | undefined): string {
  return typeof header === 'string' && REQUEST_ID.test(header) ? header : crypto.randomUUID().slice(0, 8);
}

// Polls that would drown everything else: logged at debug.
const QUIET_PATHS = new Set(['/api/health', '/api/logs', '/api/client-errors']);

// One line per finished request: debug for success, warn for a failed one whose error nobody logged yet
// (errorHandler marks the ones it logged, so each failure is reported once).
export function logRequest(method: string, requestPath: string, status: number, durationMs: number, reqId: string, reply?: string, errorLogged = false): void {
  // Page files and pictures that load fine would bury everything else.
  if (status < 400 && !requestPath.startsWith('/api/')) return;
  const fields = { id: reqId, status, durationMs, reply };
  const msg = `${method} ${requestPath}`;
  if (status >= 400 && !errorLogged) httpLog.warn(msg, fields);
  else if (QUIET_PATHS.has(requestPath) || method === 'GET') httpLog.debug(msg, fields);
  else httpLog.info(msg, fields);
}

// Remembers the `error` text of a failed JSON reply, so the request line says why even when a route caught the error itself.
export function captureErrorReply(res: Response): () => string | undefined {
  let reply: string | undefined;
  const json = res.json.bind(res);
  res.json = (body?: unknown) => {
    const error = res.statusCode >= 400 && body && typeof body === 'object' ? (body as { error?: unknown }).error : undefined;
    if (typeof error === 'string') reply = error;
    return json(body);
  };
  return () => reply;
}

// Carried HTTP status (status / statusCode), else 500.
function statusOf(err: unknown): number {
  if (typeof err !== 'object' || err === null) return 500;
  const carried = err as { status?: unknown; statusCode?: unknown };
  return Number(carried.status || carried.statusCode) || 500;
}

function problemsOf(err: unknown): { problems: unknown } | Record<string, never> {
  return err && typeof err === 'object' && 'problems' in err ? { problems: (err as { problems: unknown }).problems } : {};
}

function routeLabel(req: Request): string {
  return req?.originalUrl ? `${req.method} ${req.originalUrl.split('?')[0]}` : 'route';
}

// Global Express error handler.
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const reqId = (req as { id?: string } | undefined)?.id;
  const prismaMapped = mapPrismaError(err);

  if (res.locals) res.locals.errorLogged = true;
  const route = routeLabel(req);

  if (prismaMapped) {
    httpLog.warn(`Database refused ${route}`, { id: reqId, status: prismaMapped.status, reply: prismaMapped.message }, err);
    res.status(prismaMapped.status).json({ error: prismaMapped.message, requestId: reqId });
    return;
  }

  const status = statusOf(err);
  const errorMessage = err instanceof Error ? err.message : 'Internal server error';
  if (status >= 500) httpLog.error(`Route failed: ${route}`, { id: reqId, status }, err);
  else httpLog.warn(`Route refused: ${route}`, { id: reqId, status }, err);

  if (!res.headersSent) {
    res.status(status).json({ error: status >= 500 ? 'Internal server error' : errorMessage, requestId: reqId, ...problemsOf(err) });
  }
}
