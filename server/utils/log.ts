import fs from 'fs';
import path from 'path';
import { AsyncLocalStorage } from 'node:async_hooks';

import { formatLogRecord, stampOf, type LogLevel } from '../../src/core/shared/logFormat.js';
import { LOG_FILE_PREFIX, LOG_LIMITS, SIDE_LOGS, makeRunId, resolveLogDir, type SideLog } from '../logging/logConfig.js';
import { pruneOldestFiles, rollOverIfLarger } from '../logging/rotation.js';
import { appendSerial, appendSync, flushWrites, onWriteFailure } from '../logging/serialWriter.js';
import { recordRuntimeError } from '../logging/runtimeErrorDigest.js';
import { errorMessage } from '../../src/core/shared/valueHelpers.js';

// The server's one logger. Every entry goes to the run log (.logs/run-<id>.log) in the format of
// src/core/shared/logFormat.ts; errors also go to the terminal and to .logs/runtime-errors.log.
// The external MCP process writes to .logs/mcp.log instead (writeToSideLog), and never to stdout.

const LOG_DIR = resolveLogDir();
const CRASH_DIR = path.join(LOG_DIR, 'crashes');
const RUN_ID = makeRunId();
const RUN_LOG = path.join(LOG_DIR, `${LOG_FILE_PREFIX.run}${RUN_ID}.log`);

type Fields = Record<string, unknown>;

interface Target {
  file: string;
  // stdout is the MCP protocol channel in the external MCP process, so it must stay clean there.
  stdoutAllowed: boolean;
  side: boolean;
}

let target: Target = { file: RUN_LOG, stdoutAllowed: true, side: false };
let started = false;
let bytesWritten = 0;
let lowLevelsStopped = false;
let stopped = false;

function reportFailure(what: string, detail: string): void {
  process.stderr.write(`[logging] ${what}: ${detail}\n`);
}

function start(): void {
  if (started) return;
  started = true;
  try {
    fs.mkdirSync(CRASH_DIR, { recursive: true });
  } catch (err) {
    reportFailure('log directory unavailable, file logging disabled', errorMessage(err));
    return;
  }
  if (target.side) {
    rollOverIfLarger(target.file, LOG_LIMITS.maxSideLogBytes);
    return;
  }
  const run = pruneOldestFiles(LOG_DIR, LOG_FILE_PREFIX.run, LOG_LIMITS.maxRunLogs - 1);
  for (const f of run.failed) reportFailure(`could not delete old log ${f.name}`, f.reason);
}

onWriteFailure((file, err) => reportFailure(`could not write ${path.basename(file)}`, errorMessage(err)));

// Request context: the request id follows every await of a request, so MCP tools and AI calls it runs log the same id.
const requestContext = new AsyncLocalStorage<{ reqId: string }>();

export function withRequestId<T>(reqId: string, fn: () => T): T {
  return requestContext.run({ reqId }, fn);
}

export function currentRequestId(): string | undefined {
  return requestContext.getStore()?.reqId;
}

const isError = (level: LogLevel) => level === 'error' || level === 'fatal';

// Keeps a runaway loop from filling the disk: past the cap only warnings and errors, past twice the cap nothing more
// this run (one notice says so).
function allowedBySize(level: LogLevel, size: number): boolean {
  if (target.side || stopped) return !stopped;
  const cap = LOG_LIMITS.maxRunLogBytes;
  const low = level === 'debug' || level === 'info';
  if (low && lowLevelsStopped) return false;
  if (bytesWritten + size <= cap) return true;
  if (low) {
    lowLevelsStopped = true;
    return false;
  }
  if (bytesWritten + size <= cap * 2) return true;
  stopped = true;
  void appendSerial(target.file, `${stampOf(new Date().toISOString())}  WARN   [logging] Run log is full; nothing more is written to it this run\n`);
  return false;
}

function writeConsole(level: LogLevel, text: string): void {
  const verbose = process.env.STUDYTS_VERBOSE_LOGS === '1';
  if (!isError(level) && !verbose) return;
  if (!target.stdoutAllowed || isError(level)) console.error(text);
  else if (level === 'warn') console.warn(text);
  else console.log(text);
}

function requestIdFor(id: unknown): string | undefined {
  return typeof id === 'string' ? id || undefined : currentRequestId();
}

function output(level: LogLevel, area: string | undefined, msg: string, fields?: Fields, err?: unknown): void {
  start();
  const { id, ...rest } = fields ?? {};
  // An `id` field names the request explicitly (a window report about an earlier request); else the current request.
  // '' means "no request": a window error that came from no /api call.
  const reqId = requestIdFor(id);
  const text = formatLogRecord({ ts: new Date().toISOString(), level, area, msg, reqId, fields: rest, err });
  writeConsole(level, text);
  const line = text + '\n';
  if (!allowedBySize(level, line.length)) return;
  bytesWritten += line.length;
  void appendSerial(target.file, line);
  if (isError(level) && !target.side) void recordRuntimeError({ logDir: LOG_DIR, runId: RUN_ID, block: text });
}

