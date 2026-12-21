'use strict';

const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { resolveDatabaseUrl } = require('./databaseUrl.cjs');

function databaseFile(url, schemaDir) {
  const resolved = resolveDatabaseUrl(url, schemaDir);
  if (!resolved.startsWith('file:') || resolved.includes(':memory:')) {
    throw new Error('StudyTs requires an on-disk SQLite database.');
  }
  const file = resolved.startsWith('file://') ? fileURLToPath(resolved) : resolved.split('?')[0].slice(5);
  try {
    return fs.realpathSync(file);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    return path.join(fs.realpathSync(path.dirname(file)), path.basename(file));
  }
}

const leaseDirectory = (file) => `${file}.studyts-lock`;

function pidIsActive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code !== 'ESRCH';
  }
}

function leases(file) {
  const dir = leaseDirectory(file);
  let entries;
  try {
    entries = fs.readdirSync(dir);
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
  return entries.flatMap((entry) => {
    const match = /^(owner|maintenance|mcp)-([1-9]\d*)-[0-9a-f-]+$/.exec(entry);
    if (!match) return [];
    const [, role, pid] = match;
    return [{ role, pid: Number(pid), marker: path.join(dir, entry) }];
  });
}

function acquireDatabaseLease(file, role) {
  const dir = leaseDirectory(file);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  // Publish our PID before looking for conflicts. Concurrent contenders can both back off, but cannot both
  // proceed. Each process only removes its own marker, so stale lock takeover cannot race a new owner.
  const marker = path.join(dir, `${role}-${process.pid}-${randomUUID()}`);
  fs.writeFileSync(marker, '', { flag: 'wx', mode: 0o600 });
  const release = () => {
    process.removeListener('exit', release);
    fs.rmSync(marker, { force: true });
  };
  try {
    const conflict = leases(file).find((entry) => entry.marker !== marker && pidIsActive(entry.pid)
      && (entry.role === 'maintenance' || role === 'maintenance' || (entry.role === 'owner' && role === 'owner')));
    if (conflict) {
      throw new Error(`StudyTs database is in use (PID ${conflict.pid}). Close StudyTs and AI apps using its MCP server, then retry.`);
    }
    removeStaleLeases(file);
  } catch (err) {
    release();
    throw err;
  }
  process.once('exit', release);
  return { marker, release };
}

function findDatabaseOwner(file) {
  return leases(file).find(({ role, pid }) => role === 'owner' && pidIsActive(pid));
}

function removeStaleLeases(file) {
  for (const { pid, marker } of leases(file)) {
    if (!pidIsActive(pid)) fs.rmSync(marker, { force: true });
  }
}

module.exports = { databaseFile, acquireDatabaseLease, findDatabaseOwner, removeStaleLeases };
