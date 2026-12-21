'use strict';

const fs = require('fs');
const path = require('path');

// The desktop shell's log, .logs/desktop.log, in the same readable format as the server's run log
// (src/core/shared/logFormat.ts), so Settings → Logs reads both. The shell has no console in an installed app,
// so this file is the only place a failed start, a server exit or a failed update check can be read afterwards.

const MAX_BYTES = 2 * 1024 * 1024;
const LABEL = { debug: 'DEBUG', info: 'INFO ', warn: 'WARN ', error: 'ERROR', fatal: 'CRASH' };
const MAX_CAUSES = 5;
const SECRET = /\b(sk-ant-|sk-|AIza|gh[pousr]_)[\w-]{12,}/g;

const stamp = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
const mask = (text) => String(text).replace(SECRET, '$1[REDACTED]');

function errorHead(current) {
  if (!(current instanceof Error)) return String(current);
  return `${current.name}: ${current.message}${current.code ? `  [code ${current.code}]` : ''}`;
}

// The first stack frames of an error, indented under its head line.
function stackFrames(error) {
  return (error.stack || '').split('\n').filter((l) => l.trim().startsWith('at ')).slice(0, 12).map((frame) => `      ${frame.trim()}`);
}

function errorLines(err) {
  const lines = [];
  let current = err;
  for (let depth = 0; depth <= MAX_CAUSES && current !== undefined && current !== null; depth++) {
    lines.push(`    ${depth === 0 ? 'error' : 'caused by'}: ${errorHead(current)}`);
    if (current instanceof Error) lines.push(...stackFrames(current));
    current = current instanceof Error ? current.cause : undefined;
  }
  return lines;
}

function formatEntry(level, area, msg, fields, err) {
  const lines = [`${stamp()}  ${LABEL[level]}  [${area}] ${String(msg).replace(/\r?\n/g, ' ')}`];
  for (const [key, value] of Object.entries(fields || {})) {
    if (value === undefined) continue;
    lines.push(`    ${key}: ${(typeof value === 'string' ? value : JSON.stringify(value)).replace(/\r?\n/g, '\\n')}`);
  }
  if (err !== undefined) lines.push(...errorLines(err));
  return mask(lines.join('\n'));
}

function rollOver(file) {
  try {
    if (fs.statSync(file).size > MAX_BYTES) fs.renameSync(file, file.replace(/\.log$/, '.1.log'));
  } catch {
    // No file yet.
  }
}

// { debug, info, warn, error, scoped(area) }; electron-updater takes `scoped('updater')` as its logger.
function createDesktopLog(logDir, area = 'desktop') {
  const file = path.join(logDir, 'desktop.log');
  let ready = false;
  const write = (level, scope, msg, fields, err) => {
    // electron-updater passes an Error or a string as the message.
    const isErr = msg instanceof Error;
    const text = formatEntry(level, scope, isErr ? msg.message : msg, fields, isErr ? msg : err);
    try {
      if (!ready) {
        fs.mkdirSync(logDir, { recursive: true });
        rollOver(file);
        ready = true;
      }
      fs.appendFileSync(file, `${text}\n`);
    } catch (writeErr) {
      process.stderr.write(`[logging] could not write ${file}: ${writeErr.message}\n`);
    }
    if (level === 'error' || level === 'fatal') process.stderr.write(`${text}\n`);
  };
  const scoped = (scope) => ({
    debug: (msg, fields) => write('debug', scope, msg, fields),
    info: (msg, fields) => write('info', scope, msg, fields),
    warn: (msg, fields, err) => write('warn', scope, msg, fields, err),
    error: (msg, fields, err) => write('error', scope, msg, fields, err),
    fatal: (msg, fields, err) => write('fatal', scope, msg, fields, err),
  });
  return { ...scoped(area), scoped, file };
}

module.exports = { createDesktopLog, formatEntry };
