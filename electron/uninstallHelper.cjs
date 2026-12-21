'use strict';

// Run by the Windows uninstaller (build/installer.nsh) through the installed app in Node mode, before the app's
// files are removed. Every line it prints shows up in the uninstaller's details list, so the user sees each step.
//   StudyTs.exe uninstallHelper.cjs export <dataHome> <zipPath>
//   StudyTs.exe uninstallHelper.cjs forget-mcp <dataHome> <installDir>

const { execFileSync } = require('node:child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { acquireDatabaseLease, databaseFile, removeStaleLeases } = require('../prisma/databaseLease.cjs');

// Chromium's own caches and lock files: rebuilt on the next start, so a backup leaves them out.
const SKIP_DIRS = new Set(['cache', 'code cache', 'gpucache', 'dawngraphitecache', 'dawnwebgpucache', 'shared dictionary', 'blob_storage', 'crashpad', 'component_crx_cache', 'shadercache', 'grshadercache', 'temp', 'tmp']);
const SKIP_FILES = new Set(['lockfile', 'singletonlock', 'singletoncookie', 'singletonsocket']);
const { ZIP_LIMIT, backupManifest, listBackupFiles, writeBackupZip } = require('./dataBackup.cjs');

// The uninstaller also passes a log file, so the steps survive a silent run.
const say = (line) => {
  process.stdout.write(`${line}\n`);
  if (process.env.STUDYTS_UNINSTALL_LOG) {
    try { fs.appendFileSync(process.env.STUDYTS_UNINSTALL_LOG, `  ${line}\r\n`); } catch { /* the log is a nice-to-have */ }
  }
};
const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

// Writes the archive to <zip>.partial and renames it only once complete, so a failed backup never looks finished.
async function writeZip(files, zipPath, fflate, manifest) {
  fs.mkdirSync(path.dirname(zipPath), { recursive: true });
  const partial = `${zipPath}.partial`;
  let folder = '';
  const onFile = (file) => {
    const top = file.rel.includes('/') ? file.rel.split('/')[0] : '';
    if (top !== folder) say(`Adding ${top || 'the database'}...`);
    folder = top;
  };
  try {
    await writeBackupZip(files, fs.createWriteStream(partial, { mode: 0o600 }), manifest, { fflate, onFile });
  } catch (err) {
    fs.rmSync(partial, { force: true });
    throw err;
  }
  fs.renameSync(partial, zipPath);
}

// package.json sits unpacked next to this file's folder in the installed app.
function appVersion() {
  try {
    return require('../package.json').version;
  } catch {
    return '';
  }
}

async function exportData(dataHome, zipPath, fflate = require('fflate')) {
  if (!fs.existsSync(dataHome)) {
    say(`No data folder at ${dataHome}, nothing to back up.`);
    return 0;
  }
  if (samePath(dataHome, zipPath) || inside(zipPath, dataHome)) {
    throw new Error('Save the backup outside the StudyTs data folder.');
  }
  const files = listBackupFiles(dataHome);
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (total >= ZIP_LIMIT) {
    say(`Your data is ${mb(total)}, more than one zip file can hold (4 GB). Copy the folder ${dataHome} by hand instead.`);
    return 1;
  }
  say(`Backing up ${files.length} files (${mb(total)}) from ${dataHome}`);
  await writeZip(files, zipPath, fflate, backupManifest({ appVersion: appVersion(), files: files.length, bytes: total }));
  say(`Backup saved: ${zipPath} (${mb(fs.statSync(zipPath).size)})`);
  return 0;
}

const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const inside = (file, dir) => {
  const rel = path.relative(path.resolve(dir).toLowerCase(), path.resolve(file).toLowerCase());
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
};

// Only an entry this install wrote is removed: it starts this install's program, or opens this data folder.
// An entry from a git checkout with its own data is left for the user.
function isOurs(server, dataHome, installDir) {
  if (!server || typeof server.command !== 'string') return false;
  const home = server.env && server.env.STUDYTS_HOME;
  return inside(server.command, installDir) || Boolean(home && samePath(home, dataHome));
}

// Claude Code's user config, plus the JSON files that earlier StudyTs builds could write (Claude Desktop, Cursor,
// Windsurf, Gemini CLI), so an entry left there by an older version is still cleaned up.
function mcpConfigFiles(env = process.env, home = os.homedir()) {
  const appData = env.APPDATA || path.join(home, 'AppData', 'Roaming');
  return [
    { name: 'Claude Code', file: path.join(env.CLAUDE_CONFIG_DIR || home, '.claude.json') },
    { name: 'Claude Desktop', file: path.join(appData, 'Claude', 'claude_desktop_config.json') },
    { name: 'Cursor', file: path.join(home, '.cursor', 'mcp.json') },
    { name: 'Windsurf', file: path.join(home, '.codeium', 'windsurf', 'mcp_config.json') },
    { name: 'Gemini CLI', file: path.join(home, '.gemini', 'settings.json') },
    { name: 'Antigravity', file: path.join(home, '.gemini', 'antigravity', 'mcp_config.json') },
    { name: 'Antigravity (global)', file: path.join(home, '.gemini', 'config', 'mcp_config.json') },
  ];
}

function forgetInJson({ name, file }, dataHome, installDir) {
  let config;
  try {
    config = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return;
  }
  if (!isOurs(config?.mcpServers?.studyts, dataHome, installDir)) return;
  fs.copyFileSync(file, `${file}.studyts.bak`);
  delete config.mcpServers.studyts;
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
  say(`Removed StudyTs from ${name} (${file}); a backup is next to it.`);
}

// Drops the [mcp_servers.studyts] and [mcp_servers.studyts.env] tables, keeping every other line as it is.
function withoutCodexEntry(toml) {
  const lines = toml.split(/\r?\n/);
  const kept = [];
  let skipping = false;
  for (const line of lines) {
    const header = /^\s*\[([^\]]+)\]\s*$/.exec(line)?.[1]?.trim();
    if (header) skipping = header === 'mcp_servers.studyts' || header.startsWith('mcp_servers.studyts.');
    if (!skipping) kept.push(line);
  }
  return kept.join('\n');
}

