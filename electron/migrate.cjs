'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { parseEnv } = require('util');
const { resolveDatabaseUrl } = require('../prisma/databaseUrl.cjs');
const { acquireDatabaseLease, databaseFile } = require('../prisma/databaseLease.cjs');
const { stopServer } = require('./serverStop.cjs');

// Enough output to show why migration failed without flooding the error dialog. The head is kept too,
// because a Node crash prints its first line (the missing module's name) before a long stack.
const OUTPUT_HEAD_CHARS = 400;
const OUTPUT_TAIL_CHARS = 600;

function headAndTail(text) {
  const t = text.trim();
  if (t.length <= OUTPUT_HEAD_CHARS + OUTPUT_TAIL_CHARS) return t;
  return `${t.slice(0, OUTPUT_HEAD_CHARS)}\n...\n${t.slice(-OUTPUT_TAIL_CHARS)}`;
}

// The previous window's server may still be closing, or an AI app may have the MCP server open on the same database.
// SQLite then answers "database is locked" for a moment; waiting and trying again beats an error dialog.
const LOCK_RETRIES = 2;
const LOCK_RETRY_MS = 1500;

// The setup process that is running now, so quitting during startup can end it instead of leaving it behind.
let running = null;
let cancelled = false;

const isLocked = (message) => /database is locked|SQLITE_BUSY/i.test(message);

