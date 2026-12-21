'use strict';

const { app, BrowserWindow, clipboard, dialog, ipcMain, protocol, screen, session, shell, utilityProcess } = require('electron');
const { autoUpdater } = require('electron-updater');
const fs = require('fs');
const path = require('path');
const { resolveDesktopHome, unpackedPath } = require('./paths.cjs');
const { workspaceBounds, toggleWorkspaceSize } = require('./workspaceWindow.cjs');
const { findFreePort } = require('./port.cjs');
const { runMigrations, cancelMigrations, needsMigration } = require('./migrate.cjs');
const { createShutdownController } = require('./processShutdown.cjs');
const { createPdfPreview } = require('./pdfPreview.cjs');
const { createUpdater } = require('./updater.cjs');
const { runMcpServer } = require('./mcpEntry.cjs');
const { createDesktopLog } = require('./desktopLog.cjs');
const { applyPendingRestore } = require('./dataBackup.cjs');
const {
  APP_ORIGIN, APP_SCHEME, createPipeEndpoint, createPipeForwarder, registerAppScheme, removeStaleSockets, usePipeTransport, waitForReadyMessage,
} = require('./appProtocol.cjs');
const { guardWebContents, installSessionSecurity, originOf } = require('./security.cjs');
const { createWindowStorageAccess, migrateOriginStorage } = require('./prefsMigration.cjs');

const HEALTH_POLL_MS = 250;
const HEALTH_TIMEOUT_MS = 30_000;
const SERVER_OUTPUT_TAIL_CHARS = 600;
const FIRST_UPDATE_CHECK_MS = 10_000;
const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
// A config file for an AI app is a few hundred bytes; anything far larger is not one.
const MAX_SAVED_CONFIG_CHARS = 64_000;

// AppImage and .deb installs cannot set the SUID bit on Chromium's sandbox helper, and Ubuntu 24.04 blocks
// unprivileged user namespaces, so the app would not start at all. The window only loads this app's own
// server (app:// in installed builds) and opens every other link in the system browser.
if (process.platform === 'linux') app.commandLine.appendSwitch('no-sandbox');

let mainWindow = null;
let splashWindow = null;
let serverProcess = null;
let serverOutput = '';
let quitting = false;
let cleanupDone = false;
let dataHome = null;
let desktopLog = null;

const shutdownController = createShutdownController({
  getServer: () => serverProcess,
  onBeforeShutdown: cancelMigrations,
});

// .logs/desktop.log under the data folder (userData until boot has resolved it).
function dlog() {
  if (!desktopLog) desktopLog = createDesktopLog(path.join(dataHome || resolveDesktopHome(app), '.logs'));
  return desktopLog;
}

function showSplash() {
  splashWindow = new BrowserWindow({ width: 360, height: 200, frame: false, resizable: false, show: true });
  const html = '<body style="margin:0;display:flex;align-items:center;justify-content:center;height:100vh;'
    + 'background:#010102;color:#f7f8f8;font:15px Inter,Arial,sans-serif">Starting StudyTs…</body>';
  splashWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}

async function waitForServer(port) {
  const deadline = Date.now() + HEALTH_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (!serverProcess) throw new Error(`The server stopped while starting. ${serverOutput.trim().slice(-SERVER_OUTPUT_TAIL_CHARS)}`);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (res.ok) return;
    } catch {
      // Not listening yet; keep polling until the deadline.
    }
    await new Promise((resolve) => setTimeout(resolve, HEALTH_POLL_MS));
  }
  throw new Error(`The server did not answer within ${HEALTH_TIMEOUT_MS / 1000}s. ${serverOutput.trim().slice(-SERVER_OUTPUT_TAIL_CHARS)}`);
}

// The server code runs from app.asar (Electron reads it transparently); its working folder must be a real one.
function startServer(packageRoot, env) {
  serverProcess = shutdownController.trackChild(utilityProcess.fork(path.join(app.getAppPath(), 'dist-server', 'index.mjs'), [], {
    cwd: packageRoot,
    env,
    stdio: 'pipe',
  }));
  const collect = (chunk) => { serverOutput = (serverOutput + chunk.toString()).slice(-4000); };
  serverProcess.stdout.on('data', collect);
  serverProcess.stderr.on('data', collect);
  dlog().info('Server process started', { pid: serverProcess.pid });
  serverProcess.once('exit', (code) => {
    serverProcess = null;
    const tail = serverOutput.trim().slice(-SERVER_OUTPUT_TAIL_CHARS);
    if (quitting) dlog().info('Server process stopped', { code });
    else dlog().error('Server process exited unexpectedly', { code, lastOutput: tail });
    // Not showErrorBox: it blocks the main process, so a logout or shutdown could not close the app behind it.
    if (!quitting && mainWindow) {
      const detail = `The background server exited (code ${code}).\n\n${tail}`;
      dialog.showMessageBox({ type: 'error', title: 'StudyTs stopped', message: 'StudyTs stopped', detail, buttons: ['Close'] })
        .finally(() => app.quit());
    }
  });
}