function forgetInCodex(dataHome, installDir, env = process.env, home = os.homedir()) {
  const file = path.join(env.CODEX_HOME || path.join(home, '.codex'), 'config.toml');
  let toml;
  try {
    toml = fs.readFileSync(file, 'utf8');
  } catch {
    return;
  }
  const command = /\[mcp_servers\.studyts\][^[]*?command\s*=\s*("(?:[^"\\]|\\.)*"|'[^']*')/.exec(toml)?.[1];
  const studytsHome = /\[mcp_servers\.studyts\.env\][^[]*?STUDYTS_HOME\s*=\s*("(?:[^"\\]|\\.)*"|'[^']*')/.exec(toml)?.[1];
  // Codex writes 'literal' strings for values with a backslash (every Windows path), "basic" strings otherwise.
  const parse = (value) => {
    if (!value) return undefined;
    if (value.startsWith("'")) return value.slice(1, -1);
    try { return JSON.parse(value); } catch { return undefined; }
  };
  const server = { command: parse(command), env: { STUDYTS_HOME: parse(studytsHome) } };
  if (!isOurs(server, dataHome, installDir)) return;
  fs.copyFileSync(file, `${file}.studyts.bak`);
  fs.writeFileSync(file, withoutCodexEntry(toml));
  say(`Removed StudyTs from Codex (${file}); a backup is next to it.`);
}

function forgetMcp(dataHome, installDir, env = process.env, home = os.homedir()) {
  say('Removing StudyTs from AI apps...');
  let failed = false;
  for (const client of mcpConfigFiles(env, home)) {
    try {
      forgetInJson(client, dataHome, installDir);
    } catch (err) {
      failed = true;
      say(`Could not update ${client.name}: ${err.message}`);
    }
  }
  try {
    forgetInCodex(dataHome, installDir, env, home);
  } catch (err) {
    failed = true;
    say(`Could not update Codex: ${err.message}`);
  }
  return failed ? 1 : 0;
}

// Same rule as build/installer.nsh: StudyTs.exe, plus node processes whose command line names the StudyTs MCP server
// or the unpacked StudyTs scripts. Unrelated node processes never match.
const OWNED_COMMAND_LINE = /studyTsServer|electron\\migrate\.cjs|app\.asar\.unpacked\\electron\\/i;

function listOwnedProcesses() {
  const script = "Get-CimInstance Win32_Process | Select-Object ProcessId,Name,CommandLine | ConvertTo-Json -Compress";
  const raw = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024,
  }).trim();
  if (!raw) return [];
  const rows = [].concat(JSON.parse(raw));
  return rows.filter((row) => row.ProcessId !== process.pid && (
    /^studyts\.exe$/i.test(row.Name || '')
    || (/^(node|node_repl)\.exe$/i.test(row.Name || '') && OWNED_COMMAND_LINE.test(row.CommandLine || ''))));
}

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Asks the owned processes to end, forces them after a grace period, and reports any PID that survives
// (another user's session, an elevated process, or an AI app that keeps its MCP stdio server alive).
function assertStudyTsClosed() {
  if (process.platform !== 'win32') return;
  const kill = (force) => {
    for (const row of listOwnedProcesses()) {
      try {
        execFileSync('taskkill.exe', ['/T', ...(force ? ['/F'] : []), '/PID', String(row.ProcessId)], { windowsHide: true, stdio: 'ignore' });
      } catch { /* it may already be gone, or need elevation; the re-check below reports it */ }
    }
  };
  kill(false);
  sleep(3000);
  kill(true);
  sleep(1000);
  const left = listOwnedProcesses();
  if (left.length) {
    const list = left.map((row) => `${row.Name} (PID ${row.ProcessId})`).join(', ');
    throw new Error(`Could not close: ${list}. Close StudyTs and any AI app (Claude, Codex) using it, or end the process as an administrator, then run the uninstaller again.`);
  }
}

