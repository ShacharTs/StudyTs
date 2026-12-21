import path from 'path';
import { DATA_ROOT } from '../runtime/appPaths.js';

export const LOG_LIMITS = {
  maxRunLogs: 10,
  maxRuntimeErrors: 10,
  maxCrashLogs: 20,
  // Past this a run log keeps only warnings and errors; past twice this it stops (one notice says so).
  maxRunLogBytes: 5 * 1024 * 1024,
  // Single-file logs (external MCP, desktop shell) roll over to `<name>.1.log` past this.
  maxSideLogBytes: 2 * 1024 * 1024,
  maxClientReportBytes: 32 * 1024,
  maxFieldChars: 4000,
  clientReportsPerMinute: 60,
} as const;

export const LOG_FILE_PREFIX = { run: 'run-', crash: 'crash-', digest: 'runtime-errors' } as const;

// Logs that are one file per install rather than one per run.
export const SIDE_LOGS = { mcp: 'mcp.log', desktop: 'desktop.log' } as const;
export type SideLog = keyof typeof SIDE_LOGS;

export function resolveLogDir(env: NodeJS.ProcessEnv = process.env, cwd: string = DATA_ROOT): string {
  return path.resolve(env.STUDYTS_LOG_DIR ?? path.join(cwd, '.logs'));
}

export function makeRunId(now: Date = new Date(), pid: number = process.pid): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace('T', '-').replace('.', '-').replace('Z', '');
  return `${stamp}-p${pid}`;
}