function openMainWindow(url) {
  mainWindow = new BrowserWindow({
    ...workspaceBounds(screen.getPrimaryDisplay().workArea),
    fullscreenable: false,
    resizable: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
    },
  });
  // The window never leaves its own origin; links to other sites open in the normal browser (https, http, mailto only).
  guardWebContents(mainWindow.webContents, {
    allowOrigin: originOf(url),
    openExternal: (target) => shell.openExternal(target),
    log: dlog().scoped('security'),
  });
  mainWindow.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    delete webPreferences.preload;
    delete webPreferences.preloadURL;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    try {
      const parsed = new URL(params.src);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') event.preventDefault();
    } catch {
      event.preventDefault();
    }
  });
  mainWindow.webContents.on('did-attach-webview', (_event, contents) => {
    contents.setWindowOpenHandler(({ url: target }) => {
      try {
        const parsed = new URL(target);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') shell.openExternal(target);
      } catch {
        // Ignore invalid URLs.
      }
      return { action: 'deny' };
    });
    contents.on('will-navigate', (event, target) => {
      try {
        const parsed = new URL(target);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') event.preventDefault();
      } catch {
        event.preventDefault();
      }
    });
  });
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.key !== 'F11' || input.isAutoRepeat) return;
    event.preventDefault();
    toggleWorkspaceSize(mainWindow, screen.getDisplayMatching(mainWindow.getBounds()).workArea);
  });
  mainWindow.once('ready-to-show', () => {
    if (splashWindow) splashWindow.close();
    splashWindow = null;
    mainWindow.show();
  });
  mainWindow.on('close', (event) => {
    if (cleanupDone) return;
    event.preventDefault();
    stopServer().finally(() => {
      cleanupDone = true;
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
    });
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
    if (!quitting) app.quit();
  });
  mainWindow.webContents.on('render-process-gone', (_e, details) => dlog().error('The window process stopped', { reason: details.reason, exitCode: details.exitCode }));
  mainWindow.on('unresponsive', () => dlog().warn('The window stopped responding'));
  mainWindow.on('responsive', () => dlog().info('The window responds again'));
  mainWindow.loadURL(url);
}

// Idempotent shutdown: closes the server and database handles, then terminates any surviving child process trees.
function stopServer() {
  quitting = true;
  return shutdownController.shutdown();
}

// An unpackaged run (npm run desktop:dev) has no update feed, so the updater only runs in installed builds.
function setupUpdater() {
  autoUpdater.logger = dlog().scoped('updater');
  const updater = createUpdater({
    autoUpdater,
    currentVersion: app.getVersion(),
    openExternal: (url) => shell.openExternal(url),
    onState: (state) => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('update:state', state);
    },
    beforeInstall: stopServer,
  });
  ipcMain.handle('update:state', () => updater.getState());
  ipcMain.handle('update:check', () => updater.check().catch(() => updater.getState()));
  ipcMain.handle('update:download', () => updater.download().catch(() => updater.getState()));
  ipcMain.handle('update:install', () => updater.installAndRestart());
  ipcMain.handle('update:open-page', () => updater.openReleasePage());
  // The MCP script now lives inside app.asar, which cannot be opened as a folder; show the app itself, which
  // is what client configs launch (`StudyTs --mcp`, see mcpEntry.cjs).
  ipcMain.handle('mcp:open-folder', async () => {
    shell.showItemInFolder(process.execPath);
    return { success: true };
  });
  // Settings > MCP > Set it up by hand: save a ready config file (.mcp.json, a Codex snippet) where the user picks.
  // A save dialog, not a browser download: Chromium renames a download that starts with a dot.
  ipcMain.handle('mcp:save-config', async (event, fileName, text) => {
    if (typeof fileName !== 'string' || typeof text !== 'string' || text.length > MAX_SAVED_CONFIG_CHARS) {
      return { success: false, error: 'Invalid file' };
    }
    const owner = BrowserWindow.fromWebContents(event.sender);
    const options = { defaultPath: path.join(app.getPath('home'), path.basename(fileName)) };
    const choice = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options);
    if (choice.canceled || !choice.filePath) return { success: false, canceled: true };
    try {
      fs.writeFileSync(choice.filePath, text.endsWith('\n') ? text : `${text}\n`, 'utf8');
      return { success: true, path: choice.filePath };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });
  if (!app.isPackaged) return;
  // A failed check is already reported to the window by the updater's error event.
  const runCheck = () => updater.check().catch((err) => dlog().scoped('updater').warn('Update check failed', undefined, err));
  setTimeout(runCheck, FIRST_UPDATE_CHECK_MS);
  setInterval(runCheck, UPDATE_CHECK_INTERVAL_MS);
}

