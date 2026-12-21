'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const {
  acquireLock,
  writeJournal,
  readJournal,
  clearJournal,
  backupUserData,
  verifyBackup,
  pruneBackups,
  USER_DATA_INCLUDE,
} = require('./updateJournal.cjs');
const { isGitClone, updateViaGit, rollbackGit } = require('./gitStrategy.cjs');
const {
  downloadZip,
  extractZip,
  findExtractedRoot,
  applyStagedTree,
  restoreCode,
} = require('./zipStrategy.cjs');
const { writeFileAtomic } = require('../writeFileAtomic.cjs');
const { acquireDatabaseLease, databaseFile } = require('../../prisma/databaseLease.cjs');

// Enough of the command's output to show why it failed without flooding the update notice.
const RUN_OUTPUT_TAIL_CHARS = 600;

// execFileSync's own message is just "Command failed: ..."; the useful part is what the command printed.
function summarizeRunFailure(cmd, args, err) {
  const output = [err.stderr, err.stdout]
    .map((stream) => (stream ? String(stream).trim() : ''))
    .filter(Boolean)
    .join('\n');
  const exit = err.status != null ? ` (exit ${err.status})` : '';
  const detail = output ? output.slice(-RUN_OUTPUT_TAIL_CHARS) : err.message;
  return `${cmd} ${args.join(' ')} failed${exit}: ${detail}`;
}

