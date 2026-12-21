'use strict';

// Installed app transport: the window loads app://studyts/, and main forwards each request to the server's
// private pipe (Windows named pipe / Unix socket) with the per-launch token. No TCP port is opened.

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { Readable } = require('stream');

const APP_SCHEME = 'app';
const APP_HOST = 'studyts';
const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;
const TOKEN_HEADER = 'x-studyts-token';
const READY_TIMEOUT_MS = 30_000;
// Statuses whose Response must not carry a body.
const NULL_BODY_STATUSES = new Set([101, 103, 204, 205, 304]);
// Hop-by-hop headers belong to one connection, so they are not passed on.
const HOP_HEADERS = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'proxy-connection', 'te', 'trailer']);

// Must run before app 'ready'. No bypassCSP and no corsEnabled: the page gets ordinary same-origin rules.
function registerAppScheme(protocol) {
  protocol.registerSchemesAsPrivileged([{
    scheme: APP_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true },
  }]);
}

// A fresh pipe path and token per launch. The Unix socket lives in tmp, kept short for the macOS 104-char limit.
function createPipeEndpoint({ platform = process.platform, tmpDir = os.tmpdir() } = {}) {
  const id = crypto.randomBytes(8).toString('hex');
  const pipePath = platform === 'win32' ? `\\\\.\\pipe\\studyts-${id}` : path.join(tmpDir, `studyts-${id}.sock`);
  return { pipePath, token: crypto.randomBytes(32).toString('hex') };
}

const SOCKET_NAME = /^studyts-[0-9a-f]+\.sock$/;
const PROBE_TIMEOUT_MS = 500;

// True when nothing answers on the socket file (its app was killed or crashed before it could remove it).
function isDeadSocket(socketPath, connect = net.createConnection) {
  return new Promise((resolve) => {
    const probe = connect(socketPath);
    const done = (dead) => { probe.destroy(); resolve(dead); };
    probe.setTimeout(PROBE_TIMEOUT_MS, () => done(false));
    probe.once('connect', () => done(false));
    probe.once('error', (err) => done(err.code === 'ECONNREFUSED' || err.code === 'ENOENT'));
  });
}

// A crashed or killed app leaves its socket file in tmp. Removes those of earlier runs; live ones (another data
// folder's app) answer and stay. Windows named pipes vanish with their process, so there is nothing to do.
function listSockets(tmpDir, keep) {
  try {
    return fs.readdirSync(tmpDir).filter((name) => SOCKET_NAME.test(name) && path.join(tmpDir, name) !== keep);
  } catch {
    return [];
  }
}

function tryUnlink(file) {
  try {
    fs.unlinkSync(file);
    return true;
  } catch {
    // Another user's file in a shared tmp, or already gone: not ours to remove.
    return false;
  }
}

// `keep` is this launch's own socket, which may not be listening yet.
async function removeStaleSockets({ keep = '', platform = process.platform, tmpDir = os.tmpdir(), isDead = isDeadSocket } = {}) {
  if (platform === 'win32') return [];
  const removed = [];
  for (const name of listSockets(tmpDir, keep)) {
    const file = path.join(tmpDir, name);
    if ((await isDead(file)) && tryUnlink(file)) removed.push(name);
  }
  return removed;
}

function forwardHeaders(webHeaders, token) {
  const out = {};
  webHeaders.forEach((value, key) => {
    if (!HOP_HEADERS.has(key) && key !== TOKEN_HEADER) out[key] = value;
  });
  out.host = APP_HOST;
  out[TOKEN_HEADER] = token;
  return out;
}

function responseHeaders(rawHeaders) {
  const headers = new Headers();
  for (let i = 0; i < rawHeaders.length; i += 2) {
    const key = rawHeaders[i];
    if (!HOP_HEADERS.has(key.toLowerCase())) headers.append(key, rawHeaders[i + 1]);
  }
  return headers;
}

function plainResponse(status, message) {
  return new Response(JSON.stringify({ error: message }), { status, headers: { 'content-type': 'application/json' } });
}

// Turns one app:// request into an HTTP request on the pipe and streams the reply back.
// isAvailable() is false while the server is starting or stopping, so those requests get a clean 503.
function createPipeForwarder({ pipePath, token, isAvailable = () => true, log }) {
  return function forward(request) {
    const url = new URL(request.url);
    if (url.host !== APP_HOST) return Promise.resolve(plainResponse(404, 'Unknown app host'));
    if (!isAvailable()) return Promise.resolve(plainResponse(503, 'StudyTs is not running'));
    return new Promise((resolve) => {
      let settled = false;
      const finish = (response) => {
        if (settled) return;
        settled = true;
        resolve(response);
      };
      const upstream = http.request({
        socketPath: pipePath,
        method: request.method,
        path: `${url.pathname}${url.search}`,
        headers: forwardHeaders(request.headers, token),
      }, (res) => {
        const status = res.statusCode || 502;
        const noBody = request.method === 'HEAD' || NULL_BODY_STATUSES.has(status);
        if (noBody) res.resume();
        finish(new Response(noBody ? null : Readable.toWeb(res), {
          status,
          statusText: res.statusMessage,
          headers: responseHeaders(res.rawHeaders),
        }));
      });
      upstream.on('error', (err) => {
        log?.warn('A request to the server failed', { method: request.method, path: url.pathname }, err);
        finish(plainResponse(503, 'StudyTs server is not reachable'));
      });
      // The page cancelled (navigation, closed stream): stop the server side too.
      request.signal?.addEventListener('abort', () => upstream.destroy(), { once: true });
      if (request.body && request.method !== 'GET' && request.method !== 'HEAD') {
        Readable.fromWeb(request.body).on('error', (err) => upstream.destroy(err)).pipe(upstream);
      } else {
        upstream.end();
      }
    });
  };
}

// The server posts 'ready' on its parent port once it listens on the pipe.
function waitForReadyMessage(child, { timeoutMs = READY_TIMEOUT_MS, describeExit = () => '' } = {}) {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      child.off('message', onMessage);
      child.off('exit', onExit);
    };
    const onMessage = (message) => {
      if (message !== 'ready') return;
      cleanup();
      resolve();
    };
    const onExit = () => {
      cleanup();
      reject(new Error(`The server stopped while starting. ${describeExit()}`));
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`The server did not answer within ${timeoutMs / 1000}s. ${describeExit()}`));
    }, timeoutMs);
    child.on('message', onMessage);
    child.once('exit', onExit);
  });
}

// Pipe for installed builds. STUDYTS_TRANSPORT=tcp gets a user running again if the pipe fails on their machine;
// STUDYTS_TRANSPORT=pipe tries the pipe in an unpackaged run.
function usePipeTransport({ isPackaged, env = process.env }) {
  if (env.STUDYTS_TRANSPORT === 'tcp') return false;
  if (env.STUDYTS_TRANSPORT === 'pipe') return true;
  return isPackaged;
}

module.exports = {
  APP_ORIGIN,
  APP_SCHEME,
  TOKEN_HEADER,
  createPipeEndpoint,
  removeStaleSockets,
  createPipeForwarder,
  registerAppScheme,
  usePipeTransport,
  waitForReadyMessage,
};
