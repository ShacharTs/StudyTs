'use strict';

const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream/promises');
const { Readable, Transform } = require('stream');
const { execFileSync } = require('child_process');
const { DEFAULT_ALLOWED_DOWNLOAD_HOSTS } = require('./updateConfig.cjs');

function assertDownloadAllowed(rawUrl, allowedHosts) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid download URL: ${rawUrl}`);
  }

  if (parsed.protocol !== 'https:') {
    throw new Error(`Insecure download protocol: ${parsed.protocol}`);
  }

  // Only the standard https port (443, which URL reports as ''); any other port is refused.
  if (parsed.port !== '') {
    throw new Error(`Download port ${parsed.port} is not allowed; only the standard https port is`);
  }

  if (Array.isArray(allowedHosts) && allowedHosts.length > 0) {
    const hostname = parsed.hostname.toLowerCase();
    const isAllowed = allowedHosts.some((h) => hostname === h.toLowerCase() || hostname.endsWith(`.${h.toLowerCase()}`));
    if (!isAllowed) {
      throw new Error(`Download host '${hostname}' is not in the allowed hosts list`);
    }
  }
}

// A pass-through stream that fails once more than maxBytes have gone through it.
function createSizeLimiter(maxBytes) {
  let totalBytes = 0;
  const stream = new Transform({
    transform(chunk, encoding, callback) {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        callback(new Error(`Download exceeded maximum allowed size of ${maxBytes} bytes`));
        return;
      }
      callback(null, chunk);
    },
  });
  return { stream, total: () => totalBytes };
}

// Streams the body through the size limit into tmpFile, or reads it whole when there is no stream. Returns the byte count.
async function writeBody(response, tmpFile, maxBytes) {
  const webStream = response.body;
  const nodeStream = webStream && typeof webStream.getReader === 'function' ? Readable.fromWeb(webStream) : webStream;

  if (nodeStream) {
    const limiter = createSizeLimiter(maxBytes);
    const fileOut = fs.createWriteStream(tmpFile);
    await pipeline(nodeStream, limiter.stream, fileOut);
    return limiter.total();
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > maxBytes) {
    throw new Error(`Download exceeded maximum allowed size of ${maxBytes} bytes`);
  }
  fs.writeFileSync(tmpFile, buffer);
  return buffer.length;
}

function removeQuietly(file) {
  try {
    if (fs.existsSync(file)) fs.rmSync(file, { force: true });
  } catch {
    // ignore
  }
}

// The archive and every redirect it goes through must be https on an allowed host (GitHub by default).
async function downloadZip({
  url,
  destFile,
  maxBytes = 200 * 1024 * 1024,
  fetchFn = fetch,
  timeoutMs = 30000,
  allowedHosts = DEFAULT_ALLOWED_DOWNLOAD_HOSTS,
}) {
  assertDownloadAllowed(url, allowedHosts);

  const destParent = path.dirname(destFile);
  if (!fs.existsSync(destParent)) {
    fs.mkdirSync(destParent, { recursive: true });
  }

  const tmpFile = `${destFile}.${process.pid}.tmp`;
  const response = await fetchFn(url, {
    method: 'GET',
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    throw new Error(`Download failed with status ${response.status}: ${response.statusText}`);
  }

  // Check final URL in case of redirects
  if (response.url) {
    assertDownloadAllowed(response.url, allowedHosts);
  }

  try {
    const totalBytes = await writeBody(response, tmpFile, maxBytes);
    fs.renameSync(tmpFile, destFile);
    return totalBytes;
  } catch (err) {
    removeQuietly(tmpFile);
    throw err;
  }
}

function extractZip(zipFile, destDir, { platform = process.platform, run = execFileSync } = {}) {
  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true });
  }

  if (platform === 'win32' || platform === 'darwin') {
    run('tar', ['-xf', zipFile, '-C', destDir], { stdio: ['ignore', 'pipe', 'pipe'] });
  } else {
    run('unzip', ['-q', zipFile, '-d', destDir], { stdio: ['ignore', 'pipe', 'pipe'] });
  }
}

function findExtractedRoot(destDir) {
  const entries = fs.readdirSync(destDir, { withFileTypes: true });
  if (entries.length === 1 && entries[0].isDirectory()) {
    return path.join(destDir, entries[0].name);
  }
  if (entries.length === 0) {
    throw new Error('Extracted zip archive is empty');
  }
  return destDir;
}

function assertInsideDir(baseDir, targetPath) {
  const relative = path.relative(baseDir, targetPath);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`Path '${targetPath}' escapes base directory '${baseDir}'`);
  }
}

// A rule ending in '/' covers that folder and everything in it; any other rule is one exact path.
function matchesPreserveRule(normRel, rule) {
  const normRule = rule.replace(/\\/g, '/');
  if (normRule.endsWith('/')) {
    return normRel.startsWith(normRule) || normRel === normRule.slice(0, -1);
  }
  return normRel === normRule;
}

function isPreserved(rel, config = {}, existsInRoot = false) {
  const normRel = rel.replace(/\\/g, '/');

  if (Array.isArray(config.preserve) && config.preserve.some((rule) => matchesPreserveRule(normRel, rule))) {
    return true;
  }

  // User content folders keep files the user already has but still receive new ones.
  if (Array.isArray(config.userContentDirs)) {
    return config.userContentDirs.some((udir) => normRel.startsWith(udir.replace(/\\/g, '/')) && existsInRoot);
  }

  return false;
}

// On Windows an antivirus scan or an open handle briefly locks a file; waiting a moment usually clears it.
const LOCK_RETRY_CODES = new Set(['EBUSY', 'EPERM', 'EACCES']);
const LOCK_RETRY_ATTEMPTS = 5;
const LOCK_RETRY_DELAY_MS = 100;

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function retryWhenLocked(operation, { attempts = LOCK_RETRY_ATTEMPTS, delayMs = LOCK_RETRY_DELAY_MS, sleep = sleepSync } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return operation();
    } catch (err) {
      if (!LOCK_RETRY_CODES.has(err && err.code) || attempt >= attempts) throw err;
      sleep(delayMs * attempt);
    }
  }
}

// Keeps a copy of the file about to be overwritten at backupDir/code/<rel>.
function backUpBeforeOverwrite(destPath, backupDir, rel) {
  const backupPath = path.join(backupDir, 'code', rel);
  const backupParent = path.dirname(backupPath);
  if (!fs.existsSync(backupParent)) {
    fs.mkdirSync(backupParent, { recursive: true });
  }
  fs.copyFileSync(destPath, backupPath);
}

// One staged file's place in the install, or null when the install keeps its own copy (preserved).
function planStagedFile({ srcPath, stagedRoot, root, config }) {
  const rel = path.relative(stagedRoot, srcPath).replace(/\\/g, '/');
  const destPath = path.join(root, rel);
  assertInsideDir(root, destPath);

  const exists = fs.existsSync(destPath);
  if (isPreserved(rel, config, exists)) {
    return null;
  }
  return { srcPath, rel, destPath, exists };
}

// Every staged file to copy, in walk order, with nothing written yet.
function planStagedTree({ stagedRoot, root, config }) {
  const plan = [];
  const walk = (currentDir) => {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const srcPath = path.join(currentDir, entry.name);
      assertInsideDir(stagedRoot, srcPath);

      if (entry.isDirectory()) {
        walk(srcPath);
      } else if (entry.isFile()) {
        const item = planStagedFile({ srcPath, stagedRoot, root, config });
        if (item) plan.push(item);
      }
    }
  };
  walk(stagedRoot);
  return plan;
}

// Copies one planned file over the install, backing up the file it replaces first.
function copyStagedFile({ srcPath, rel, destPath, exists }, backupDir) {
  const destDir = path.dirname(destPath);
  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true });
  }

  if (exists && backupDir) backUpBeforeOverwrite(destPath, backupDir, rel);

  const tmp = `${destPath}.update.tmp`;
  retryWhenLocked(() => {
    fs.copyFileSync(srcPath, tmp);
    fs.renameSync(tmp, destPath);
  });
}

// Copies the staged release over the install. The full created/overwritten lists go to onPlan before
// the first file is written, so a copy that fails or is cut short halfway can still be rolled back.
function applyStagedTree({ stagedRoot, root, config = {}, backupDir, onPlan }) {
  const plan = planStagedTree({ stagedRoot, root, config });
  const created = plan.filter((item) => !item.exists).map((item) => item.rel);
  const overwritten = plan.filter((item) => item.exists).map((item) => item.rel);
  if (onPlan) onPlan({ created, overwritten });

  for (const item of plan) {
    copyStagedFile(item, backupDir);
  }
  return { created, overwritten };
}

function removeCreatedFiles(root, created) {
  for (const rel of created) {
    removeQuietly(path.join(root, rel));
  }
}

function putBackOverwrittenFiles(root, backupDir, overwritten) {
  for (const rel of overwritten) {
    const backedUp = path.join(backupDir, 'code', rel);
    const target = path.join(root, rel);
    if (fs.existsSync(backedUp)) {
      const parent = path.dirname(target);
      if (!fs.existsSync(parent)) fs.mkdirSync(parent, { recursive: true });
      fs.copyFileSync(backedUp, target);
    }
  }
}

function restoreCode({ root, backupDir, created = [], overwritten = [] }) {
  removeCreatedFiles(root, created);
  if (backupDir) {
    putBackOverwrittenFiles(root, backupDir, overwritten);
  }
}

module.exports = {
  assertDownloadAllowed,
  downloadZip,
  extractZip,
  findExtractedRoot,
  isPreserved,
  retryWhenLocked,
  applyStagedTree,
  restoreCode,
};