// Installed builds talk over a private pipe; unpackaged runs (or STUDYTS_TRANSPORT=tcp) over a free local port.
async function chooseTransport(env) {
  if (!usePipeTransport({ isPackaged: app.isPackaged })) {
    const port = await findFreePort();
    env.BACKEND_PORT = String(port);
    return { pipe: null, port };
  }
  const pipe = createPipeEndpoint();
  Object.assign(env, { STUDYTS_LISTEN_PIPE: pipe.pipePath, STUDYTS_PIPE_TOKEN: pipe.token });
  // Socket files left by a run that crashed or was killed are removed in the background.
  removeStaleSockets({ keep: pipe.pipePath })
    .then((removed) => { if (removed.length) dlog().info('Removed stale sockets', { count: removed.length }); })
    .catch(() => {});
  return { pipe, port: null };
}

// Startup never migrates on its own. When the database is missing or behind, the user decides: the update runs here,
// under the maintenance lease (it refuses to start while another StudyTs or MCP process owns the file), or the app
// quits and `StudyTs.exe --migrate-db` can be run later.
async function ensureDatabaseReady(packageRoot, env, dbFile) {
  const onSpawn = shutdownController.trackChild;
  if (!(await needsMigration({ packageRoot, env, dbFile, onSpawn }))) return;
  if (splashWindow && !splashWindow.isDestroyed()) splashWindow.hide();
  const { response } = await dialog.showMessageBox({
    type: 'question',
    title: 'StudyTs database update',
    message: 'The StudyTs database needs a one-time update.',
    detail: 'Close any AI app (Claude, Codex) that uses StudyTs first. Your data is kept.',
    buttons: ['Update now', 'Quit'],
    defaultId: 0,
    cancelId: 1,
  });
  if (response !== 0) {
    quitting = true;
    app.quit();
    return;
  }
  if (splashWindow && !splashWindow.isDestroyed()) splashWindow.show();
  await runMigrations({ packageRoot, env, dbFile, onSpawn });
}

async function boot() {
  const home = resolveDesktopHome(app);
  dataHome = home;
  fs.mkdirSync(home, { recursive: true });
  const started = Date.now();
  dlog().info('StudyTs starting', { version: app.getVersion(), platform: `${process.platform} ${process.arch}`, electron: process.versions.electron, packaged: app.isPackaged });
  showSplash();
  // A backup chosen in Settings > Storage > Restore is swapped in here, before the database is opened or migrated.
  const restoreLog = dlog().scoped('restore');
  applyPendingRestore(home, { log: (line) => restoreLog.info(line) });

  const packageRoot = unpackedPath(app.getAppPath());
  const dbFile = path.join(home, 'studyts.db').replace(/\\/g, '/');
  const env = {
    ...process.env,
    STUDYTS_HOME: home,
    DATABASE_URL: `file:${dbFile}`,
    STUDYTS_DESKTOP: '1',
    STUDYTS_DESKTOP_PACKAGED: app.isPackaged ? '1' : '0',
    STUDYTS_NODE_BIN: process.execPath,
    NODE_ENV: 'production',
  };
  const { pipe, port } = await chooseTransport(env);
  if (quitting) return;

  await ensureDatabaseReady(packageRoot, env, dbFile);
  if (quitting) return;
  if (pipe) await movePrefsToAppOrigin();
  if (quitting) return;
  startServer(packageRoot, env);
  if (pipe) await startAppProtocol(pipe);
  else await waitForServer(port);
  if (quitting) return;
  dlog().info('Server ready', { transport: pipe ? 'pipe' : 'tcp', port, startMs: Date.now() - started });
  openMainWindow(pipe ? `${APP_ORIGIN}/` : `http://127.0.0.1:${port}`);
  setupUpdater();
}

// Must finish before startAppProtocol, which takes over the app scheme from the blank page served here.
function movePrefsToAppOrigin() {
  return migrateOriginStorage({
    userDataDir: app.getPath('userData'),
    openAccess: () => createWindowStorageAccess({
      BrowserWindow, protocol, session: session.defaultSession, appScheme: APP_SCHEME, appOrigin: APP_ORIGIN,
    }),
    log: dlog().scoped('prefs'),
  });
}

