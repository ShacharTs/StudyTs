#!/usr/bin/env node
/**
 * STUDYTS — Start
 * Run: npm start
 * Builds the frontend and the server bundle if they are stale, then runs the
 * bundled backend (dist-server/index.mjs, the same file the desktop app runs),
 * waits for it to be healthy, and opens a browser.
 */

const { execSync, spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PLATFORM = process.platform;
const runtimePorts = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'config', 'runtimePorts.json'), 'utf-8'),
);

const C = {
  red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m',
  cyan: '\x1b[36m', gold: '\x1b[38;2;224;160;74m',
  bold: '\x1b[1m', dim: '\x1b[2m', reset: '\x1b[0m',
};

const info = (m) => console.log(`${C.cyan}▸${C.reset} ${m}`);
const ok = (m) => console.log(`${C.green}✓${C.reset} ${m}`);
const warn = (m) => console.log(`${C.yellow}!${C.reset} ${m}`);
const fail = (m) => { console.log(`${C.red}✗${C.reset} ${m}`); process.exit(1); };

// OSC 8 hyperlink escape — makes the URL clickable in terminals that support
// it (Windows Terminal, VS Code, most modern terminals). Ignored harmlessly
// as plain text by terminals that don't (legacy cmd.exe/conhost).
const link = (url) => `\x1b]8;;${url}\x1b\\${url}\x1b]8;;\x1b\\`;

function run(cmd) {
  try { return execSync(cmd, { cwd: ROOT, stdio: 'pipe', encoding: 'utf-8' }).trim(); }
  catch { return null; }
}

// Newest modification time under a file or folder (ms), 0 if missing. SQLite files are skipped
// and a folder's own mtime is ignored: both change at runtime (database writes, journals), which
// would rebuild on every start. Only files count, so deleting a source file does not trigger a rebuild.
function newestMtime(target) {
  if (/\.db(-journal|-wal|-shm|\.studyts-lock)?$/.test(target)) return 0;
  let stat;
  try { stat = fs.statSync(target); } catch { return 0; }
  if (!stat.isDirectory()) return stat.mtimeMs;
  let newest = 0;
  for (const entry of fs.readdirSync(target)) {
    newest = Math.max(newest, newestMtime(path.join(target, entry)));
  }
  return newest;
}

// True when the target file is missing or older than the newest of the given inputs (relative to ROOT).
function isStale(target, inputs) {
  const marker = path.join(ROOT, target);
  if (!fs.existsSync(marker)) return true;
  const builtAt = fs.statSync(marker).mtimeMs;
  return inputs.some((p) => newestMtime(path.join(ROOT, p)) > builtAt);
}

// True when dist/index.html is missing or older than any input that vite bundles.
function webBuildIsStale() {
  const marker = path.join(ROOT, 'dist', 'index.html');
  if (!fs.existsSync(marker)) return true;
  const builtAt = fs.statSync(marker).mtimeMs;
  const inputs = ['index.html', 'vite.config.ts', 'package.json', 'package-lock.json',
    'src', 'public', 'locales', 'data', 'config', 'vite-plugins'];
  return inputs.some((p) => newestMtime(path.join(ROOT, p)) > builtAt);
}

// The server bundle is built by esbuild from server/, src/ and prisma/ (see build:server).
const SERVER_BUNDLE = 'dist-server/index.mjs';
const SERVER_INPUTS = ['server', 'src', 'prisma', 'config', 'package.json', 'package-lock.json', 'tsconfig.json', 'data'];

function openBrowser(url) {
  const cmd = PLATFORM === 'darwin' ? `open "${url}"`
    : PLATFORM === 'win32' ? `start "" "${url}"`
    : `xdg-open "${url}" 2>/dev/null`;
  try { execSync(cmd, { stdio: 'ignore' }); } catch {}
}

