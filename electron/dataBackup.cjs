'use strict';

// The StudyTs data backup: one .zip with the user's own work and a small manifest, nothing else.
// Written by the Windows uninstaller (uninstallHelper.cjs) and by Settings > Storage > Back up now (server),
// read by Settings > Storage > Restore. A restore is staged by the server and applied here, at the next start,
// before the database opens. Older backups may require the explicit migration command.

const fs = require('fs');
const path = require('path');
const { acquireDatabaseLease, databaseFile } = require('../prisma/databaseLease.cjs');

const BACKUP_MANIFEST = 'studyts-backup.json';
const BACKUP_KIND = 'studyts-data-backup';
const BACKUP_FORMAT_VERSION = 1;
// Top-level names in the data folder that hold the user's own work. Everything else there (Chromium storage,
// logs, the AI key vault, caches) stays out of a backup and is never touched by a restore.
const BACKUP_ENTRIES = ['data', 'exams', 'studyts.db', 'studyts.db-wal'];
// SQLite side files that belong to the database file being replaced; they move aside with it.
const DB_SIDE_FILES = ['studyts.db-shm', 'studyts.db-journal'];
const RESTORE_DIR = '.restore';
const PENDING_DIR = 'pending';
const READY_FILE = 'ready.json';
const SAFETY_PREFIX = 'before-restore-';
// Safety copies kept after a restore (the newest ones); older ones are removed.
const SAFETY_COPIES_KEPT = 2;
// Already compressed: stored as they are, which is as small and much faster.
const STORED = new Set(['.zip', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.mp4', '.mp3', '.webm', '.woff2', '.gz', '.pdf']);
// fflate writes no ZIP64 records, so one archive holds at most 4 GB.
const ZIP_LIMIT = 0xffffffff;
const CHUNK = 1024 * 1024;

function backupManifest({ appVersion, createdAt = new Date(), files = 0, bytes = 0 }) {
  return {
    app: 'StudyTs',
    kind: BACKUP_KIND,
    formatVersion: BACKUP_FORMAT_VERSION,
    appVersion: String(appVersion || ''),
    createdAt: createdAt.toISOString(),
    contents: 'Courses, lectures and files (data), exam banks (exams) and the database (studyts.db).',
    files,
    bytes,
  };
}

// True when a path inside the zip belongs in a backup.
function isBackupPath(rel) {
  const top = rel.split('/')[0];
  return BACKUP_ENTRIES.includes(top) && (top.startsWith('studyts.db') ? rel === top : true);
}

// Every backup file under the data folder `root`, those of one top-level folder together.
function listBackupFiles(root) {
  const files = [];
  const walk = (dir) => {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, item.name);
      const rel = path.relative(root, full).split(path.sep).join('/');
      if (!isBackupPath(rel)) continue;
      if (item.isDirectory()) walk(full);
      else if (item.isFile()) files.push({ full, rel, size: fs.statSync(full).size });
    }
  };
  walk(root);
  const group = (file) => (file.rel.includes('/') ? file.rel : `/${file.rel}`);
  return files.sort((a, b) => group(a).localeCompare(group(b)));
}

const waitDrain = (out) => (out.writableNeedDrain ? new Promise((resolve) => out.once('drain', resolve)) : Promise.resolve());

// Streams one file into the archive a megabyte at a time, so a large PDF or video never sits in memory whole.
async function addFile(zip, out, file, fflate) {
  const Entry = STORED.has(path.extname(file.rel).toLowerCase()) ? fflate.ZipPassThrough : fflate.ZipDeflate;
  // Favor backup speed. Store already compressed documents and media as-is.
  const entry = new Entry(file.rel, { level: 1 });
  const fd = fs.openSync(file.full, 'r');
  try {
    zip.add(entry);
    const buffer = Buffer.alloc(CHUNK);
    for (;;) {
      const read = fs.readSync(fd, buffer, 0, CHUNK, null);
      entry.push(new Uint8Array(buffer.subarray(0, read)), read === 0);
      if (read === 0) break;
      await waitDrain(out);
    }
  } finally {
    fs.closeSync(fd);
  }
}

