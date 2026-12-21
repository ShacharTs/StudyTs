import { ATTACHMENT_SOURCE_RULE } from '../../../src/core/shared/attachmentReading.js';
import { pathToFileURL } from 'url';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import databaseLease from '../../../prisma/databaseLease.cjs';
import { PACKAGE_ROOT } from '../../runtime/appPaths.js';
import { BaseMcpServer } from './BaseMcpServer.js';
import { log, writeToSideLog } from '../../utils/log.js';
import { STUDYTS_TOOLS } from './studyTsHandlers.js';

export { STUDYTS_TOOLS };

export class StudyTsServer extends BaseMcpServer {
  protected readonly serverName = 'StudyTs-MCP';
  protected readonly serverVersion = '1.0.0';
  protected readonly tools = STUDYTS_TOOLS;
  protected override readonly instructions = [
    ATTACHMENT_SOURCE_RULE,
    'Intent routing: route notes, summaries, study guides, written presentations/decks, and documents to upsert_lecture (Word-like pages[].body TipTap doc with inline single-backslash $...$ LaTeX) even if the user does not say "canvas". Route video or step-by-step animated explanations to upsert_animated_lecture.',
    'Canvas structure: never embed raw image tags inside TipTap pages[].body; put non-overlapping diagrams, shapes, connectors, images, and optional text boxes in pages[].blocks.',
    'Diagrams: always use native vector blocks in pages[].blocks (`shape`, `connector`, `graph`, `automata`) for basic shapes, circles, boxes, connectors, and standard diagrams — never Python/PIL PNGs by default. Only fall back to `kind: "image"` if native block validation or rendering actually fails.',
    'Files: chat attachments alone do not expose a disk path. When a file lacks a disk path, explicitly give the user both options: (a) add/manage it manually in the course/week/lesson UI, or (b) provide a local folder/file path on disk so `import_course_file` can automatically copy/move it into `<DATA_ROOT>/data/<courseId>/assets/<topicId>/` and attach it to the target week/lesson.',
  ].join('\n');

  private readonly file = databaseLease.databaseFile(process.env.DATABASE_URL, path.join(PACKAGE_ROOT, 'prisma'));
  constructor() {
    super();
    databaseLease.acquireDatabaseLease(this.file, 'mcp');
  }

  protected async handleToolCall(name: string, args: Record<string, unknown>): Promise<unknown> {
    return callMcpBroker(this.file, name, args);
  }
}

async function callMcpBroker(file: string, name: string, args: Record<string, unknown>): Promise<unknown> {
  const unavailable = () => new Error('The StudyTs database broker is unavailable. Start StudyTs and retry.');
  const owner = databaseLease.findDatabaseOwner(file);
  if (!owner) throw unavailable();

  let res: Response;
  try {
    const { port, token } = JSON.parse(readFileSync(owner.marker, 'utf8'));
    if (!Number.isInteger(port) || port < 1 || port > 65535 || !/^[a-f0-9]{64}$/.test(token)) throw unavailable();
    res = await fetch(`http://127.0.0.1:${port}/tool`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, args }),
      redirect: 'error',
      signal: AbortSignal.timeout(60_000),
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'TimeoutError') {
      throw new Error('The StudyTs tool timed out. Check whether it completed before retrying a write.', { cause: err });
    }
    throw unavailable();
  }
  const result = await res.json().catch(() => null);
  if (!res.ok) throw new Error(result?.error ?? `StudyTs broker returned HTTP ${res.status}.`);
  return result?.output;
}

// Starts the stdio server. Used by the direct launch below and by `StudyTs --mcp` (electron/mcpEntry.cjs), which
// imports this bundle and so is never the main script.
export function startStudyTsServer(): void {
  writeToSideLog('mcp');
  // A crash is written to .logs/crashes, then the process still exits as it did before.
  process.env.EXIT_ON_UNCAUGHT ??= '1';
  log.initCrashHandlers();
  const server = new StudyTsServer();
  const stop = () => { void server.stop(); };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  process.stdout.once('error', stop);
  server.start();
}

// Auto-start if executed directly. process.argv[1] is a plain OS path
// (backslashes on Windows); pathToFileURL normalizes it to match
// import.meta.url's file:// form on every platform.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startStudyTsServer();
}
