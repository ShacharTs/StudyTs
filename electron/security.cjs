'use strict';

// Hardening for the installed app: a Content-Security-Policy on app:// pages, navigation guards, and a scheme
// allowlist for links that leave the app.

const { APP_ORIGIN } = require('./appProtocol.cjs');

// Link lessons embed any https page, AI providers and the router live on other hosts, so the policy fences the
// dangerous directives (scripts, plugins, base, forms, framing) and leaves media, fetch and frames open to web hosts.
const CSP_DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  'img-src * data: blob:',
  'media-src * data: blob:',
  "connect-src 'self' http: https: ws: wss: data: blob:",
  "frame-src 'self' https: data: blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
];
const CSP = CSP_DIRECTIVES.join('; ');

const EXTERNAL_SCHEMES = new Set(['https:', 'http:', 'mailto:']);
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

// Only these schemes may leave the app through the system. file:, javascript:, app: and custom handlers never do.
function isSafeExternalUrl(raw) {
  try {
    return EXTERNAL_SCHEMES.has(new URL(raw).protocol);
  } catch {
    return false;
  }
}

// Compared as scheme + host, since URL.origin is "null" for custom schemes outside Chromium.
function originOf(raw) {
  const url = new URL(raw);
  return url.origin === 'null' ? `${url.protocol}//${url.host}` : url.origin;
}

function isAppUrl(raw) {
  try {
    return originOf(raw) === APP_ORIGIN;
  } catch {
    return false;
  }
}

// Policy for the app's own pages. An enforced-policy switch: set STUDYTS_CSP=report-only to test a build.
function cspHeaderName(env = process.env) {
  return env.STUDYTS_CSP === 'report-only' ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy';
}

function addCspHeader(details, env = process.env) {
  if (!isAppUrl(details.url)) return details.responseHeaders;
  const headers = { ...details.responseHeaders };
  for (const key of Object.keys(headers)) if (/^content-security-policy/i.test(key)) delete headers[key];
  headers[cspHeaderName(env)] = [CSP];
  return headers;
}

// The page (app://studyts) calls a local AI router on 127.0.0.1 directly. That router does not know the new origin, so
// loopback answers get the CORS headers for it; any other origin or host is left exactly as the host sent it.
function allowAppOriginOnLoopback(details) {
  const headers = { ...details.responseHeaders };
  let host;
  try {
    host = new URL(details.url).hostname;
  } catch {
    return null;
  }
  const origin = details.requestHeaders?.Origin || details.referrer;
  if (!LOOPBACK_HOSTS.has(host) || !origin || !origin.startsWith(APP_ORIGIN)) return null;
  for (const key of Object.keys(headers)) if (/^access-control-allow-/i.test(key)) delete headers[key];
  headers['Access-Control-Allow-Origin'] = [APP_ORIGIN];
  headers['Access-Control-Allow-Headers'] = ['*'];
  headers['Access-Control-Allow-Methods'] = ['GET, POST, PUT, PATCH, DELETE, OPTIONS'];
  return headers;
}

// YouTube's player refuses to play (Error 153) when its embed page arrives with no Referer. The page lives on app://, whose
// address Chromium never sends to https sites, so the embed request is given the app's id as an https Referer, as YouTube
// asks embedding apps to do. Only the embed page itself is touched; every other request keeps its own headers.
const YOUTUBE_EMBED_URLS = ['https://www.youtube-nocookie.com/embed/*', 'https://www.youtube.com/embed/*'];
const APP_REFERER = 'https://com.shacharts.studyts/';

function withEmbedReferer(requestHeaders) {
  const hasReferer = Object.keys(requestHeaders).some((key) => key.toLowerCase() === 'referer');
  return hasReferer ? requestHeaders : { ...requestHeaders, Referer: APP_REFERER };
}

function installSessionSecurity(session, env = process.env) {
  session.webRequest.onBeforeSendHeaders({ urls: YOUTUBE_EMBED_URLS }, (details, callback) => {
    callback({ requestHeaders: withEmbedReferer(details.requestHeaders) });
  });
  session.webRequest.onHeadersReceived((details, callback) => {
    if (isAppUrl(details.url)) return callback({ responseHeaders: addCspHeader(details, env) });
    const cors = allowAppOriginOnLoopback(details);
    if (!cors) return callback({});
    const preflight = details.method === 'OPTIONS';
    return callback({ responseHeaders: cors, ...(preflight ? { statusLine: 'HTTP/1.1 204 No Content' } : {}) });
  });
  // No camera, microphone, geolocation, notifications or similar prompts: the app never uses them.
  // Fullscreen is the one exception, so an embedded video's fullscreen button works.
  session.setPermissionRequestHandler((_wc, permission, callback) => callback(permission === 'fullscreen'));
  session.setPermissionCheckHandler((_wc, permission) => permission === 'fullscreen');
}

// A window stays on the page it was given. Navigation to anywhere else is blocked, and web links open in the browser.
function guardWebContents(webContents, { allowOrigin, openExternal, log = console }) {
  const allowed = (url) => {
    try {
      return originOf(url) === allowOrigin;
    } catch {
      return false;
    }
  };
  const route = (url) => {
    if (isSafeExternalUrl(url)) openExternal(url);
    else log.warn(`Blocked a link with an unsupported scheme: ${String(url).slice(0, 40)}`);
  };
  webContents.on('will-navigate', (event, url) => {
    if (allowed(url)) return;
    event.preventDefault();
    route(url);
  });
  webContents.on('will-redirect', (event, url) => {
    if (!allowed(url)) event.preventDefault();
  });
  webContents.setWindowOpenHandler(({ url }) => {
    route(url);
    return { action: 'deny' };
  });
}

module.exports = {
  CSP, addCspHeader, allowAppOriginOnLoopback, guardWebContents, installSessionSecurity, isAppUrl, isSafeExternalUrl, originOf,
};
