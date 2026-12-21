// One readable log format for the server, the external MCP process, the desktop shell and errors sent by the window.
// An entry is a header line, then indented `key: value` lines, then the error with its cause chain and stack:
//
//   2026-12-10 13:50:01  ERROR  [mcp] Tool call failed
//       req: 3f2a91c0
//       tool: upsert_lecture
//       error: TypeError: Cannot read properties of undefined (reading 'id')  [code ERR_X] [E-1a2b3c]
//         at handler (server/mcp/...)
//       caused by: Error: ...
//
// src/core/parseLogEntries.ts reads it back for the Logs screen; keep the two in step.

import { redact, redactText } from './redact';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal';

export const LEVEL_LABEL: Record<LogLevel, string> = {
  debug: 'DEBUG',
  info: 'INFO ',
  warn: 'WARN ',
  error: 'ERROR',
  fatal: 'CRASH',
};

export interface LogRecord {
  // ISO time.
  ts: string;
  level: LogLevel;
  // Which part of the app wrote it: server, http, mcp, ai, exams, canvas, window, desktop, updater...
  area?: string;
  msg: string;
  // Request id that ties a window action, its server request and the MCP tools it ran together.
  reqId?: string;
  fields?: Record<string, unknown>;
  err?: unknown;
}

const MAX_CAUSES = 5;
const MAX_STACK_LINES = 12;
const MAX_VALUE_CHARS = 4000;

// The error code a reader can search for: errno/Node code, Prisma code, HTTP status of an API error.
export function errorCodeOf(err: unknown): string | undefined {
  if (typeof err !== 'object' || err === null) return undefined;
  const e = err as { code?: unknown; status?: unknown; statusCode?: unknown };
  if (typeof e.code === 'string' || typeof e.code === 'number') return String(e.code);
  const status = e.status ?? e.statusCode;
  return typeof status === 'number' ? `HTTP ${status}` : undefined;
}

// Short stable id of an error kind (name, message without numbers/ids, first stack frame), so repeats group together.
export function errorFingerprint(err: unknown): string {
  const e = err instanceof Error ? err : null;
  const message = (e ? e.message : String(err)).replace(/[0-9a-f]{8,}|\d+/gi, '#');
  const frame = firstFrame(e?.stack);
  return `E-${fnv1a(`${e?.name ?? 'value'}|${message}|${frame}`).toString(16).padStart(8, '0').slice(0, 6)}`;
}

// The first stack line without its line and column numbers, which change between builds.
function firstFrame(stack: string | undefined): string {
  return (stack ?? '').split('\n').find((l) => l.trim().startsWith('at '))?.trim().replace(/:\d+:\d+\)?$/, '') ?? '';
}

function fnv1a(text: string): number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

function stackLines(err: Error, indent: string): string[] {
  const lines = (err.stack ?? '').split('\n').filter((l) => l.trim().startsWith('at '));
  const shown = lines.slice(0, MAX_STACK_LINES).map((l) => `${indent}${l.trim()}`);
  if (lines.length > MAX_STACK_LINES) shown.push(`${indent}... ${lines.length - MAX_STACK_LINES} more`);
  return shown;
}

function headOf(err: unknown): string {
  if (!(err instanceof Error)) return typeof err === 'object' ? safeJson(err) : String(err);
  const code = errorCodeOf(err);
  return `${err.name}: ${err.message}${code ? `  [code ${code}]` : ''}`;
}

// `error:` line with code and fingerprint, its stack, then each `caused by:` with its own stack.
export function describeError(err: unknown, indent = '    '): string[] {
  const lines = [`${indent}error: ${headOf(err)}  [${errorFingerprint(err)}]`];
  let current: unknown = err;
  for (let depth = 0; depth <= MAX_CAUSES && current !== undefined; depth++) {
    if (depth > 0) lines.push(`${indent}caused by: ${headOf(current)}`);
    if (current instanceof Error) lines.push(...stackLines(current, `${indent}  `));
    current = current instanceof Error ? current.cause : undefined;
  }
  return lines.map(redactText);
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function formatValue(value: unknown): string {
  const text = typeof value === 'string' ? value : safeJson(value);
  const flat = text.replace(/\r?\n/g, '\\n');
  return flat.length > MAX_VALUE_CHARS ? `${flat.slice(0, MAX_VALUE_CHARS)}… (${flat.length} chars)` : flat;
}

// Fields with Error values moved out, so they print with their stack instead of `{}`.
function splitErrors(fields: Record<string, unknown>): { plain: Record<string, unknown>; errors: unknown[] } {
  const plain: Record<string, unknown> = {};
  const errors: unknown[] = [];
  for (const [key, value] of Object.entries(fields)) {
    if (value instanceof Error) errors.push(value);
    else if (value !== undefined) plain[key] = value;
  }
  return { plain, errors };
}

// `YYYY-MM-DD HH:MM:SS` of an ISO time (UTC, like the file names).
export function stampOf(ts: string): string {
  return ts.slice(0, 19).replace('T', ' ');
}

// The readable text of one entry (no trailing newline). Secrets are masked here, so no caller can forget it.
export function formatLogRecord(record: LogRecord): string {
  const area = record.area ? `[${record.area}] ` : '';
  const lines = [`${stampOf(record.ts)}  ${LEVEL_LABEL[record.level]}  ${area}${redactText(record.msg.replace(/\r?\n/g, ' '))}`];
  if (record.reqId) lines.push(`    req: ${record.reqId}`);
  const { plain, errors } = splitErrors(record.fields ?? {});
  for (const [key, value] of Object.entries(redact(plain) as Record<string, unknown>)) {
    lines.push(`    ${key}: ${formatValue(value)}`);
  }
  const all = record.err !== undefined ? [record.err, ...errors] : errors;
  for (const err of all) lines.push(...describeError(err));
  return lines.join('\n');
}