// Runs `prisma migrate deploy` once, with Electron's own Node, so the user needs no Node install.
function runOnce({ packageRoot, env, execPath, prismaCli, onSpawn }) {
  const schema = path.join(packageRoot, 'prisma', 'schema.prisma');
  return new Promise((resolve, reject) => {
    const child = spawn(execPath, [prismaCli, 'migrate', 'deploy', '--schema', schema], {
      cwd: packageRoot,
      env: process.versions.electron ? { ...env, ELECTRON_RUN_AS_NODE: '1' } : env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    running = child;
    if (typeof onSpawn === 'function') onSpawn(child);
    let output = '';
    const collect = (chunk) => { output += chunk.toString(); };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.once('error', reject);
    child.once('close', (code) => {
      running = null;
      if (code === 0) resolve();
      else reject(Object.assign(new Error(`Database setup failed (exit ${code}): ${headAndTail(output)}`), {
        locked: isLocked(output),
      }));
    });
  });
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Stops the database setup (and the Prisma engine it started) and stops further retries.
function cancelMigrations() {
  cancelled = true;
  return stopServer(running, { timeoutMs: 0 });
}

function stillLockedError(err) {
  return new Error(`${err.message}\n\nThe database is still in use. Close any other StudyTs window and any AI app (Claude Code, Codex) that is using StudyTs, then start StudyTs again.`);
}

function ensureDatabaseFile(file) {
  if (!file || !fs.existsSync(path.dirname(file))) return;
  try {
    fs.closeSync(fs.openSync(file, 'wx'));
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
  }
}

function databaseUrl(packageRoot, env) {
  const envFile = path.join(packageRoot, '.env');
  const fromFile = !env.DATABASE_URL && fs.existsSync(envFile) ? parseEnv(fs.readFileSync(envFile, 'utf8')).DATABASE_URL : undefined;
  return resolveDatabaseUrl(env.DATABASE_URL || fromFile, path.join(packageRoot, 'prisma'));
}

async function hasPendingMigrations(packageRoot, url, dbFile) {
  if (!dbFile || !fs.existsSync(dbFile)) return true;
  const dir = path.join(packageRoot, 'prisma', 'migrations');
  const migrations = fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory());

  // Read migration history without acquiring a migration lock or changing the database's journal mode.
  const { PrismaLibSql } = require('@prisma/adapter-libsql');
  const config = { url, timeout: 5000 };
  const db = new PrismaLibSql(config).createClient(config);
  try {
    const table = await db.execute("SELECT name FROM sqlite_schema WHERE type = 'table' AND name = '_prisma_migrations'");
    if (!table.rows.length) return true;
    const { rows } = await db.execute('SELECT migration_name, finished_at FROM _prisma_migrations WHERE rolled_back_at IS NULL');
    // Let Prisma diagnose failed migrations, even if every bundled migration already has a row.
    if (rows.some((row) => row.finished_at === null)) return true;
    const applied = new Set(rows.map((row) => row.migration_name));
    return migrations.some(({ name }) => !applied.has(name));
  } finally {
    db.close();
  }
}

// The check reads the database through a native client. Run in this process, that client can keep the file open after
// close(), and the Prisma schema engine then fails with "database is locked". A short-lived child process always
// releases every handle when it exits, so the check never overlaps the migration.
function unpackedSelf() {
  const unpacked = __filename.replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');
  return fs.existsSync(unpacked) ? unpacked : __filename;
}

function pendingInChild({ packageRoot, url, file, execPath, onSpawn }) {
  return new Promise((resolve, reject) => {
    const child = spawn(execPath, [unpackedSelf(), '--check-pending', packageRoot, url, file], {
      env: process.versions.electron ? { ...process.env, ELECTRON_RUN_AS_NODE: '1' } : process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    running = child;
    if (typeof onSpawn === 'function') onSpawn(child);
    let output = '';
    const collect = (chunk) => { output += chunk.toString(); };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.once('error', reject);
    child.once('close', (code) => {
      running = null;
      if (code === 0 && /\bpending\b/.test(output)) resolve(true);
      else if (code === 0 && /\bcurrent\b/.test(output)) resolve(false);
      else reject(Object.assign(new Error(`Database check failed (exit ${code}): ${headAndTail(output)}`), { locked: isLocked(output) }));
    });
  });
}

function checkCancelled() {
  if (cancelled) throw new Error('Database setup was cancelled because StudyTs is closing.');
}

async function retryLocked(migrate, retries, retryDelayMs) {
  for (let attempt = 0; ; attempt += 1) {
    checkCancelled();
    try {
      return await migrate();
    } catch (err) {
      checkCancelled();
      if (!err.locked && !isLocked(`${err.code} ${err.message}`)) throw err;
      if (attempt >= retries) throw stillLockedError(err);
      await wait(retryDelayMs);
    }
  }
}

async function runMigrations({
  packageRoot, env, dbFile, execPath = process.execPath, retries = LOCK_RETRIES, retryDelayMs = LOCK_RETRY_MS,
  prismaCli = path.join(packageRoot, 'node_modules', 'prisma', 'build', 'index.js'), onSpawn,
}) {
  cancelled = false;
  const file = databaseFile(dbFile ? `file:${dbFile}` : databaseUrl(packageRoot, env), path.join(packageRoot, 'prisma'));
  const url = `file:${file.replaceAll('\\', '/')}`;
  const lease = acquireDatabaseLease(file, 'maintenance');
  try {
    await retryLocked(async () => {
      const pending = await pendingInChild({ packageRoot, url, file, execPath, onSpawn });
      checkCancelled();
      if (!pending) return;
      // Windows Prisma's schema engine needs a file on first launch; never truncate an existing database.
      ensureDatabaseFile(file);
      await runOnce({ packageRoot, env: { ...env, DATABASE_URL: url }, execPath, prismaCli, onSpawn });
    }, retries, retryDelayMs);
  } finally {
    lease.release();
  }
}

// Read-only check used at startup: true when the database file is missing or has migrations that were not applied yet.
async function needsMigration({ packageRoot, env, dbFile, execPath = process.execPath, onSpawn }) {
  const file = databaseFile(dbFile ? `file:${dbFile}` : databaseUrl(packageRoot, env), path.join(packageRoot, 'prisma'));
  return pendingInChild({ packageRoot, url: `file:${file.replaceAll('\\', '/')}`, file, execPath, onSpawn });
}

module.exports = { runMigrations, cancelMigrations, needsMigration };

if (require.main === module && process.argv[2] === '--check-pending') {
  // Child mode: prints "pending" or "current" and exits, so its database handle is gone before the caller goes on.
  const [, , , packageRoot, url, file] = process.argv;
  hasPendingMigrations(packageRoot, url, file)
    .then((pending) => { process.stdout.write(pending ? 'pending\n' : 'current\n'); })
    .catch((err) => { console.error(err.message); process.exitCode = 2; });
} else if (require.main === module) {
  const home = process.argv[2];
  const env = home ? { ...process.env, DATABASE_URL: `file:${path.join(home, 'studyts.db')}` } : process.env;
  runMigrations({ packageRoot: path.join(__dirname, '..'), env }).catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
