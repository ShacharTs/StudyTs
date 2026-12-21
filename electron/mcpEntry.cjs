'use strict';

const path = require('path');
const { pathToFileURL } = require('url');
const fs = require('fs');
const { resolveDesktopHome, unpackedPath } = require('./paths.cjs');

// `StudyTs --mcp` runs only the MCP server on stdio, with no window and no web server. Claude's config then needs
// just the app path: no script path that moves on update (or sits in a temporary AppImage mount) and no env block.
async function runMcpServer(app) {
  const home = resolveDesktopHome(app);
  process.env.STUDYTS_HOME = home;
  process.env.DATABASE_URL = `file:${path.join(home, 'studyts.db').replaceAll('\\', '/')}`;
  if (app.dock) app.dock.hide();
  const relative = path.join('dist-server', 'mcp', 'servers', 'studyTsServer.mjs');
  // The installer unpacks the server next to app.asar (see electron-builder.yml); a checkout has only the one copy.
  const root = app.getAppPath();
  const unpacked = path.join(unpackedPath(root), relative);
  const bundle = app.isPackaged && fs.existsSync(unpacked) ? unpacked : path.join(root, relative);
  // The bundle starts itself only when it is the main script, which it is not here, so start it explicitly.
  const mod = await import(pathToFileURL(bundle).href);
  mod.startStudyTsServer();
}

module.exports = { runMcpServer };
