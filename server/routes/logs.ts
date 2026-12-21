import { Request, Response, Router } from 'express';
import fs from 'fs';
import os from 'os';
import { readFile } from 'fs/promises';
import path from 'path';
import { log } from '../utils/log.js';
import { LOG_FILE_PREFIX, SIDE_LOGS } from '../logging/logConfig.js';
import { PACKAGE_ROOT } from '../runtime/appPaths.js';
import { mcpLinker } from '../mcp/linker.js';
import { redactText } from '../../src/core/shared/redact.js';
import { stampOf } from '../../src/core/shared/logFormat.js';

export const logsRouter = Router();

async function readSafeFile(filePath: string): Promise<string> {
  try {
    return await readFile(filePath, 'utf8');
  } catch {
    return '';
  }
}

function listRunLogs(logDir: string): string[] {
  try {
    return fs
      .readdirSync(logDir)
      .filter((name) => name.startsWith(LOG_FILE_PREFIX.run) && name.endsWith('.log'))
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

function resolveRunFile(logDir: string, requestedFile?: string): string {
  if (!requestedFile) {
    return path.join(logDir, `${LOG_FILE_PREFIX.run}${log.runId}.log`);
  }
  const cleanName = path.basename(requestedFile);
  if (!cleanName.startsWith(LOG_FILE_PREFIX.run) || !cleanName.endsWith('.log')) {
    return path.join(logDir, `${LOG_FILE_PREFIX.run}${log.runId}.log`);
  }
  return path.join(logDir, cleanName);
}

// Only the end of the one-file logs is sent: they hold many runs.
const SIDE_LOG_TAIL_BYTES = 256 * 1024;
const HEADER_LINE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\s/;

// The text from the first whole entry after `text` was cut to its last `bytes`.
function tailFrom(text: string, bytes: number): string {
  if (text.length <= bytes) return text;
  const cut = text.slice(-bytes);
  const lines = cut.split('\n');
  const first = lines.findIndex((l) => HEADER_LINE.test(l));
  return (first < 0 ? lines : lines.slice(first)).join('\n');
}

// The last `count` entries of a log (an entry is its header line and the indented lines under it).
export function lastEntries(text: string, count: number): string {
  const lines = text.split('\n');
  const starts: number[] = [];
  lines.forEach((l, i) => { if (HEADER_LINE.test(l) || l.startsWith('run: ')) starts.push(i); });
  if (starts.length <= count) return text.trim();
  return lines.slice(starts[starts.length - count]).join('\n').trim();
}

async function readSideLog(name: keyof typeof SIDE_LOGS): Promise<string> {
  return tailFrom(await readSafeFile(path.join(log.logDir, SIDE_LOGS[name])), SIDE_LOG_TAIL_BYTES);
}

logsRouter.get('/logs', async (req: Request, res: Response) => {
  const logDir = log.logDir;
  const targetRunFile = resolveRunFile(logDir, typeof req.query.run === 'string' ? req.query.run : undefined);
  const digestFile = path.join(logDir, `${LOG_FILE_PREFIX.digest}.log`);

  const [runLog, runtimeErrors, desktopLog, mcpLog] = await Promise.all([
    readSafeFile(targetRunFile),
    readSafeFile(digestFile),
    readSafeFile(path.join(logDir, SIDE_LOGS.desktop)),
    readSafeFile(path.join(logDir, SIDE_LOGS.mcp)),
  ]);

  res.json({
    runId: log.runId,
    activeFile: path.basename(targetRunFile),
    runLog,
    runtimeErrors,
    desktopLog,
    mcpLog,
    runs: listRunLogs(logDir),
  });
});

function appVersion(): string {
  try {
    return (JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8')) as { version?: string }).version ?? '?';
  } catch {
    return '?';
  }
}

// The user's home folder as ~, so a pasted report does not carry their account name.
function withoutHome(text: string): string {
  const home = os.homedir();
  return home ? text.split(home).join('~') : text;
}

function section(title: string, body: string): string {
  return `== ${title} ==\n${body.trim() || '(empty)'}\n`;
}

// One text a user can paste into a bug report: versions, this run, MCP state, recent errors and the end of each log.
// Secrets are masked and the home folder is shortened.
export async function buildDiagnostics(): Promise<string> {
  const logDir = log.logDir;
  const [runLog, digest, desktopLog, mcpLog] = await Promise.all([
    readSafeFile(path.join(logDir, `${LOG_FILE_PREFIX.run}${log.runId}.log`)),
    readSafeFile(path.join(logDir, `${LOG_FILE_PREFIX.digest}.log`)),
    readSideLog('desktop'),
    readSideLog('mcp'),
  ]);
  const mem = process.memoryUsage();
  const mcp = mcpLinker.getServers().map((s) => `${s.config.name} ${s.status}${s.errorMessage ? ` (${s.errorMessage})` : ''}`).join('; ');
  const head = [
    `StudyTs diagnostics, made ${stampOf(new Date().toISOString())} UTC`,
    `App:     ${appVersion()} ${process.env.STUDYTS_DESKTOP === '1' ? 'desktop' : 'web/dev'}, node ${process.version}${process.versions.electron ? `, electron ${process.versions.electron}` : ''}`,
    `System:  ${os.type()} ${os.release()} ${process.arch}, ${Math.round(os.totalmem() / 1024 ** 3)} GB RAM`,
    `Run:     ${log.runId}, up ${Math.round(process.uptime())} s, ${Math.round(mem.rss / 1024 / 1024)} MB`,
    `MCP:     ${mcp || 'none'}`,
    `Logs:    ${logDir}`,
    '',
  ].join('\n');
  const text = [
    head,
    section('Recent errors (newest last)', lastEntries(digest, 10)),
    section('This run (last 150 entries)', lastEntries(runLog, 150)),
    section('Desktop app (last 40 entries)', lastEntries(desktopLog, 40)),
    section('External MCP (last 40 entries)', lastEntries(mcpLog, 40)),
  ].join('\n');
  return redactText(withoutHome(text));
}

logsRouter.get('/logs/diagnostics', async (_req: Request, res: Response) => {
  res.type('text/plain').send(await buildDiagnostics());
});