export interface ScopedLog {
  debug(msg: string, fields?: Fields): void;
  info(msg: string, fields?: Fields): void;
  warn(msg: string, fields?: Fields, err?: unknown): void;
  error(msg: string, fields?: Fields, err?: unknown): void;
}

// A logger whose entries carry `[area]`. The old `[Area] message` prefix in the text is read the same way.
export function scopedLog(area: string): ScopedLog {
  return {
    debug: (msg, fields) => output('debug', area, msg, fields),
    info: (msg, fields) => output('info', area, msg, fields),
    warn: (msg, fields, err) => output('warn', area, msg, fields, err),
    error: (msg, fields, err) => output('error', area, msg, fields, err),
  };
}

// Sends this process's entries to a one-file log (.logs/mcp.log) instead of a run log, with no stdout output.
export function writeToSideLog(name: SideLog): void {
  target = { file: path.join(LOG_DIR, SIDE_LOGS[name]), stdoutAllowed: false, side: true };
}

let crashSeq = 0;

function formatCrashReport(crashId: string, origin: string, error: unknown): string {
  const rssMb = Math.round(process.memoryUsage().rss / 1024 / 1024);
  const body = formatLogRecord({ ts: new Date().toISOString(), level: 'fatal', area: 'crash', msg: origin, reqId: currentRequestId(), err: error });
  return [
    `CRASH REPORT ${crashId}`,
    `When:    ${stampOf(new Date().toISOString())}`,
    `Where:   ${origin}`,
    `What:    ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`,
    `Process: pid ${process.pid}, up ${Math.round(process.uptime())}s, ${rssMb} MB, node ${process.version} ${process.platform}`,
    `Run:     ${RUN_ID}`,
    '',
    body,
    '',
  ].join('\n');
}

function writeCrashReport(error: unknown, origin: string): string {
  start();
  const crashId = `${LOG_FILE_PREFIX.crash}${Date.now()}-${String(crashSeq++).padStart(6, '0')}`;
  const crashFile = path.join(CRASH_DIR, `${crashId}.txt`);
  try {
    appendSync(crashFile, formatCrashReport(crashId, origin, error));
    const result = pruneOldestFiles(CRASH_DIR, LOG_FILE_PREFIX.crash, LOG_LIMITS.maxCrashLogs);
    for (const f of result.failed) reportFailure(`could not delete old crash ${f.name}`, f.reason);
    output('fatal', 'crash', `Process crash recorded in ${path.basename(crashFile)}`, { crashId, origin }, error);
  } catch (err) {
    reportFailure(`failed to write crash report ${path.basename(crashFile)}`, errorMessage(err));
    output('fatal', 'crash', `Failed to write crash report for ${origin}`, { crashId }, error);
  }
  return crashFile;
}

let handlersInstalled = false;
let shutdownHook: (() => Promise<void>) | null = null;

function handleUncaught(err: Error, origin: string): void {
  const reportPath = writeCrashReport(err, `uncaughtException: ${origin}`);
  process.stderr.write(`[FATAL CRASH] Uncaught exception logged to ${reportPath}\n`);
  if (process.env.EXIT_ON_UNCAUGHT !== '1') return;
  void (shutdownHook ? shutdownHook() : Promise.resolve())
    .catch(() => undefined)
    .finally(() => process.exit(1));
}

function setupProcessCrashHandlers(): void {
  if (handlersInstalled) return;
  handlersInstalled = true;
  process.on('uncaughtException', handleUncaught);
  process.on('unhandledRejection', (reason) => {
    writeCrashReport(reason, 'unhandledRejection');
  });
}

export const log = {
  runId: RUN_ID,
  logDir: LOG_DIR,
  debug: (msg: string, fields?: Fields) => output('debug', undefined, msg, fields),
  info: (msg: string, fields?: Fields) => output('info', undefined, msg, fields),
  warn: (msg: string, fields?: Fields, err?: unknown) => output('warn', undefined, msg, fields, err),
  error: (msg: string, fields?: Fields, err?: unknown) => output('error', undefined, msg, fields, err),
  fatal: (msg: string, fields?: Fields, err?: unknown) => output('fatal', undefined, msg, fields, err),
  crash: (err: unknown, origin: string = 'runtime') => writeCrashReport(err, origin),
  // Waits for queued writes, so entries written just before process.exit are not lost.
  flush: () => flushWrites(),
  initCrashHandlers: () => setupProcessCrashHandlers(),
  setShutdownHook: (fn: () => Promise<void>) => {
    shutdownHook = fn;
  },
};