// Writes the manifest, then each file ({ full, rel }), into `out` (a writable stream) and resolves once `out` has
// finished. `fflate` is passed in because the uninstaller loads it from the unpacked app.
async function writeBackupZip(files, out, manifest, { fflate, onFile = () => {} }) {
  const finished = new Promise((resolve, reject) => {
    out.on('error', reject);
    out.on('finish', resolve);
  });
  let failure = null;
  const zip = new fflate.Zip((err, chunk, final) => {
    if (err) failure = err;
    else out.write(chunk);
    if (err || final) out.end();
  });
  // The manifest goes first, so a restore knows what it is reading before the files arrive.
  const info = new fflate.ZipDeflate(BACKUP_MANIFEST, { level: 6 });
  zip.add(info);
  info.push(new TextEncoder().encode(`${JSON.stringify(manifest, null, 2)}\n`), true);
  for (const file of files) {
    onFile(file);
    await addFile(zip, out, file, fflate);
    if (failure) break;
  }
  if (!failure) zip.end();
  await finished;
  if (failure) throw failure;
}

const restorePaths = (home) => {
  const root = path.join(home, RESTORE_DIR);
  return { root, pending: path.join(root, PENDING_DIR), ready: path.join(root, PENDING_DIR, READY_FILE) };
};

function readPendingRestore(home) {
  const { ready } = restorePaths(home);
  try {
    return JSON.parse(fs.readFileSync(ready, 'utf8'));
  } catch {
    return null;
  }
}

function listSafetyCopies(home) {
  const { root } = restorePaths(home);
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root).filter((name) => name.startsWith(SAFETY_PREFIX)).sort().map((name) => path.join(root, name));
}

function pruneSafetyCopies(home, log) {
  const copies = listSafetyCopies(home);
  for (const old of copies.slice(0, Math.max(0, copies.length - SAFETY_COPIES_KEPT))) {
    try {
      fs.rmSync(old, { recursive: true, force: true });
    } catch (err) {
      log(`Could not remove the old safety copy ${old}: ${err.message}`);
    }
  }
}

const stamp = (now) => now.toISOString().replace(/[:.]/g, '-').slice(0, 19);

// Moves the current data into `safety` and the staged files into place. Undoes every move if one fails, so the
// data folder holds either the old data or the restored data, never a mix.
function swapIn(home, pending, safety) {
  const moved = [];
  const move = (from, to) => {
    fs.renameSync(from, to);
    moved.push([from, to]);
  };
  try {
    for (const name of [...BACKUP_ENTRIES, ...DB_SIDE_FILES]) {
      const current = path.join(home, name);
      if (fs.existsSync(current)) move(current, path.join(safety, name));
    }
    for (const name of fs.readdirSync(pending)) {
      if (BACKUP_ENTRIES.includes(name)) move(path.join(pending, name), path.join(home, name));
    }
  } catch (err) {
    for (const [from, to] of moved.reverse()) {
      try { fs.renameSync(to, from); } catch { /* best effort: the safety copy still holds the old data */ }
    }
    throw err;
  }
}

// Applies a restore staged by Settings: the current data moves to a safety copy, the backup takes its place.
function applyPendingRestore(home, { log = () => {}, now = new Date() } = {}) {
  const { root, pending } = restorePaths(home);
  if (!readPendingRestore(home)) return { applied: false };
  const file = databaseFile(`file:${path.join(home, 'studyts.db')}`);
  const lease = acquireDatabaseLease(file, 'maintenance');
  try {
    const manifest = readPendingRestore(home);
    if (!manifest) return { applied: false };
    const safety = path.join(root, `${SAFETY_PREFIX}${stamp(now)}`);
    fs.mkdirSync(safety, { recursive: true });
    try {
      swapIn(home, pending, safety);
    } catch (err) {
      log(`Restore failed, your data was not changed: ${err.message}`);
      return { applied: false, error: err.message };
    }
    fs.rmSync(pending, { recursive: true, force: true });
    pruneSafetyCopies(home, log);
    log(`Restored the backup from ${manifest.createdAt || 'an unknown date'}; the previous data is in ${safety}`);
    return { applied: true, safetyCopy: safety, manifest };
  } finally {
    lease.release();
  }
}

module.exports = {
  BACKUP_MANIFEST,
  BACKUP_KIND,
  BACKUP_FORMAT_VERSION,
  BACKUP_ENTRIES,
  RESTORE_DIR,
  PENDING_DIR,
  READY_FILE,
  ZIP_LIMIT,
  backupManifest,
  listBackupFiles,
  writeBackupZip,
  isBackupPath,
  restorePaths,
  readPendingRestore,
  listSafetyCopies,
  applyPendingRestore,
};
