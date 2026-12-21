// Production smoke test: build, boot the bundled server entry (as the desktop app does) on a spare port with an isolated db
// and data folder, round-trip a same-origin save/load of a lecture, and cleanly tear down.
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_SMOKE_PORT = 7391;
const SMOKE_KEY = '__prod-smoke__';
const HEALTH_ATTEMPTS = 60;
const HEALTH_INTERVAL_MS = 500;

function isValidPort(port) {
  return Number.isInteger(port) && port > 0;
}

export function smokeConfig(env) {
  const port = env.SMOKE_PORT === undefined ? DEFAULT_SMOKE_PORT : Number(env.SMOKE_PORT);
  if (!isValidPort(port)) {
    throw new Error(`SMOKE_PORT must be a positive integer, got "${env.SMOKE_PORT}"`);
  }
  return { port, origin: `http://localhost:${port}`, key: SMOKE_KEY };
}

export const SMOKE_OBJECT_ID = 'smoke-stamp';

// The loaded lecture doc plus one text box whose text is a fresh stamp, so a stale load cannot pass.
// The editor has no copy of its own, so the round trip goes through a real lecture scene.
export function buildSmokeDoc(base = { pages: [{ id: 'page-1', orientation: 'portrait', paperSize: 'A4', margin: 20, objects: [] }], objects: {} }) {
  const stamp = String(Date.now());
  const [first, ...rest] = base.pages;
  const text = { id: SMOKE_OBJECT_ID, type: 'text', x: 20, y: 20, w: 60, h: 10, rotation: 0, zIndex: 1, locked: false, hidden: false, anchorId: null, groupId: null, props: { text: stamp, fontSize: 12 } };
  return {
    stamp,
    doc: { pages: [{ ...first, objects: [...first.objects.filter((id) => id !== SMOKE_OBJECT_ID), SMOKE_OBJECT_ID] }, ...rest], objects: { ...base.objects, [SMOKE_OBJECT_ID]: text } },
  };
}

// The first lecture in the registry (course -> catalog -> week -> lectures[]); the seeded database holds the samples.
export function firstLectureKey(registry) {
  const weeks = Object.values(registry ?? {}).flatMap((course) => Object.values(course?.catalog ?? {}));
  const lecture = weeks.flatMap((week) => (Array.isArray(week?.lectures) ? week.lectures : [])).find((l) => typeof l?.id === 'string');
  return lecture ? lecture.id : null;
}

export function createTempDbPath(tempDir = os.tmpdir()) {
  return path.join(tempDir, `studyts-smoke-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);
}

// A fresh database with the schema and the checkout's sample courses, so the run needs no dev database (the server does
// not migrate or seed at boot, and an empty one has no lecture to save).
function setupTempDb(tempDbPath) {
  const { STUDYTS_HOME: _home, ...rest } = process.env;
  const env = { ...rest, DATABASE_URL: `file:${tempDbPath.replace(/\\/g, '/')}` };
  execSync('node electron/migrate.cjs', { cwd: ROOT, env, stdio: 'ignore' });
  execSync('npx tsx prisma/seed.ts', { cwd: ROOT, env, stdio: 'ignore' });
  console.log('ok  fresh database migrated and seeded from data/');
}

function cleanupTempDb(tempDbPath) {
  fs.rmSync(`${tempDbPath}.studyts-lock`, { recursive: true, force: true });
  if (!tempDbPath) return;
  for (const suffix of ['', '-journal', '-wal', '-shm']) {
    fs.rmSync(`${tempDbPath}${suffix}`, { force: true });
  }
}

function isAlive(server) {
  return Boolean(server && !server.killed && server.exitCode === null);
}

function killProcess(pid) {
  if (process.platform === 'win32') {
    execSync(`taskkill /pid ${pid} /T /F`, { stdio: 'ignore' });
    return;
  }
  process.kill(-pid, 'SIGTERM');
}

// Waits for the server to exit, so its shutdown log lines land before the smoke home is deleted.
async function stopServer(server) {
  if (!isAlive(server)) return;
  const exited = new Promise((resolve) => server.once('exit', resolve));
  try {
    killProcess(server.pid);
  } catch {
    server.kill();
  }
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 5000))]);
}

// Boots the bundled server, the same file the desktop app forks, so a bundle that cannot start fails here.
function startServer(port, tempDbPath, dataHome) {
  // .env is git-ignored, so a clean checkout has none; the variables set below are all the server needs.
  const envFile = fs.existsSync(path.join(ROOT, '.env')) ? ['--env-file=.env'] : [];
  return spawn(process.execPath, [...envFile, path.join(ROOT, 'dist-server', 'index.mjs')], {
    cwd: ROOT,
    stdio: 'inherit',
    env: {
      ...process.env,
      BACKEND_PORT: String(port),
      DATABASE_URL: `file:${tempDbPath.replace(/\\/g, '/')}`,
      // A save mirrors the scene to data/; this keeps the checkout's sample files untouched.
      STUDYTS_HOME: dataHome,
    },
    ...(process.platform === 'win32' ? {} : { detached: true }),
  });
}

// The JSON-RPC reply with this id among the lines read so far, if it has arrived.
function findReply(text, id) {
  for (const line of text.split('\n')) {
    try {
      const msg = JSON.parse(line);
      if (msg.id === id) return msg;
    } catch {
      // partial or non-JSON line
    }
  }
  return null;
}

const toolCountError = (reply) => (reply.result?.tools?.length ? null : new Error('MCP bundle listed no tools'));

// Starts the bundled MCP server over stdio and checks that it lists its tools.
export function checkMcpBundle(tempDbPath, timeoutMs = 15_000) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'dist-server', 'mcp', 'servers', 'studyTsServer.mjs')], {
      cwd: ROOT,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, DATABASE_URL: `file:${tempDbPath.replace(/\\/g, '/')}` },
    });
    let out = '';
    let err = '';
    const finish = (error, count) => {
      clearTimeout(timer);
      child.kill();
      if (error) reject(error);
      else resolve(count);
    };
    const timer = setTimeout(() => finish(new Error(`MCP bundle did not answer tools/list. stderr: ${err.slice(-500)}`)), timeoutMs);
    child.stderr.on('data', (d) => { err += d; });
    child.on('exit', (code) => finish(new Error(`MCP bundle exited with code ${code}. stderr: ${err.slice(-500)}`)));
    child.stdout.on('data', (d) => {
      out += d;
      const reply = findReply(out, 2);
      if (reply) finish(toolCountError(reply), reply.result?.tools?.length ?? 0);
    });
    const send = (m) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
    send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'prod-smoke', version: '1' } } });
    send({ method: 'notifications/initialized' });
    send({ id: 2, method: 'tools/list' });
  });
}

async function waitHealthy(origin) {
  for (let i = 0; i < HEALTH_ATTEMPTS; i++) {
    try {
      const res = await fetch(`${origin}/api/health`);
      if (res.ok) return;
    } catch {
      // server starting
    }
    await new Promise((r) => setTimeout(r, HEALTH_INTERVAL_MS));
  }
  throw new Error('server never became healthy');
}

async function expectOk(label, res) {
  if (!res.ok) {
    throw new Error(`${label} failed: HTTP ${res.status} ${await res.text()}`);
  }
  console.log(`ok  ${label}`);
  return res;
}

async function roundTrip({ origin, key }) {
  const spa = await expectOk('GET / (SPA)', await fetch(`${origin}/`));
  const spaHtml = await spa.text();
  if (!spaHtml.includes('<div id="root"')) {
    throw new Error('GET / did not return the built SPA');
  }

  const registry = await (await expectOk('GET /api/registry (load path)', await fetch(`${origin}/api/registry`))).json();
  const lecture = firstLectureKey(registry) ?? key;

  const before = await (await expectOk('GET /api/canvas-store/load', await fetch(`${origin}/api/canvas-store/load?key=${encodeURIComponent(lecture)}`))).json();
  const { stamp, doc } = buildSmokeDoc(before.doc);
  await expectOk(
    'POST /api/canvas-store/save',
    await fetch(`${origin}/api/canvas-store/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify({ key: lecture, doc, baseVersion: before.version }),
    })
  );

  const loadRes = await expectOk(
    'GET /api/canvas-store/load (after save)',
    await fetch(`${origin}/api/canvas-store/load?key=${encodeURIComponent(lecture)}`)
  );
  const loaded = await loadRes.json();
  if (loaded.doc?.objects?.[SMOKE_OBJECT_ID]?.props?.text !== stamp) {
    throw new Error('loaded doc does not match the saved doc');
  }
}