// Waits for the server's ready message, then serves app:// from its pipe. The token never reaches the page.
async function startAppProtocol({ pipePath, token }) {
  const describeExit = () => serverOutput.trim().slice(-SERVER_OUTPUT_TAIL_CHARS);
  if (!serverProcess) throw new Error(`The server stopped while starting. ${describeExit()}`);
  await waitForReadyMessage(serverProcess, { timeoutMs: HEALTH_TIMEOUT_MS, describeExit });
  const forward = createPipeForwarder({
    pipePath,
    token,
    isAvailable: () => Boolean(serverProcess) && !quitting,
    log: dlog().scoped('transport'),
  });
  protocol.handle(APP_SCHEME, forward);
}

// Export PDF and Print: the page is printed to a PDF here and shown in a preview window (see pdfPreview.cjs).
function registerQuit() {
  // The Shut down button. app.quit() goes through before-quit, which stops the server cleanly first.
  ipcMain.handle('app:quit', () => app.quit());
  ipcMain.handle('app:open-external', (_event, target) => {
    try {
      const parsed = new URL(target);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') {
        return shell.openExternal(target);
      }
    } catch {
      // Ignore invalid URLs.
    }
    return undefined;
  });
  ipcMain.handle('clipboard:write-text', (event, text) => {
    if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame || typeof text !== 'string') {
      throw new Error('Clipboard request rejected');
    }
    clipboard.writeText(text);
  });
  // Settings > Storage > Restore: start again so the staged backup is applied before the database opens.
  ipcMain.handle('app:relaunch', () => {
    app.relaunch();
    app.quit();
  });
}

function registerPdfPreview() {
  const preview = createPdfPreview({ BrowserWindow, shell, tempDir: app.getPath('temp'), log: dlog().scoped('pdf') });
  ipcMain.handle('pdf:preview', async (event, title) => {
    try {
      await preview(event.sender, typeof title === 'string' ? title : '');
      return { ok: true };
    } catch (err) {
      dlog().scoped('pdf').warn('PDF preview failed', undefined, err);
      return { ok: false, error: err.message };
    }
  });
}

if (process.argv.includes('--migrate-db')) {
  app.whenReady().then(async () => {
    const home = resolveDesktopHome(app);
    const packageRoot = unpackedPath(app.getAppPath());
    await runMigrations({ packageRoot, env: { ...process.env, DATABASE_URL: `file:${path.join(home, 'studyts.db')}` } });
    app.exit(0);
  }).catch((err) => {
    console.error(err.message);
    dialog.showErrorBox('StudyTs database setup failed', err.message);
    app.exit(1);
  });
} else if (process.argv.includes('--mcp')) {
  // No window in MCP mode, so no separate GPU process (about 120 MB for every AI app that starts StudyTs).
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('in-process-gpu');
  runMcpServer(app).catch((err) => {
    dlog().scoped('mcp').error('StudyTs MCP failed to start', undefined, err);
    app.exit(1);
  });
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  registerAppScheme(protocol);
  app.on('web-contents-created', (_e, contents) => contents.on('will-attach-webview', (event) => event.preventDefault()));
  app.on('second-instance', () => {
    const window = mainWindow?.isVisible() || mainWindow?.isMinimized() ? mainWindow : splashWindow;
    if (!window || window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  // Quit only after shutdown completes, guarding against re-entrant quit loops.
  function handleQuitEvent(event) {
    if (cleanupDone) return;
    event.preventDefault();
    stopServer().finally(() => {
      cleanupDone = true;
      app.quit();
    });
  }
  app.on('before-quit', handleQuitEvent);
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', handleQuitEvent);
  process.once('SIGINT', () => app.quit());
  process.once('SIGTERM', () => app.quit());
  process.once('SIGHUP', () => app.quit());
  app.on('child-process-gone', (_e, details) => {
    if (details.reason !== 'clean-exit') dlog().warn('A helper process stopped', { type: details.type, reason: details.reason, exitCode: details.exitCode });
  });
  process.on('uncaughtExceptionMonitor', (err) => dlog().fatal('Uncaught error in the desktop shell', undefined, err));
  let crashing = false;
  // A crash of the shell must not leave the server or tracked children running.
  process.on('uncaughtException', () => {
    if (crashing) return;
    crashing = true;
    stopServer().finally(() => {
      cleanupDone = true;
      app.exit(1);
    });
  });
  process.on('unhandledRejection', (reason) => dlog().error('Unhandled promise rejection in the desktop shell', undefined, reason));
  app.whenReady().then(() => {
    installSessionSecurity(session.defaultSession);
    registerPdfPreview();
    registerQuit();
    return boot();
  }).catch((err) => {
    if (quitting) return;
    dlog().fatal('StudyTs could not start', undefined, err);
    dialog.showErrorBox('StudyTs could not start', `${err.message}\n\nLogs: ${path.join(dataHome || app.getPath('userData'), '.logs')}`);
    app.quit();
  });
}
