import { spawn, type ChildProcess } from 'child_process';
import { scopedLog } from '../utils/log.js';

const mcpLog = scopedLog('mcp');
const STDIN_GRACE_MS = 2500;
const FORCE_WAIT_MS = 1000;
const stopping = new Map<ChildProcess, Promise<void>>();

function forceStop(child: ChildProcess): void {
  function killChild() {
    if (child.exitCode !== null || child.signalCode !== null) return;
    try {
      child.kill('SIGKILL');
    } catch (err) {
      mcpLog.warn('Could not stop MCP subprocess', { pid: child.pid }, err);
    }
  }

  if (process.platform !== 'win32' || !child.pid) {
    killChild();
    return;
  }
  try {
    const task = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    task.once('error', killChild);
    task.once('exit', (code) => { if (code !== 0) killChild(); });
  } catch {
    killChild();
  }
}

export function stopStdioChild(child: ChildProcess): Promise<void> {
  const pending = stopping.get(child);
  if (pending) return pending;
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return Promise.resolve();

  const stopped = new Promise<void>((resolve) => {
    const grace = setTimeout(() => forceStop(child), STDIN_GRACE_MS);
    const deadline = setTimeout(() => {
      mcpLog.warn('Timed out waiting for MCP subprocess to exit', { pid: child.pid });
      finish();
    }, STDIN_GRACE_MS + FORCE_WAIT_MS);
    function finish() {
      clearTimeout(grace);
      clearTimeout(deadline);
      child.off('close', finish);
      resolve();
    }
    child.once('close', finish);
    child.stdin?.once('error', () => undefined);
    child.stdin?.end();
  }).finally(() => { stopping.delete(child); });
  stopping.set(child, stopped);
  return stopped;
}

export async function waitForStdioShutdowns(): Promise<void> {
  await Promise.all(stopping.values());
}
