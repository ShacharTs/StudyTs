import { redact } from '@core/shared/redact';
import { reportClientError, requestIdIn, serializeError } from './clientErrorReporter';

// The window's logger. In development every entry goes to the browser console as JSON; warnings and errors also
// go to the server's run log (once main.tsx turns that on), with their area, fields, stack, cause chain and the
// request id of a failed /api call, so Settings → Logs shows window and server entries side by side.

type Level = 'debug' | 'info' | 'warn' | 'error';
type Fields = Record<string, unknown>;

// Looked up on each call so tests can spy on console.
const WRITERS: Record<Level, (line: string) => void> = {
  error: (line) => console.error(line),
  warn: (line) => console.warn(line),
  debug: (line) => console.debug(line),
  info: (line) => console.log(line),
};

let forwarding = false;

// Called once by main.tsx; tests leave it off so no stray requests go out.
export function enableLogForwarding(on = true): void {
  forwarding = on;
}

function writeConsole(level: Level, area: string | undefined, msg: string, fields?: Fields, err?: unknown): void {
  const payload = {
    ts: new Date().toISOString(),
    level,
    ...(area ? { area } : {}),
    msg,
    ...(fields ? (redact(fields) as Fields) : {}),
    ...(err !== undefined ? { error: err instanceof Error ? err.message : String(err) } : {}),
  };
  WRITERS[level](JSON.stringify(payload));
  if (err instanceof Error && import.meta.env.DEV) WRITERS[level](err.stack ?? '');
}

function output(level: Level, area: string | undefined, msg: string, fields?: Fields, err?: unknown): void {
  if (level === 'error' || import.meta.env.DEV) writeConsole(level, area, msg, fields, err);
  if (!forwarding || (level !== 'warn' && level !== 'error')) return;
  const error = err !== undefined ? { error: serializeError(err), requestId: requestIdIn(err) } : {};
  reportClientError({ source: 'log', level, area, message: msg, fields, ...error });
}

export interface ClientLog {
  debug(msg: string, fields?: Fields): void;
  info(msg: string, fields?: Fields): void;
  warn(msg: string, fields?: Fields, err?: unknown): void;
  error(msg: string, fields?: Fields, err?: unknown): void;
}

// A logger whose entries carry `[area]` (exams, canvas, ai, settings, video...).
export function areaLog(area: string): ClientLog {
  return {
    debug: (msg, fields) => output('debug', area, msg, fields),
    info: (msg, fields) => output('info', area, msg, fields),
    warn: (msg, fields, err) => output('warn', area, msg, fields, err),
    error: (msg, fields, err) => output('error', area, msg, fields, err),
  };
}

export const log: ClientLog = {
  debug: (msg, fields) => output('debug', undefined, msg, fields),
  info: (msg, fields) => output('info', undefined, msg, fields),
  warn: (msg, fields, err) => output('warn', undefined, msg, fields, err),
  error: (msg, fields, err) => output('error', undefined, msg, fields, err),
};
