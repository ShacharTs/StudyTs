/**
 * Settings > Storage > Back up now / Restore from backup. A backup is the .zip described in electron/dataBackup.cjs
 * (courses, exam banks, the database and a manifest). A restore is only staged here; the desktop app (or
 * `npx studyts`) swaps it in at its next start, before the database is opened.
 */
import fs from 'fs';
import path from 'path';
import type { Readable, Writable } from 'stream';
import * as fflate from 'fflate';
import type { PrismaClient } from '@prisma/client';
import backup from '../../electron/dataBackup.cjs';
import type { DataBackupManifest } from '../../electron/dataBackup.cjs';
import databaseUrl from '../../prisma/databaseUrl.cjs';
import { DATA_ROOT, PACKAGE_ROOT } from '../runtime/appPaths.js';

export type BackupErrorCode = 'not_backup' | 'course_archive' | 'unsupported_version' | 'unsafe_path' | 'too_large' | 'corrupt' | 'restore_unavailable';

export class BackupError extends Error {
  constructor(public code: BackupErrorCode, message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

const SQLITE_HEADER = 'SQLite format 3\0';
const MAX_ENTRIES = 200_000;
const MANIFEST_MAX_BYTES = 64 * 1024;
// The file a course export carries; a course archive is imported from the course list, not restored.
const COURSE_ARCHIVE_MANIFEST = 'manifest.json';

// The database file the server uses, from DATABASE_URL.
export function databaseFile(url: string | undefined = process.env.DATABASE_URL): string {
  const resolved = databaseUrl.resolveDatabaseUrl(url, path.join(PACKAGE_ROOT, 'prisma'));
  return path.resolve(resolved.slice('file:'.length));
}

const samePath = (a: string, b: string) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

// Only the launchers that apply a staged restore (the desktop app, `npx studyts`) set STUDYTS_HOME, and they keep
// the database inside it. A repo checkout keeps its database elsewhere, so it cannot restore.
export function canRestore(home: string = DATA_ROOT, env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.STUDYTS_HOME) && samePath(databaseFile(env.DATABASE_URL), path.join(home, 'studyts.db'));
}

export interface BackupStatus {
  canRestore: boolean;
  pending: DataBackupManifest | null;
  lastSafetyCopy: string | null;
  dataFolder: string;
}

export function backupStatus(home: string = DATA_ROOT): BackupStatus {
  const copies = backup.listSafetyCopies(home);
  return {
    canRestore: canRestore(home),
    pending: backup.readPendingRestore(home),
    lastSafetyCopy: copies.at(-1) ?? null,
    dataFolder: home,
  };
}

export function cancelPendingRestore(home: string = DATA_ROOT): void {
  fs.rmSync(backup.restorePaths(home).pending, { recursive: true, force: true });
}

export const backupFileName = (now = new Date()) => `StudyTs-backup-${now.toISOString().slice(0, 10)}.zip`;

const sqlString = (text: string) => `'${text.replaceAll("'", "''")}'`;

// Streams a backup into `out`. The database is copied with VACUUM INTO, so the copy is consistent even while
// the app is writing to it.
export async function writeDataBackup(prisma: PrismaClient, out: Writable, appVersion: string, home: string = DATA_ROOT): Promise<void> {
  const files = backup.listBackupFiles(home).filter((file) => !file.rel.startsWith('studyts.db'));
  const work = backup.restorePaths(home).root;
  fs.mkdirSync(work, { recursive: true });
  const dbCopy = path.join(work, `backup-${Date.now()}.db`);
  try {
    await prisma.$executeRawUnsafe(`VACUUM INTO ${sqlString(dbCopy)}`);
    files.push({ full: dbCopy, rel: 'studyts.db', size: fs.statSync(dbCopy).size });
    const bytes = files.reduce((sum, file) => sum + file.size, 0);
    if (bytes >= backup.ZIP_LIMIT) throw new BackupError('too_large', `Your data is larger than one zip file can hold (4 GB). Copy the folder ${home} by hand instead.`);
    await backup.writeBackupZip(files, out, backup.backupManifest({ appVersion, files: files.length, bytes }), { fflate });
  } finally {
    fs.rmSync(dbCopy, { force: true });
  }
}

// A path inside the zip that could write outside the folder it is unpacked into.
function unsafePath(name: string): boolean {
  return name.includes('\\') || name.startsWith('/') || /^[A-Za-z]:/.test(name) || name.split('/').some((part) => part === '..');
}

async function saveUpload(upload: Readable, file: string, limit: number): Promise<void> {
  const out = fs.createWriteStream(file);
  let size = 0;
  try {
    for await (const chunk of upload) {
      size += (chunk as Buffer).length;
      if (size > limit) throw new BackupError('too_large', 'The file is larger than a StudyTs backup can be (4 GB).');
      if (!out.write(chunk)) await new Promise<void>((resolve) => out.once('drain', () => resolve()));
    }
  } finally {
    await new Promise<void>((resolve) => out.end(() => resolve()));
  }
}

interface Unpacked {
  manifestText: string | null;
  courseArchive: boolean;
  files: number;
  bytes: number;
}

// Unpacks the backup entries of `zipFile` into `target`, a megabyte at a time. Everything outside the backup
// (Chromium storage and logs in a backup made by an older uninstaller) is skipped.
function unpack(zipFile: string, target: string): Unpacked {
  const result: Unpacked = { manifestText: null, courseArchive: false, files: 0, bytes: 0 };
  let failure: Error | null = null;
  let entries = 0;
  const unzip = new fflate.Unzip((entry) => {
    const name = entry.name;
    if (failure || name.endsWith('/')) return;
    if (++entries > MAX_ENTRIES) failure = new BackupError('too_large', 'The zip holds too many files.');
    else if (unsafePath(name)) failure = new BackupError('unsafe_path', `The zip holds an unsafe path: ${name}`);
    if (failure) return;
    if (name === COURSE_ARCHIVE_MANIFEST) result.courseArchive = true;
    if (name === backup.BACKUP_MANIFEST) {
      const parts: Uint8Array[] = [];
      let size = 0;
      entry.ondata = (err, chunk, final) => {
        if (err) failure = err;
        size += chunk.length;
        if (size <= MANIFEST_MAX_BYTES) parts.push(chunk);
        if (final) result.manifestText = Buffer.concat(parts).toString('utf8');
      };
      entry.start();
      return;
    }
    if (!backup.isBackupPath(name)) return;
    const file = path.join(target, ...name.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const fd = fs.openSync(file, 'w');
    entry.ondata = (err, chunk, final) => {
      if (err) failure = err;
      else fs.writeSync(fd, chunk);
      result.bytes += chunk.length;
      if (final || err) {
        fs.closeSync(fd);
        result.files += 1;
      }
    };
    entry.start();
  });
  unzip.register(fflate.UnzipInflate);
  const fd = fs.openSync(zipFile, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const buffer = Buffer.alloc(1024 * 1024);
    let position = 0;
    while (position < size && !failure) {
      const read = fs.readSync(fd, buffer, 0, buffer.length, position);
      if (read === 0) break;
      position += read;
      unzip.push(new Uint8Array(buffer.subarray(0, read)), position >= size);
    }
  } catch (err) {
    failure = err instanceof BackupError ? err : new BackupError('corrupt', 'The zip file is damaged or not a zip file.');
  } finally {
    fs.closeSync(fd);
  }
  if (failure) throw failure instanceof BackupError ? failure : new BackupError('corrupt', 'The zip file is damaged or not a zip file.');
  return result;
}

function hasSqliteHeader(file: string): boolean {
  if (!fs.existsSync(file)) return false;
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(SQLITE_HEADER.length);
    fs.readSync(fd, head, 0, head.length, 0);
    return head.toString('latin1') === SQLITE_HEADER;
  } finally {
    fs.closeSync(fd);
  }
}

// The manifest the staged restore is marked with. A zip with no manifest is a backup made by an older uninstaller
// (the whole data folder); it is accepted when it holds a database.
function checkedManifest(found: Unpacked): DataBackupManifest {
  if (!found.manifestText) return { ...backup.backupManifest({ appVersion: '', files: found.files, bytes: found.bytes }), createdAt: '', legacy: true };
  let manifest: Partial<DataBackupManifest>;
  try {
    manifest = JSON.parse(found.manifestText);
  } catch {
    throw new BackupError('not_backup', 'The backup manifest cannot be read.');
  }
  if (manifest.kind !== backup.BACKUP_KIND) throw new BackupError('not_backup', 'This zip is not a StudyTs backup.');
  if (typeof manifest.formatVersion !== 'number' || manifest.formatVersion > backup.BACKUP_FORMAT_VERSION) {
    throw new BackupError('unsupported_version', 'This backup was made by a newer StudyTs. Update StudyTs first.');
  }
  return { ...(manifest as DataBackupManifest), files: found.files, bytes: found.bytes };
}

// Checks the uploaded zip and stages it for the next start. The current data is not touched here.
export async function stageRestore(upload: Readable, home: string = DATA_ROOT): Promise<DataBackupManifest> {
  if (!canRestore(home)) throw new BackupError('restore_unavailable', 'Restore works in the installed StudyTs app.');
  const { root, pending, ready } = backup.restorePaths(home);
  fs.mkdirSync(root, { recursive: true });
  const zipFile = path.join(root, 'upload.zip');
  const unpacked = path.join(root, 'unpacking');
  fs.rmSync(unpacked, { recursive: true, force: true });
  try {
    await saveUpload(upload, zipFile, backup.ZIP_LIMIT);
    const found = unpack(zipFile, unpacked);
    if (!hasSqliteHeader(path.join(unpacked, 'studyts.db'))) {
      if (found.courseArchive) throw new BackupError('course_archive', 'This is a course export. Import it from the course list instead.');
      throw new BackupError('not_backup', 'This zip is not a StudyTs backup: it has no StudyTs database.');
    }
    const manifest = checkedManifest(found);
    fs.rmSync(pending, { recursive: true, force: true });
    fs.renameSync(unpacked, pending);
    fs.writeFileSync(ready, `${JSON.stringify(manifest, null, 2)}\n`);
    return manifest;
  } finally {
    fs.rmSync(zipFile, { force: true });
    fs.rmSync(unpacked, { recursive: true, force: true });
  }
}