function defaultRun(cmd, args, cwd) {
  const isWin = process.platform === 'win32';
  const effectiveCmd = isWin && (cmd === 'npm' || cmd === 'npx') ? `${cmd}.cmd` : cmd;
  try {
    return execFileSync(effectiveCmd, args, {
      cwd,
      encoding: 'utf8',
      shell: isWin,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    throw new Error(summarizeRunFailure(cmd, args, err), { cause: err });
  }
}

function hashFile(file) {
  if (!fs.existsSync(file)) return '';
  const content = fs.readFileSync(file);
  return crypto.createHash('sha256').update(content).digest('hex');
}

function isPidAlive(pid) {
  if (!pid || typeof pid !== 'number') return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function checkPidFile(root, pidChecker = isPidAlive) {
  const pidFile = path.join(root, '.studyts.pid');
  if (!fs.existsSync(pidFile)) return;

  const raw = fs.readFileSync(pidFile, 'utf8').trim();
  const pid = Number(raw);
  if (pid && pidChecker(pid)) {
    throw new Error('StudyTS is running; stop it first');
  }
}

function withDatabaseOffline(root, work) {
  // This is the checkout database included by the update journal.
  const db = databaseFile(`file:${path.join(root, 'prisma', 'studyts.db')}`);
  const lease = acquireDatabaseLease(db, 'maintenance');
  try {
    return work();
  } finally {
    lease.release();
  }
}

function restoreDatabaseIfChanged(root, backupDir) {
  const dbRel = 'prisma/studyts.db';
  const dbCurrent = path.join(root, dbRel);
  const dbBackup = path.join(backupDir, dbRel);

  if (fs.existsSync(dbBackup)) {
    const currentHash = hashFile(dbCurrent);
    const backupHash = hashFile(dbBackup);
    if (currentHash !== backupHash) {
      fs.copyFileSync(dbBackup, dbCurrent);
    }
  }
}

// Version in package.json, or 1.0.0 when it is missing or unreadable.
function readFromVersion(root) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version || '1.0.0';
  } catch {
    return '1.0.0';
  }
}

// 'git' only for a clone and when zip was not asked for; everything else updates from the release archive.
function pickStrategy(root, strategy) {
  return strategy !== 'zip' && isGitClone(root) ? 'git' : 'zip';
}

// Paths, versions and the journal entry for one update attempt.
function planUpdate({ root, config, latest, strategy, now }) {
  const stateDir = path.join(root, config.stateDirName || '.update');
  const fromVersion = readFromVersion(root);
  const toVersion = latest?.version || latest?.tag || 'unknown';
  const effectiveStrategy = pickStrategy(root, strategy);
  const backupDirName = `${new Date(now).toISOString().replace(/[:.]/g, '')}-${fromVersion}-to-${toVersion}`;
  const backupsRoot = path.join(stateDir, 'backups');
  const backupDir = path.join(backupsRoot, backupDirName);
  const journal = {
    id: `upd-${now}`,
    state: 'started',
    strategy: effectiveStrategy,
    from: fromVersion,
    to: toVersion,
    backupDir,
  };
  return { root, config, latest, stateDir, fromVersion, toVersion, effectiveStrategy, backupsRoot, backupDir, journal };
}

// Fast-forwards the clone to the release tag and records where it started.
function applyViaGit(plan, deps) {
  const { root, config, latest, journal } = plan;
  const gitResult = updateViaGit({
    root,
    config,
    target: { tag: latest?.tag },
    git: deps.git,
    allowLocalOrigin: deps.allowLocalOrigin,
  });
  journal.gitHeadBefore = gitResult.headBefore;
  journal.changedFiles = gitResult.changedFiles;
}

// Downloads the release archive, unpacks it into staged/ and copies it over the install.
async function applyViaZip(plan, deps) {
  const { root, config, latest, stateDir, toVersion, backupDir, journal } = plan;
  const stagedRoot = path.join(stateDir, 'staged');
  if (fs.existsSync(stagedRoot)) fs.rmSync(stagedRoot, { recursive: true, force: true });
  fs.mkdirSync(stagedRoot, { recursive: true });

  if (!latest?.zipUrl) {
    throw new Error(`Release ${toVersion} has no source archive to download; publish it as a GitHub Release first`);
  }

  const zipFile = path.join(stateDir, 'download.zip');
  await (deps.downloadZip || downloadZip)({
    url: latest.zipUrl,
    destFile: zipFile,
    maxBytes: config.maxZipBytes,
    fetchFn: deps.fetchFn,
    allowedHosts: config.allowedDownloadHosts,
  });

  (deps.extractZip || extractZip)(zipFile, stagedRoot);
  const extractedRoot = findExtractedRoot(stagedRoot);

  // The file lists reach the journal (memory and disk) before any copy, so a failed or interrupted copy rolls back.
  applyStagedTree({
    stagedRoot: extractedRoot,
    root,
    config,
    backupDir,
    onPlan: ({ created, overwritten }) => {
      journal.createdFiles = created;
      journal.overwrittenFiles = overwritten;
      writeJournal(stateDir, journal);
    },
  });

  try {
    fs.rmSync(stagedRoot, { recursive: true, force: true });
    fs.rmSync(zipFile, { force: true });
  } catch {
    // ignore
  }
}

// Installs dependencies when the lock file changed, runs setup, then closes the journal.
function finishUpdate(plan, run, lockHashBefore) {
  const { root, config, stateDir, backupsRoot, journal } = plan;
  journal.state = 'applied';
  writeJournal(stateDir, journal);

  const lockHashAfter = hashFile(path.join(root, 'package-lock.json'));
  if (lockHashAfter && lockHashAfter !== lockHashBefore) {
    run('npm', ['install'], root);
  }

  run('npm', ['run', 'setup'], root);

  journal.state = 'migrated';
  writeJournal(stateDir, journal);

  journal.state = 'done';
  writeJournal(stateDir, journal);
  pruneBackups(backupsRoot, config.keepBackups || 3);
  clearJournal(stateDir);
}

// Undoes the code change the journal describes and puts back the database if it changed.
function restoreFromJournal(root, journal, git) {
  if (journal.strategy === 'git' && journal.gitHeadBefore) {
    rollbackGit(root, journal.gitHeadBefore, git);
  } else if (journal.strategy === 'zip' && journal.backupDir) {
    restoreCode({
      root,
      backupDir: journal.backupDir,
      created: journal.createdFiles || [],
      overwritten: journal.overwrittenFiles || [],
    });
  }
  if (journal.backupDir) {
    withDatabaseOffline(root, () => restoreDatabaseIfChanged(root, journal.backupDir));
  }
}

// Best-effort rollback after a failed update; a second failure here is swallowed.
function rollBackFailedUpdate(plan, git) {
  try {
    restoreFromJournal(plan.root, plan.journal, git);
    plan.journal.state = 'rolled-back';
    writeJournal(plan.stateDir, plan.journal);
  } catch {
    // ignore rollback secondary errors
  }
}

// Shared fields of result.json, in the order the file has always used.
function resultBase(plan) {
  return { from: plan.fromVersion, to: plan.toVersion, strategy: plan.effectiveStrategy, backupDir: plan.backupDir };
}

function writeResult(stateDir, result) {
  writeFileAtomic(path.join(stateDir, 'result.json'), JSON.stringify(result, null, 2));
}

// Rolls back, records the failure in result.json and frees the lock.
function failUpdate(plan, err, git, releaseLock) {
  if (releaseLock) rollBackFailedUpdate(plan, git);
  const failureResult = {
    ok: false,
    ...resultBase(plan),
    error: err instanceof Error ? err.message : String(err),
    restartRequired: false,
  };
  try {
    writeResult(plan.stateDir, failureResult);
  } catch {
    // ignore
  }
  if (releaseLock) releaseLock();
  return failureResult;
}

async function applyUpdate({ root, config, latest, strategy = 'auto', deps = {} }) {
  const run = deps.run || defaultRun;
  const now = deps.now || Date.now();
  const plan = planUpdate({ root, config, latest, strategy, now });
  const { stateDir, backupDir, journal } = plan;
  let releaseLock = null;

  try {
    checkPidFile(root, deps.isPidAlive);
    releaseLock = acquireLock(stateDir, { now, isPidAlive: deps.isPidAlive });
    writeJournal(stateDir, journal);

    withDatabaseOffline(root, () => {
      backupUserData({ root, backupDir, include: USER_DATA_INCLUDE });
      verifyBackup(root, backupDir, USER_DATA_INCLUDE);
    });

    journal.state = 'backed-up';
    const lockHashBefore = hashFile(path.join(root, 'package-lock.json'));
    journal.lockHashBefore = lockHashBefore;
    writeJournal(stateDir, journal);

    if (plan.effectiveStrategy === 'git') applyViaGit(plan, deps);
    else await applyViaZip(plan, deps);

    finishUpdate(plan, run, lockHashBefore);

    const result = { ok: true, ...resultBase(plan), restartRequired: true };
    writeResult(stateDir, result);
    releaseLock();
    return result;
  } catch (err) {
    return failUpdate(plan, err, deps.git, releaseLock);
  }
}

function recoverInterrupted({ root, config, deps = {} }) {
  const stateDir = path.join(root, config.stateDirName || '.update');
  const journal = readJournal(stateDir);

  if (!journal || journal.state === 'done') {
    return { recovered: false };
  }

  try {
    restoreFromJournal(root, journal, deps.git);
    clearJournal(stateDir);
    return {
      recovered: true,
      message: `Recovered interrupted update (was in state: ${journal.state})`,
    };
  } catch (err) {
    return {
      recovered: false,
      message: `Failed to recover interrupted update: ${err.message}`,
    };
  }
}

module.exports = {
  applyUpdate,
  recoverInterrupted,
  defaultRun,
};
