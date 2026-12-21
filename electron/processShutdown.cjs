'use strict';

const { spawn } = require('child_process');

const DEFAULT_GRACEFUL_MS = 5000;
const DEFAULT_SIGTERM_WAIT_MS = 500;
const DEFAULT_FORCE_WAIT_MS = 1500;

function safeKill(child, signal) {
  if (!child || typeof child.kill !== 'function') return;
  try {
    child.kill(signal);
  } catch {
    // Child already exited or channel closed.
  }
}

function forceKillTree(child, platform = process.platform, spawnImpl = spawn) {
  if (!child) return;
  if (platform !== 'win32' || !child.pid) {
    safeKill(child, 'SIGKILL');
    return;
  }
  try {
    const killer = spawnImpl('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore',
    });
    if (killer && typeof killer.once === 'function') {
      killer.once('error', () => safeKill(child, 'SIGKILL'));
      killer.once('exit', (code) => {
        if (code !== 0) safeKill(child, 'SIGKILL');
      });
    }
  } catch {
    safeKill(child, 'SIGKILL');
  }
}

function waitUntilEmpty(tracked, timeoutMs) {
  if (tracked.size === 0 || timeoutMs <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      for (const [child, handler] of listeners) {
        if (typeof child.removeListener === 'function') child.removeListener('exit', handler);
      }
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    const listeners = [];
    for (const child of tracked) {
      if (typeof child.once !== 'function') continue;
      const onExit = () => {
        if (tracked.size === 0) done();
      };
      listeners.push([child, onExit]);
      child.once('exit', onExit);
    }
  });
}

function stopGracefully(server, timeoutMs) {
  if (!server) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (typeof server.removeListener === 'function') server.removeListener('exit', finish);
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    if (typeof server.once === 'function') server.once('exit', finish);
    try {
      if (typeof server.postMessage === 'function') server.postMessage('shutdown');
      else finish();
    } catch {
      finish();
    }
  });
}

function createShutdownController({
  getServer = () => null,
  onBeforeShutdown = null,
  gracefulMs = DEFAULT_GRACEFUL_MS,
  sigtermWaitMs = DEFAULT_SIGTERM_WAIT_MS,
  forceWaitMs = DEFAULT_FORCE_WAIT_MS,
  platform = process.platform,
  spawnImpl = spawn,
} = {}) {
  const trackedChildren = new Set();
  let shutdownPromise = null;

  function trackChild(child) {
    if (!child) return child;
    if (child.exitCode !== null && child.exitCode !== undefined) return child;
    trackedChildren.add(child);
    const untrack = () => trackedChildren.delete(child);
    if (typeof child.once === 'function') {
      child.once('exit', untrack);
      child.once('error', untrack);
    }
    return child;
  }

  async function runShutdown() {
    if (typeof onBeforeShutdown === 'function') {
      try {
        await onBeforeShutdown();
      } catch {
        // Continue terminating tracked processes even if pre-shutdown hook fails.
      }
    }

    await stopGracefully(getServer(), gracefulMs);

    if (trackedChildren.size > 0) {
      for (const child of [...trackedChildren]) safeKill(child, 'SIGTERM');
      await waitUntilEmpty(trackedChildren, sigtermWaitMs);
    }

    if (trackedChildren.size > 0) {
      for (const child of [...trackedChildren]) forceKillTree(child, platform, spawnImpl);
      await waitUntilEmpty(trackedChildren, forceWaitMs);
    }
  }

  function shutdown() {
    shutdownPromise ??= runShutdown();
    return shutdownPromise;
  }

  return {
    trackedChildren,
    trackChild,
    shutdown,
    isShuttingDown: () => shutdownPromise !== null,
  };
}

module.exports = { createShutdownController, forceKillTree };