const ASSISTANT_BUILT_IN_TOOLS = 'add_exam_questions,studyts_read,update_question,upsert_note';

async function getJson(url) {
  return (await fetch(url)).json();
}

async function readCoursesInProcess(origin) {
  const call = await fetch(`${origin}/api/mcp/tools/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ serverId: 'studyts-mcp', toolName: 'studyts_read', args: { what: 'courses' } }),
  });
  const { result } = await (await expectOk('POST /api/mcp/tools/call studyts_read', call)).json();
  if (typeof result?.content?.[0]?.text !== 'string') throw new Error('studyts_read returned no text content');
}

// The in-app assistant's built-in MCP tools run inside the app server: a read answers, and no child process is started.
async function checkInProcessMcp({ origin }) {
  const { tools } = await (await expectOk('GET /api/mcp/tools', await fetch(`${origin}/api/mcp/tools`))).json();
  const names = tools.filter((t) => t.serverId === 'studyts-mcp').map((t) => t.name).sort().join();
  if (names !== ASSISTANT_BUILT_IN_TOOLS) throw new Error(`assistant got unexpected built-in tools: ${names}`);
  await readCoursesInProcess(origin);
  const health = await getJson(`${origin}/api/health`);
  const { servers } = await getJson(`${origin}/api/mcp/servers`);
  const childPids = servers.filter((s) => s.pid !== undefined).length;
  if (health.mcp.activeProcesses + childPids > 0) throw new Error('the built-in MCP server started a child process');
  console.log('ok  built-in MCP runs in-process (no child process)');
}

async function main() {
  const config = smokeConfig(process.env);
  if (process.env.SMOKE_SKIP_BUILD !== '1') {
    execSync('npm run build', { cwd: ROOT, stdio: 'inherit' });
  }

  const tempDbPath = createTempDbPath();
  setupTempDb(tempDbPath);
  const dataHome = fs.mkdtempSync(path.join(os.tmpdir(), 'studyts-smoke-home-'));

  let server;
  try {
    server = startServer(config.port, tempDbPath, dataHome);
    await waitHealthy(config.origin);
    await roundTrip(config);
    await checkInProcessMcp(config);
    console.log(`ok  MCP bundle lists ${await checkMcpBundle(tempDbPath)} tools`);
    console.log('prod smoke passed');
  } finally {
    if (server) await stopServer(server);
    cleanupTempDb(tempDbPath);
    fs.rmSync(dataHome, { recursive: true, force: true });
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
