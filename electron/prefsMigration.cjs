'use strict';

// One-time copy of the window's localStorage from the old http://127.0.0.1:<port> origins into app://studyts.
// Storage is kept per origin, so without this the move to app:// would reset theme, language, AI base URL and the
// other saved preferences once. No socket is opened: http and app are answered in main with a blank page while
// a hidden window reads each old origin and writes the merged values into the new one.

const fs = require('fs');
const path = require('path');

const MARKER_FILE = 'origin-storage-migrated.json';
// The ports the TCP desktop build tried, in order (electron/port.cjs). 7301 comes first, so its values win.
const LEGACY_ORIGINS = Array.from({ length: 10 }, (_, i) => `http://127.0.0.1:${7301 + i}`);
const TIMEOUT_MS = 10_000;
const BLANK_PAGE = '<!doctype html><title>StudyTs</title>';
const READ_SCRIPT = 'JSON.stringify(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)]))';

// Earlier origins win: a key is taken from the first origin that has it.
function mergeOriginEntries(entryLists) {
  const merged = new Map();
  for (const entries of entryLists) {
    for (const [key, value] of entries) {
      if (typeof key === 'string' && typeof value === 'string' && !merged.has(key)) merged.set(key, value);
    }
  }
  return [...merged];
}

// Writes only keys the new origin does not have yet, so a value already chosen under app:// is kept.
function writeScript(entries) {
  return `(() => { let n = 0; for (const [k, v] of ${JSON.stringify(entries)}) {
    if (localStorage.getItem(k) === null) { localStorage.setItem(k, v); n += 1; } } return n; })()`;
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Timed out after ${ms} ms`)), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Copies the old origins' localStorage into the target origin once. The marker file makes later launches a no-op;
 * it is written only after a run that finished, so a failed attempt is tried again on the next launch.
 * `access` is `{ read(origin) → entries, write(entries) → written count, close() }` (see createWindowStorageAccess).
 * @returns {Promise<{ status: 'done' | 'skipped' | 'nothing' | 'failed', copied?: number }>}
 */
async function migrateOriginStorage({ userDataDir, openAccess, origins = LEGACY_ORIGINS, log, timeoutMs = TIMEOUT_MS }) {
  const marker = path.join(userDataDir, MARKER_FILE);
  if (fs.existsSync(marker)) return { status: 'skipped' };
  const markDone = (details) => fs.writeFileSync(marker, JSON.stringify({ migratedAt: new Date().toISOString(), ...details }));
  // No storage folder means no page has ever saved anything, so there is nothing to read.
  if (!fs.existsSync(path.join(userDataDir, 'Local Storage'))) {
    markDone({ copied: 0 });
    return { status: 'nothing' };
  }
  let access = null;
  try {
    const work = (async () => {
      access = await openAccess();
      const lists = [];
      for (const origin of origins) lists.push(await access.read(origin));
      const merged = mergeOriginEntries(lists);
      const copied = merged.length ? await access.write(merged) : 0;
      return { copied, from: origins.filter((_, i) => lists[i].length) };
    })();
    // After a timeout the window is closed under it; that late rejection is expected, not an error to report.
    work.catch(() => {});
    const result = await withTimeout(work, timeoutMs);
    markDone(result);
    log?.info('Saved preferences moved to the app:// window', result);
    return { status: 'done', copied: result.copied };
  } catch (err) {
    log?.warn('Could not move saved preferences to the app:// window; trying again next launch', undefined, err);
    return { status: 'failed' };
  } finally {
    if (access) await access.close();
  }
}

/**
 * Reads and writes localStorage through a hidden window. While it is open, http and the app scheme are answered
 * with a blank page in main, so no request reaches the network or the server.
 */
async function createWindowStorageAccess({ BrowserWindow, protocol, session, appScheme, appOrigin }) {
  const blank = () => new Response(BLANK_PAGE, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  protocol.handle('http', blank);
  protocol.handle(appScheme, blank);
  const win = new BrowserWindow({
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, session },
  });
  const run = async (origin, script) => {
    await win.loadURL(`${origin}/`);
    return win.webContents.executeJavaScript(script);
  };
  return {
    read: async (origin) => JSON.parse(await run(origin, READ_SCRIPT)),
    write: async (entries) => {
      const written = await run(appOrigin, writeScript(entries));
      await session.flushStorageData();
      return written;
    },
    close: async () => {
      if (!win.isDestroyed()) win.destroy();
      protocol.unhandle('http');
      protocol.unhandle(appScheme);
    },
  };
}

module.exports = { LEGACY_ORIGINS, MARKER_FILE, createWindowStorageAccess, mergeOriginEntries, migrateOriginStorage, writeScript };
