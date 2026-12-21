/**
 * StudyTS Backend API — Express + Prisma
 * Serves course catalog and topic content from SQLite (Prisma).
 */

import express from 'express';
import { serveAssets, migrateLegacyAssets } from './utils/assetPaths.js';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import type { Server } from 'http';
import databaseLease from '../prisma/databaseLease.cjs';
import { startMcpBroker } from './mcp/broker.js';
import { createPrisma } from './db/createPrisma.js';
import { apiRouter } from './routes/index.js';
import { createShutdownRouter } from './routes/systemShutdown.js';
import { log, withRequestId } from './utils/log.js';
import { pipePath, requirePipeToken } from './utils/pipeTransport.js';
import { gracefulShutdown } from './utils/shutdown.js';
import { mcpLinker } from './mcp/linker.js';
import { vaultService } from './secrets/vaultService.js';
import { invalidateRegistryCache } from './utils/registryCache.js';
import { announceContentChange } from './utils/contentChangeStream.js';
import { isOwnWrite } from './utils/fileSync.js';
import { allowedOrigins, captureErrorReply, errorHandler, localOnly, logRequest, requestIdFrom } from './middleware/httpMiddleware.js';
import { importCourseAtomically, importLecturesAtomically } from '../prisma/courseImport.js';
import { addPendingChange, isSeedRelevantChange, type PendingImports } from './utils/dataWatchFilter.js';
import type { ScannedTopic } from '../prisma/catalogScanner.js';
import { PACKAGE_ROOT, DATA_ROOT } from './runtime/appPaths.js';
import { applyLegacyEditorDocs } from './utils/legacyEditorDocs.js';

log.initCrashHandlers();
const schemaDir = path.join(PACKAGE_ROOT, 'prisma');
const dbFile = databaseLease.databaseFile(process.env.DATABASE_URL, schemaDir);
const dbLease = databaseLease.acquireDatabaseLease(dbFile, 'owner');
const setupHint = 'Close StudyTs and any connected AI apps, then run the installer or the explicit migration command (--migrate-db for desktop, npm run db:migrate for a checkout).';
if (!fs.existsSync(dbFile)) throw new Error(`StudyTs database is missing. ${setupHint}`);

const prisma = createPrisma({
  log: [
    { emit: 'event', level: 'query' },
    { emit: 'event', level: 'error' },
    { emit: 'event', level: 'warn' },
  ],
}, `file:${dbFile.replaceAll('\\', '/')}`);

try {
  const installed = await prisma.$queryRaw<Array<{ migration_name: string }>>`
    SELECT migration_name FROM _prisma_migrations
    WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
  `;
  const names = new Set(installed.map((row) => row.migration_name));
  const expected = fs.readdirSync(path.join(schemaDir, 'migrations'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory());
  if (expected.some(({ name }) => !names.has(name))) throw new Error('Pending migrations');
} catch (err) {
  await prisma.$disconnect();
  throw new Error(`StudyTs database is not ready. ${setupHint}`, { cause: err });
}

vaultService.initialize();

type PrismaEventEmitter = {
  $on(event: 'query', cb: (e: { duration: number; query: string }) => void): void;
  $on(event: 'error', cb: (e: { message: string; target?: string }) => void): void;
  $on(event: 'warn', cb: (e: { message: string; target?: string }) => void): void;
};

(prisma as unknown as PrismaEventEmitter).$on('query', (e) => {
  if (e.duration > 200) {
    log.warn(`[Slow Query] ${e.query} (${e.duration}ms)`, {
      durationMs: e.duration,
      query: e.query,
    });
  }
});

(prisma as unknown as PrismaEventEmitter).$on('error', (e) => {
  log.error('[Prisma]', { message: e.message, target: e.target });
});

(prisma as unknown as PrismaEventEmitter).$on('warn', (e) => {
  log.warn('[Prisma]', { message: e.message, target: e.target });
});

// Live data directory watcher: a hand edit re-imports only the lectures
// it changed, or its whole course when course.json or catalog.json changed.
const DATA_DIR = path.resolve(DATA_ROOT, 'data');
let dataWatcher: fs.FSWatcher | null = null;
let debounceTimer: NodeJS.Timeout | null = null;
const pendingImports: PendingImports = new Map();
const activeImports = new Set<Promise<void>>();

function importPending(courseId: string, lectures: Map<string, ScannedTopic> | null): Promise<void> {
  if (!lectures) {
    log.info(`[HotSync] Data change detected in ${courseId}, re-importing that course`);
    return importCourseAtomically(prisma, courseId, DATA_DIR);
  }
  log.info(`[HotSync] Data change detected in ${courseId}, re-importing ${[...lectures.keys()].join(', ')}`);
  return importLecturesAtomically(prisma, courseId, [...lectures.values()], DATA_DIR);
}

async function importChangedCourses(): Promise<void> {
  const pending = [...pendingImports];
  pendingImports.clear();
  for (const [courseId, lectures] of pending) {
    await importPending(courseId, lectures)
      .catch((err) => log.error('[HotSync] Re-import failed, database left unchanged', { courseId }, err));
  }
  await invalidateRegistryCache();
  announceContentChange();
}

if (fs.existsSync(DATA_DIR)) {
  try {
    dataWatcher = fs.watch(DATA_DIR, { recursive: true }, (_event, filename) => {
      if (!filename || !isSeedRelevantChange(filename)) return;
      // Our own syncTopicToFiles write already matches the DB; re-importing it would only risk racing a newer UI save.
      if (isOwnWrite(path.join(DATA_DIR, filename))) return;
      addPendingChange(pendingImports, filename);
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        const work = importChangedCourses().catch((err) => log.error('[HotSync] Refresh after re-import failed', undefined, err));
        activeImports.add(work);
        void work.finally(() => activeImports.delete(work));
      }, 300);
    });
  } catch (watchErr) {
    log.warn('Could not attach recursive watcher to data directory', undefined, watchErr);
  }
}

