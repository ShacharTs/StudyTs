'use strict';

const { spawn } = require('child_process');

// How long the server gets to close its MCP helper and the database before it is ended by force.
const GRACEFUL_STOP_MS = 10000;
// After a forced end, how long to wait for the exit before giving up so quitting can never hang.
const FORCE_WAIT_MS = 2000;

// taskkill /T ends the whole tree, including the MCP helper the server started; a plain kill would orphan it,
// and an orphan keeps the database file open and the install folder locked.
function killTree(child, platform = process.platform, spawnImpl = spawn) {
  if (platform !== 'win32' || !child.pid) return child.kill();
  const task = spawnImpl('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  task.once('error', () => child.kill());
  task.once('exit', (code) => { if (code !== 0 && child.pid) child.kill(); });
}

/**
 * Asks the server process to stop itself and waits for it to exit. Only after `timeoutMs`, or if it cannot be asked,
 * is it ended by force. Resolves with how it ended: 'none' (nothing running), 'exit' or 'forced'.
 */
function stopServer(child, { timeoutMs = GRACEFUL_STOP_MS, forceWaitMs = FORCE_WAIT_MS, kill = killTree } = {}) {
  if (!child) return Promise.resolve('none');
  return new Promise((resolve) => {
    let forced = false;
    const force = () => {
      if (forced) return;
      forced = true;
      kill(child);
    };
    const timers = [setTimeout(force, timeoutMs), setTimeout(() => finish(), timeoutMs + forceWaitMs)];
    function finish() {
      timers.forEach(clearTimeout);
      child.removeListener('exit', finish);
      resolve(forced ? 'forced' : 'exit');
    }
    child.once('exit', finish);
    try {
      child.postMessage('shutdown');
    } catch {
      // The channel to the server is already gone, so there is nobody to ask: end it now.
      force();
    }
  });
}

module.exports = { stopServer, killTree };