console.log(`
${C.bold}${C.cyan}  ███████╗████████╗██║   ██║██████╗ ██╗   ██║████████╗███████╗${C.reset}
${C.bold}${C.cyan}  ██╔════╝╚══██╔══╝██║   ██║██╔══██╗╚██╗ ██╔╝╚══██╔══╝██╔════╝${C.reset}
${C.bold}${C.cyan}  ███████╗   ██║   ██║   ██║██║  ██║ ╚████╔╝    ██║   ███████╗${C.reset}
${C.bold}${C.cyan}  ╚════██║   ██║   ██║   ██║██║  ██║  ╚██╔╝     ██║   ╚════██║${C.reset}
${C.bold}${C.cyan}  ███████║   ██║   ╚██████╔╝██████╔╝   ██║      ██║   ███████║${C.reset}
${C.bold}${C.cyan}  ╚══════╝   ╚═╝    ╚═════╝ ╚═════╝    ╚═╝      ╚═╝   ╚══════╝${C.reset}
`);

// Node gate: package.json engines is >=22.12 (jsdom 29 / tsx need it). Catches an old Node on
// every launcher (`studyts`, `studyts.cmd`, `npm start`).
const [nodeMajor, nodeMinor] = process.versions.node.split('.').map(Number);
if (nodeMajor < 22 || (nodeMajor === 22 && nodeMinor < 12)) {
  fail(`Node ${process.versions.node} is too old — StudyTS needs 22.12 or newer. Install a current version from https://nodejs.org and try again`);
}

// Exit code meaning "relaunch me": the update was applied, or the UI asked for a restart.
const RELAUNCH_CODE = 75;

// Update check runs in a child and is awaited before the server spawns. Running it
// concurrently let the server write .studyts.pid first, so a scheduled apply always hit
// "StudyTS is running" and stalled. A crash in the check must not block startup.
if (!process.env.STUDYTS_JUST_UPDATED) {
  const updateScript = `require(${JSON.stringify(path.join(ROOT, 'scripts', 'update', 'launchCheck.cjs'))})`
    + `.runLaunchUpdate({ root: ${JSON.stringify(ROOT)} })`
    + `.then((o) => process.exit(o.restartRequired ? ${RELAUNCH_CODE} : 0), () => process.exit(0));`;
  const upd = spawnSync(process.execPath, ['-e', updateScript], { cwd: ROOT, stdio: 'inherit' });
  if (upd.status === RELAUNCH_CODE) {
    const relaunch = spawnSync(process.execPath, [__filename], {
      stdio: 'inherit',
      env: { ...process.env, STUDYTS_JUST_UPDATED: '1' },
    });
    process.exit(relaunch.status ?? 0);
  }
}

// .env is git-ignored, so a fresh clone needs it before anything reads DATABASE_URL.
require(path.join(ROOT, 'scripts', 'ensure-env.cjs'));

// Dependencies: install when node_modules is missing or older than package.json / package-lock.json.
// npm keeps node_modules/.package-lock.json as its install stamp; touch it after a successful
// install so an install that changed nothing does not re-run on every start.
const NM_STAMP = path.join(ROOT, 'node_modules', '.package-lock.json');
const depsStale = !fs.existsSync(NM_STAMP) || ['package.json', 'package-lock.json'].some(
  (name) => fs.existsSync(path.join(ROOT, name)) && fs.statSync(path.join(ROOT, name)).mtimeMs > fs.statSync(NM_STAMP).mtimeMs,
);
if (depsStale) {
  info('Installing dependencies (first run, or package.json / package-lock.json changed)...');
  try {
    execSync('npm install', { cwd: ROOT, stdio: 'inherit' });
    if (fs.existsSync(NM_STAMP)) { const now = new Date(); fs.utimesSync(NM_STAMP, now, now); }
  } catch {
    fail('npm install failed — see the error above.');
  }
}

const ENV_FILE = path.join(ROOT, '.env');
const ENV_EXAMPLE_FILE = path.join(ROOT, '.env.example');
if (!fs.existsSync(ENV_FILE) && fs.existsSync(ENV_EXAMPLE_FILE)) {
  fs.copyFileSync(ENV_EXAMPLE_FILE, ENV_FILE);
  info('Created .env from .env.example (first run).');
}

