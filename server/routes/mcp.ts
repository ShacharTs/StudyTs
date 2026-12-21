import { Router, type Request, type Response } from 'express';
import { mcpLinker } from '../mcp/linker.js';
import { log } from '../utils/log.js';
import {
  addToClaudeCode,
  addToCodex,
  addToJsonMcpConfig,
  antigravityConfigPath,
  antigravityStatus,
  claudeCodeStatus,
  codexStatus,
  codexConfigPath,
  claudeDesktopConfigPath,
  claudeDesktopStatus,
  geminiCliConfigPath,
  geminiCliStatus,
  removeFromClaudeCode,
  buildClientEntry,
  claudeCodeAddArgs,
  codexAddArgs,
  codexToml,
  commandLine,
  genericMcpJson,
} from '../mcp/connectClients.js';
import type { McpServerConfig } from '../mcp/mcpServerContracts.js';
import { probeLaunch } from '../mcp/probeLaunch.js';
import { DATA_ROOT, PACKAGE_ROOT } from '../runtime/appPaths.js';
import { errorMessage } from '../../src/core/shared/valueHelpers.js';

export const mcpRouter = Router();

mcpRouter.get('/mcp/servers', (_req: Request, res: Response) => {
  res.json({ servers: mcpLinker.getServers() });
});

mcpRouter.post('/mcp/servers', async (req: Request, res: Response) => {
  try {
    const config = req.body as McpServerConfig;
    if (!config.id || !config.name || !config.command) {
      return void res.status(400).json({ error: 'Missing required fields: id, name, command' });
    }
    const server = await mcpLinker.addServer(config);
    return void res.json({ server });
  } catch (err) {
    log.error('Error adding MCP server', undefined, err);
    return void res.status(500).json({ error: errorMessage(err) });
  }
});

mcpRouter.delete('/mcp/servers/:id', async (req: Request, res: Response) => {
  try {
    await mcpLinker.removeServer(req.params.id);
    res.json({ success: true });
  } catch (err) {
    log.warn(`MCP request failed: ${req.method} ${req.path}`, undefined, err);
    res.status(500).json({ error: errorMessage(err) });
  }
});

mcpRouter.post('/mcp/servers/:id/start', async (req: Request, res: Response) => {
  try {
    const server = await mcpLinker.startServer(req.params.id);
    res.json({ server });
  } catch (err) {
    log.warn(`MCP request failed: ${req.method} ${req.path}`, undefined, err);
    res.status(500).json({ error: errorMessage(err) });
  }
});

mcpRouter.post('/mcp/servers/:id/stop', (req: Request, res: Response) => {
  try {
    mcpLinker.stopServer(req.params.id);
    res.json({ success: true });
  } catch (err) {
    log.warn(`MCP request failed: ${req.method} ${req.path}`, undefined, err);
    res.status(500).json({ error: errorMessage(err) });
  }
});

mcpRouter.post('/mcp/servers/:id/ping', async (req: Request, res: Response) => {
  try {
    const pingMs = await mcpLinker.pingServer(req.params.id);
    res.json({ pingMs });
  } catch (err) {
    log.warn(`MCP request failed: ${req.method} ${req.path}`, undefined, err);
    res.status(500).json({ error: errorMessage(err) });
  }
});

mcpRouter.get('/mcp/tools', async (_req: Request, res: Response) => {
  await mcpLinker.ensureBuiltInRunning().catch((err) => log.warn('Built-in MCP server did not start', undefined, err));
  res.json({ tools: mcpLinker.getAllTools() });
});

mcpRouter.post('/mcp/tools/call', async (req: Request, res: Response) => {
  try {
    const { serverId, toolName, args } = req.body as { serverId: string; toolName: string; args: Record<string, unknown> };
    if (!serverId || !toolName) {
      return void res.status(400).json({ error: 'Missing required fields: serverId, toolName' });
    }
    const result = await mcpLinker.callTool(serverId, toolName, args || {});
    return void res.json({ success: true, result });
  } catch (err) {
    // The linker already logged the failed tool call with its cause, so the request line need not repeat it.
    res.locals.errorLogged = true;
    return void res.status(500).json({ success: false, error: errorMessage(err) });
  }
});

// Connecting an AI app edits that app's own config, so every write asks for an explicit confirm flag.
const needsConfirm = (req: Request): boolean => (req.body as { confirm?: unknown } | undefined)?.confirm === true;