// The shared SQLite adapter sets concurrency PRAGMAs before executing these server settings.
for (const pragma of ['cache_size=-64000', 'wal_autocheckpoint=1000']) {
  await prisma.$queryRawUnsafe(`PRAGMA ${pragma};`).catch((err: unknown) => {
    log.warn('Could not set SQLite PRAGMA', { pragma }, err);
  });
}
// Once, after the update that dropped the editor cache: what only the cache held becomes part of each lecture's scene.
await applyLegacyEditorDocs(prisma)
  .then((changed) => { if (changed > 0) log.info('[Startup] Moved cached editor copies into lecture scenes', { changed }); })
  .catch((err: unknown) => log.error('[Startup] Could not apply cached editor copies; they stay for the next start', undefined, err));
const app = express();
const PORT = process.env.BACKEND_PORT || 7301;

const LISTEN_PIPE = pipePath();
if (LISTEN_PIPE) app.use(requirePipeToken());
app.use(cors({ origin: allowedOrigins() }));
app.use('/api', localOnly);
app.use(express.json({ limit: '10mb' }));

// Request correlation & logging middleware. The window sends its own X-Request-Id, so an error it shows,
// the server entries and the MCP tools the request ran share one id (search it in Settings → Logs).
app.use((req, res, next) => {
  const reqId = requestIdFrom(req.headers['x-request-id']);
  req.id = reqId;
  req.prisma = prisma;
  res.setHeader('X-Request-Id', reqId);

  const start = Date.now();
  // Read now: inside a mounted router req.path loses its /api prefix.
  const requestPath = req.path;
  const replyOf = captureErrorReply(res);
  res.on('finish', () => logRequest(req.method, requestPath, res.statusCode, Date.now() - start, reqId, replyOf(), res.locals.errorLogged === true));
  withRequestId(reqId, next);
});

// Serves canvas-editor-uploaded media (images/video/pdf) written by
// scenes.ts's POST /api/canvas-editor/upload, matching the /assets/<courseId>/<topicId>/<name>
// URL convention already stored in existing scene JSON (e.g. video `src` fields).
app.use('/assets', serveAssets());

// API responses must never be cached — Express sets a weak ETag on every response by
// default (not just express.static's), and without an explicit no-store the browser can
// serve a stale scene/topic from its HTTP cache on a plain reload instead of refetching,
// which looks exactly like "my save didn't stick" even though the write landed fine.
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// Routes
// handleExitSignal is a hoisted function, so a request that arrives while startup is still running can call it.
app.use('/api', createShutdownRouter(() => void handleExitSignal('the Shut down button')));
app.use('/api', apiRouter);

