import { spawn } from 'child_process';
import type { ClientEntry } from './mcpServerContracts.js';
import { stopStdioChild } from './stdioShutdown.js';
import { shutdownStatus } from '../utils/shutdownProgress.js';

const PROBE_TIMEOUT_MS = 30_000;
const STDERR_TAIL = 600;
const activeProbes = new Set<() => void>();

export function stopLaunchProbes(): void {
  for (const cancel of activeProbes) cancel();
}

const INITIALIZE = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'studyts-connect-check', version: '1' } },
};

// Starts the launch an AI app is about to be given and waits for the server's answer to `initialize`, so StudyTs
// never writes an entry that cannot start. Rejects with the server's own error output when it fails.
export function probeLaunch(entry: ClientEntry, timeoutMs = PROBE_TIMEOUT_MS): Promise<void> {
  if (shutdownStatus().started) return Promise.reject(new Error('StudyTs is shutting down'));
  return new Promise((resolve, reject) => {
    const child = startLaunch(entry);
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      activeProbes.delete(cancel);
      void stopStdioChild(child).then(() => {
        if (err) reject(err);
        else resolve();
      });
    };
    const failure = (why: string) => {
      const tail = stderr.trim().slice(-STDERR_TAIL);
      return new Error(`The StudyTs MCP server did not start (${why})${tail ? `: ${tail}` : ''}`);
    };
    const timer = setTimeout(() => finish(failure('no answer')), timeoutMs);
    const cancel = () => finish(failure('StudyTs is shutting down'));
    activeProbes.add(cancel);
    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
      if (stdout.split('\n').some(answersInitialize)) finish();
    });
    child.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
    child.on('error', (err) => finish(failure(err.message)));
    child.on('exit', (code) => finish(failure(`exit code ${code}`)));
    child.stdin?.on('error', () => undefined);
    child.stdin?.write(`${JSON.stringify(INITIALIZE)}\n`);
  });
}

const quoteForCmd = (arg: string) => (/[\s"&|<>^]/.test(arg) ? `"${arg.split('"').join('\\"')}"` : arg);

// A dev checkout's launch is `npx tsx ...`; on Windows npx is a .cmd file, which only starts through a shell.
function startLaunch(entry: ClientEntry) {
  const options = { env: { ...process.env, ...entry.env }, stdio: ['pipe', 'pipe', 'pipe'] as ['pipe', 'pipe', 'pipe'], windowsHide: true };
  if (process.platform === 'win32' && !/\.exe$/i.test(entry.command)) {
    return spawn([entry.command, ...entry.args].map(quoteForCmd).join(' '), { ...options, shell: true });
  }
  return spawn(entry.command, entry.args, options);
}

function answersInitialize(line: string): boolean {
  try {
    const message = JSON.parse(line) as { id?: unknown; result?: { serverInfo?: unknown } };
    return message.id === 1 && Boolean(message.result?.serverInfo);
  } catch {
    return false;
  }
}