// Refuse to spawn a second server on top of one already running — the backend retries
// onto the next free port (7301→7304) instead of erroring, so a second `npm start` used
// to silently produce two live processes each watching/writing data/, with .studyts.pid
// overwritten to point only at the newer one (stop.cjs orphans the first).
const PID_FILE = path.join(ROOT, '.studyts.pid');
if (fs.existsSync(PID_FILE)) {
  const existingPid = Number(fs.readFileSync(PID_FILE, 'utf-8').trim());
  const alive = PLATFORM === 'win32'
    ? run(`tasklist /FI "PID eq ${existingPid}"`)?.includes(String(existingPid))
    : (() => { try { process.kill(existingPid, 0); return true; } catch { return false; } })();
  if (alive) fail(`Already running (pid ${existingPid}). Run \`npm stop\` first.`);
  fs.rmSync(PID_FILE, { force: true });
}

info('Starting...');
// Rebuild only what is stale: the web bundle when a web input changed, and the server bundle
// when a server input changed. Type checking is in `npm run typecheck` and CI.
if (webBuildIsStale()) {
  const built = run('npm run build:web');
  if (built === null) fail('Web build failed. Run `npm run build:web` to see the error.');
}
if (isStale(SERVER_BUNDLE, SERVER_INPUTS)) {
  info('Building the server bundle...');
  try { execSync('npm run build:server', { cwd: ROOT, stdio: 'inherit' }); }
  catch { fail('Server build failed. Run `npm run build:server` to see the error.'); }
}

// Run the bundled server with plain node, the same runtime the desktop app and `npx studyts` use.
// node is always a real executable, so no shell is needed on either platform, and process.execPath
// avoids re-resolving `node` off PATH.
const server = spawn(
  process.execPath,
  ['--env-file=.env', path.join(ROOT, SERVER_BUNDLE)],
  {
    cwd: ROOT,
    stdio: 'inherit',
    // Lets the server's /update/restart endpoint know a launcher will relaunch it.
    env: { ...process.env, STUDYTS_SUPERVISED: '1' },
    ...(PLATFORM === 'win32' ? {} : { detached: true }),
  }
);
fs.writeFileSync(path.join(ROOT, '.studyts.pid'), String(server.pid));

let backendPort = null;
const basePort = runtimePorts.apiPort;
for (let i = 0; i < 20; i++) {
  for (const candidatePort of [basePort, basePort + 1, basePort + 2, basePort + 3]) {
    const h = run(`curl -s http://localhost:${candidatePort}/api/health`);
    try {
      if (h && JSON.parse(h).pid === server.pid) { backendPort = candidatePort; break; }
    } catch { /* The server may still be starting. */ }
  }
  if (backendPort) break;
  if (i === 19) warn('Taking longer than usual to start...');
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
}

const url = `http://localhost:${backendPort || basePort}`;
if (backendPort) openBrowser(url);

console.log('');
if (backendPort) ok(`Ready at ${C.bold}${link(url)}${C.reset}`);
console.log(`  ${C.dim}Ctrl+C or close this window to stop${C.reset}`);
console.log('');

// Stay attached to the server and its console instead of exiting: on Windows, closing
// the console (X button) sends CTRL_CLOSE_EVENT, which Node maps to a 'SIGHUP' on THIS
// process, but only while it's still alive to receive it — a script that already
// exited (the previous "launch and detach" behavior) has nothing listening for that
// event, so the backend it spawned survived as an orphan when the window closed.
function shutdown() {
  try {
    if (PLATFORM === 'win32') run(`taskkill /pid ${server.pid} /T /F`);
    else process.kill(-server.pid, 'SIGTERM');
  } catch {}
  fs.rmSync(PID_FILE, { force: true });
  process.exit(0);
}
process.on('SIGHUP', shutdown);
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
server.on('exit', (code) => {
  fs.rmSync(PID_FILE, { force: true });
  if (code === RELAUNCH_CODE) {
    const relaunch = spawnSync(process.execPath, [__filename], { stdio: 'inherit', env: process.env });
    process.exit(relaunch.status ?? 0);
  }
  process.exit(code ?? 1);
});