// A file can stay locked for a moment after its owner exits (antivirus, indexer), so deleting is retried.
function removeTargets(root, targets) {
  for (const target of targets) {
    const file = path.join(root, target);
    if (!fs.existsSync(file)) continue;
    try {
      fs.rmSync(file, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    } catch (err) {
      throw new Error(`Could not delete ${file} (${err.code || err.message}). Another program still has it open; close StudyTs and any AI app using it, then try again.`);
    }
    say(`Deleted ${file}`);
  }
}

function removeStudyData(root, folder, keep) {
  const dir = path.join(root, folder);
  if (!fs.existsSync(dir)) return;
  if (fs.lstatSync(dir).isSymbolicLink()) throw new Error(`Cannot selectively clean a linked data folder: ${dir}`);
  removeTargets(dir, fs.readdirSync(dir).filter((entry) => entry.toLowerCase() !== keep));
}

const CATEGORIES = new Set(['logs', 'cache', 'courses', 'settings']);

async function cleanup(dataHome, selections, zipPath) {
  const chosen = new Set(selections.split(',').filter(Boolean));
  for (const category of chosen) {
    if (!CATEGORIES.has(category)) throw new Error(`Unknown cleanup category: ${category}`);
  }
  if (!fs.existsSync(dataHome)) {
    say(`No StudyTs data at ${dataHome}.`);
    return 0;
  }
  const db = databaseFile(`file:${path.join(dataHome, 'studyts.db')}`);
  const needsClosed = Boolean(zipPath) || ['courses', 'settings', 'cache'].some((name) => chosen.has(name));
  // Leases of processes that are gone are always dropped, so a crashed run never blocks the next start.
  removeStaleLeases(db);
  const lease = needsClosed ? acquireDatabaseLease(db, 'maintenance') : undefined;
  try {
    if (needsClosed) assertStudyTsClosed();
    if (zipPath && await exportData(dataHome, zipPath) !== 0) return 1;
    if (chosen.has('logs')) removeTargets(dataHome, ['logs', '.logs']);
    if (chosen.has('cache')) {
      removeTargets(dataHome, fs.readdirSync(dataHome).filter((name) => {
        const lower = name.toLowerCase();
        return SKIP_DIRS.has(lower) || SKIP_FILES.has(lower);
      }));
      removeStaleLeases(db);
      if (process.env.LOCALAPPDATA) removeTargets(process.env.LOCALAPPDATA, ['studyts-updater']);
      const tempDir = os.tmpdir();
      removeTargets(tempDir, fs.readdirSync(tempDir).filter((name) => name.startsWith('studyts-pdf-')));
    }
    if (chosen.has('courses')) {
      removeStudyData(dataHome, 'data', 'mcp-servers.json');
      removeStudyData(dataHome, 'exams', 'settings');
      removeTargets(dataHome, ['courses', 'notes', 'notebooks', 'exam-banks', '.restore', 'studyts.db', 'studyts.db-wal', 'studyts.db-shm', 'studyts.db-journal']);
    }
    if (chosen.has('settings')) {
      removeTargets(dataHome, ['.secrets', 'settings.json', 'Preferences', 'Secure Preferences',
        'Local Storage', 'Session Storage', 'origin-storage-migrated.json', '.env']);
      for (const [folder, target] of [['data', 'mcp-servers.json'], ['exams', 'settings']]) {
        const dir = path.join(dataHome, folder);
        if (fs.existsSync(dir) && !fs.lstatSync(dir).isSymbolicLink()) removeTargets(dir, [target]);
      }
    }
    return 0;
  } finally {
    lease?.release();
  }
}

async function main(argv) {
  const [command, dataHome, target, zipPath] = argv;
  if (command === 'export' && dataHome && target) return cleanup(dataHome, '', target);
  if (command === 'cleanup' && dataHome && target !== undefined) return cleanup(dataHome, target, zipPath);
  if (command === 'forget-mcp' && dataHome && target) return forgetMcp(dataHome, target);
  say('Usage: uninstallHelper.cjs cleanup <dataHome> <categories> [zipPath] | forget-mcp <dataHome> <installDir>');
  return 2;
}

if (require.main === module) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err) => {
      say(`Failed: ${err && err.message ? err.message : err}`);
      process.exit(1);
    },
  );
}

module.exports = { cleanup, exportData, forgetMcp, mcpConfigFiles, withoutCodexEntry, isOurs };