// Health check with active database ping & memory diagnostics
app.get('/api/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    const mem = process.memoryUsage();
    const cpu = process.cpuUsage();
    const mcpServers = mcpLinker.getServers();
    res.json({
      status: 'ok',
      db: 'connected',
      pid: process.pid,
      uptimeSeconds: Math.round(process.uptime()),
      cpu: {
        userMicroseconds: cpu.user,
        systemMicroseconds: cpu.system,
      },
      memory: {
        heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
        heapTotalMb: Math.round(mem.heapTotal / 1024 / 1024),
        rssMb: Math.round(mem.rss / 1024 / 1024),
      },
      mcp: {
        // The built-in server runs in this process (no pid), so it is not counted as a child process.
        activeProcesses: mcpServers.filter((s) => s.status === 'connected' && s.pid !== undefined).length,
        totalConfigured: mcpServers.length,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err: unknown) {
    log.error('Health check failed', undefined, err);
    res.status(503).json({ status: 'error', db: 'disconnected' });
  }
});

// Production frontend build (npm run build's output) — served from the same process/port
// so `studyts start` needs no separate frontend server. Mounted after /api, legacy aliases, and /assets
// so those routes are never shadowed by the SPA catch-all below.
const DIST_DIR = path.resolve(PACKAGE_ROOT, 'dist');
// Under npm run dev (--dev) vite on 7300 is the app; serving a stale dist here made 7301 look like a second site.
const serveBuild = !process.argv.includes('--dev');
if (serveBuild) app.use(express.static(DIST_DIR));
app.get('*', (req, res, next) => {
  if (!serveBuild || req.path.startsWith('/api') || req.path.startsWith('/assets') || req.path.startsWith('/__')) return next();
  res.sendFile(path.join(DIST_DIR, 'index.html'), (err) => {
    if (err) next(err);
  });
});

// JSON 404 fallback for API and legacy editor routes so fetch callers never receive HTML
app.use((req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/__')) {
    return void res.status(404).json({ error: `Not found: ${req.method} ${req.path}` });
  }
  next();
});

// Global error handler
app.use(errorHandler);

// Pipe mode (installed app): no TCP port at all; tell the desktop app when ready over its parent port.
function listenOnPipe(path: string): Promise<Server> {
  return new Promise((resolve) => {
    const srv = app.listen(path, () => {
      log.info('StudyTS backend listening on a private pipe');
      (process as NodeJS.Process & { parentPort?: { postMessage(m: unknown): void } }).parentPort?.postMessage('ready');
      resolve(srv);
    });
    srv.on('error', (err: NodeJS.ErrnoException) => {
      log.error('Failed to listen on the private pipe', undefined, err);
      void log.flush().finally(() => process.exit(1));
    });
  });
}

// Fail loudly on port conflict to prevent orphan parallel backend instances.
function listenWithRetry(startPort: number): Promise<Server> {
  return new Promise((resolve) => {
    const port = Number(startPort);
    const srv = app.listen(port, '127.0.0.1', () => {
      log.info(`StudyTS backend running on http://localhost:${port}`, { port });
      // The one line a `npm run dev` terminal shows, so a missing backend is obvious at a glance.
      process.stdout.write(`[studyts] backend ready on http://localhost:${port}\n`);
      resolve(srv);
    });
    srv.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE') {
        log.error(`Port ${port} already in use — another StudyTS backend is likely already running. Run "npm stop" (or "npm run stop:dev") first.`);
      } else {
        log.error('Failed to bind backend port', undefined, err);
      }
      void log.flush().finally(() => process.exit(1));
    });
  });
}

const stopMcpBroker = await startMcpBroker(dbLease.marker, prisma);
const server = LISTEN_PIPE ? await listenOnPipe(LISTEN_PIPE) : await listenWithRetry(Number(PORT));
// After listening, so a slow disk never holds the app back from starting.
setImmediate(() => migrateLegacyAssets());
log.setShutdownHook(shutdown);

// Lifecycle handlers
let shutdownPromise: Promise<void> | undefined;
function shutdown(): Promise<void> {
  if (shutdownPromise) return shutdownPromise;
  if (debounceTimer) clearTimeout(debounceTimer);
  dataWatcher?.close();
  const brokerClosed = stopMcpBroker();
  shutdownPromise = gracefulShutdown(server, prisma, 5000, async () => {
    await Promise.all([brokerClosed, Promise.allSettled([...activeImports])]);
  });
  return shutdownPromise;
}

async function handleExitSignal(signal: string): Promise<void> {
  log.info(`Received ${signal}, shutting down...`);
  await shutdown();
  await log.flush();
  process.exit(0);
}

process.on('SIGTERM', () => handleExitSignal('SIGTERM'));
process.on('SIGINT', () => handleExitSignal('SIGINT'));

// Windows delivers no SIGTERM, so the desktop app asks for a clean stop over its parent port. That closes the MCP helper
// process and the database before this process exits, instead of the app killing it mid-write.
const desktopPort = (process as NodeJS.Process & { parentPort?: { on(event: 'message', listener: (message: { data?: unknown }) => void): void } }).parentPort;
desktopPort?.on('message', (message) => {
  if (message.data === 'shutdown') void handleExitSignal('the desktop app');
});
await mcpLinker.init({ prisma }).catch((err) => log.warn('Failed to initialize MCP linker', undefined, err));
