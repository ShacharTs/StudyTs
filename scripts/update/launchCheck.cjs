'use strict';

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { readUpdateConfig } = require('./updateConfig.cjs');
const { checkForUpdate } = require('./checkForUpdate.cjs');
const { applyUpdate, recoverInterrupted } = require('./applyUpdate.cjs');
const { writeFileAtomic } = require('../writeFileAtomic.cjs');

function stateFilePath(stateDir) {
  return path.join(stateDir, 'state.json');
}

function readUpdateState(stateDir) {
  try {
    return JSON.parse(fs.readFileSync(stateFilePath(stateDir), 'utf8'));
  } catch {
    return {};
  }
}

function writeUpdateState(stateDir, state) {
  if (!fs.existsSync(stateDir)) {
    fs.mkdirSync(stateDir, { recursive: true });
  }
  writeFileAtomic(stateFilePath(stateDir), JSON.stringify(state, null, 2));
}

function defaultAsk(question, timeoutMs = 15000) {
  if (!process.stdin.isTTY) return Promise.resolve(false);

  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    const timer = setTimeout(() => {
      rl.close();
      process.stdout.write('\n');
      resolve(false);
    }, timeoutMs);

    rl.question(`${question} [y/N]: `, (answer) => {
      clearTimeout(timer);
      rl.close();
      const clean = (answer || '').trim().toLowerCase();
      resolve(clean === 'y' || clean === 'yes');
    });
  });
}

function noAction() {
  return { action: 'none', restartRequired: false };
}

// True when a stored version (pending or skipped) names this release, by version or by tag.
function matchesRelease(stored, latest) {
  return Boolean(stored) && (stored === latest.version || stored === latest.tag);
}

function releaseLabel(latest) {
  return latest.version || latest.tag;
}

// Logs what is about to happen, applies the release and turns the outcome into a launch action.
async function applyAndReport(ctx, message) {
  ctx.log(message);
  const applyRes = await ctx.apply({ root: ctx.root, config: ctx.config, latest: ctx.latest });
  return {
    action: applyRes.ok ? 'updated' : 'failed',
    restartRequired: Boolean(applyRes.restartRequired),
  };
}

// The release check never blocks launch: any error counts as "nothing found".
async function checkSafely(check, root, config) {
  try {
    return await check({ root, config });
  } catch {
    return null;
  }
}

// Prompt mode: ask on a terminal, skip silently without one.
async function promptAndApply(ctx) {
  if (!ctx.isInteractive) {
    return { action: 'skipped', restartRequired: false };
  }
  const label = releaseLabel(ctx.latest);
  const shouldUpdate = await ctx.ask(
    `\n[updater] A new version of StudyTS is available (${label}). Update now?`,
    ctx.config.promptTimeoutMs,
  );
  if (shouldUpdate) {
    return applyAndReport(ctx, `[updater] Applying update to ${label}...`);
  }
  return { action: 'declined', restartRequired: false };
}

// A newer release exists: honour a skip, then the update mode.
async function handleAvailable(ctx) {
  if (matchesRelease(ctx.state.skippedVersion, ctx.latest)) {
    return { action: 'skipped', restartRequired: false };
  }
  if (ctx.config.mode === 'auto') {
    return applyAndReport(ctx, `[updater] Applying automatic update to ${releaseLabel(ctx.latest)}...`);
  }
  if (ctx.config.mode === 'prompt') {
    return promptAndApply(ctx);
  }
  return noAction();
}

// Finishes a previous run that was cut short, before anything else looks at the install.
function recoverAndLog(recover, root, config, log) {
  const recovery = recover({ root, config });
  if (recovery.recovered) {
    log(`[updater] ${recovery.message || 'Recovered previous update state'}`);
  }
}

// Fallbacks for every runLaunchUpdate option; each runs only when that option is undefined, like a default parameter.
const LAUNCH_DEFAULTS = {
  env: () => process.env,
  isInteractive: () => Boolean(process.stdout && process.stdout.isTTY),
  ask: () => defaultAsk,
  check: () => checkForUpdate,
  apply: () => applyUpdate,
  recover: () => recoverInterrupted,
  log: () => console.log,
};

function resolveLaunchOptions(options = {}) {
  const resolved = { root: options.root };
  for (const [key, fallback] of Object.entries(LAUNCH_DEFAULTS)) {
    resolved[key] = options[key] === undefined ? fallback() : options[key];
  }
  return resolved;
}

async function runLaunchUpdate(options) {
  const { root, env, isInteractive, ask, check, apply, recover, log } = resolveLaunchOptions(options);
  if (env.STUDYTS_JUST_UPDATED === '1') {
    return noAction();
  }

  const config = readUpdateConfig(env);
  const stateDir = path.join(root, config.stateDirName || '.update');
  recoverAndLog(recover, root, config, log);
  if (config.mode === 'off') {
    return noAction();
  }

  const state = readUpdateState(stateDir);
  const checkResult = await checkSafely(check, root, config);
  if (!checkResult || !checkResult.latest) {
    return noAction();
  }

  const ctx = { root, config, latest: checkResult.latest, state, isInteractive, ask, apply, log };
  if (matchesRelease(state.pendingVersion, ctx.latest)) {
    delete state.pendingVersion;
    writeUpdateState(stateDir, state);
    return applyAndReport(ctx, `[updater] Applying scheduled update to ${releaseLabel(ctx.latest)}...`);
  }

  if (checkResult.status === 'available') {
    return handleAvailable(ctx);
  }

  return noAction();
}

module.exports = {
  readUpdateState,
  writeUpdateState,
  runLaunchUpdate,
};