mcpRouter.get('/mcp/connect-info', (_req: Request, res: Response) => {
  const entry = buildClientEntry();
  res.json({
    entry,
    genericJson: genericMcpJson(entry),
    codexToml: codexToml(entry),
    codexCommand: commandLine('codex', codexAddArgs(entry)),
    claudeCodeCommand: commandLine('claude', claudeCodeAddArgs(entry)),
    codexConfigPath: codexConfigPath(),
    antigravityConfigPath: antigravityConfigPath(),
    geminiCliConfigPath: geminiCliConfigPath(),
    // Experimental: null where Claude Desktop does not exist (Linux).
    claudeDesktopConfigPath: claudeDesktopConfigPath(),
    // The folder every entry written from this copy opens. A git checkout keeps its data next to the code, so
    // connecting from there points AI apps away from the installed app's data; the panel warns about that.
    dataFolder: DATA_ROOT,
    devCopy: process.env.STUDYTS_DESKTOP !== '1' && DATA_ROOT === PACKAGE_ROOT,
  });
});

// File-based clients keep their entries in local config files, so their status is read straight from disk.
mcpRouter.get('/mcp/client-status', (_req: Request, res: Response) => {
  const entry = buildClientEntry();
  const statuses: Record<string, unknown> = {
    codex: codexStatus(entry),
    antigravity: antigravityStatus(entry),
    gemini: geminiCliStatus(entry),
  };
  if (claudeDesktopConfigPath()) statuses['claude-desktop'] = claudeDesktopStatus(entry);
  res.json(statuses);
});

async function connectJsonFileClient(req: Request, res: Response, label: string, configPath: string): Promise<void> {
  if (!needsConfirm(req)) return void res.status(400).json({ error: 'Confirmation required' });
  try {
    const entry = buildClientEntry();
    await probeLaunch(entry);
    res.json(addToJsonMcpConfig(entry, configPath));
  } catch (err) {
    log.warn(`Could not add StudyTs to ${label}`, undefined, err);
    res.status(500).json({ error: errorMessage(err) });
  }
}

mcpRouter.post('/mcp/connect/codex', async (req: Request, res: Response) => {
  if (!needsConfirm(req)) return void res.status(400).json({ error: 'Confirmation required' });
  try {
    await addToCodex(buildClientEntry());
    res.json({ ok: true });
  } catch (err) {
    log.warn('Could not add StudyTs to Codex', undefined, err);
    res.status(500).json({ error: errorMessage(err) });
  }
});

mcpRouter.post('/mcp/connect/antigravity', (req: Request, res: Response) => {
  void connectJsonFileClient(req, res, 'Antigravity', antigravityConfigPath());
});

mcpRouter.post('/mcp/connect/gemini', (req: Request, res: Response) => {
  void connectJsonFileClient(req, res, 'Gemini CLI', geminiCliConfigPath());
});

// EXPERIMENTAL: Claude Desktop is not tested yet.
mcpRouter.post('/mcp/connect/claude-desktop', (req: Request, res: Response) => {
  const configPath = claudeDesktopConfigPath();
  if (!configPath) {
    if (!needsConfirm(req)) return void res.status(400).json({ error: 'Confirmation required' });
    return void res.status(404).json({ error: 'Claude Desktop is not available on this system' });
  }
  void connectJsonFileClient(req, res, 'Claude Desktop', configPath);
});

mcpRouter.post('/mcp/connect/claude-code', async (req: Request, res: Response) => {
  if (!needsConfirm(req)) return void res.status(400).json({ error: 'Confirmation required' });
  try {
    await addToClaudeCode(buildClientEntry());
    res.json({ ok: true });
  } catch (err) {
    log.warn('Could not add StudyTs to Claude Code', undefined, err);
    res.status(500).json({ error: errorMessage(err) });
  }
});

mcpRouter.get('/mcp/claude-code/status', async (_req: Request, res: Response) => {
  res.json(await claudeCodeStatus(buildClientEntry()));
});

mcpRouter.post('/mcp/disconnect/claude-code', async (req: Request, res: Response) => {
  if (!needsConfirm(req)) return void res.status(400).json({ error: 'Confirmation required' });
  try {
    await removeFromClaudeCode();
    res.json({ ok: true });
  } catch (err) {
    log.warn('Could not remove StudyTs from Claude Code', undefined, err);
    res.status(500).json({ error: errorMessage(err) });
  }
});
