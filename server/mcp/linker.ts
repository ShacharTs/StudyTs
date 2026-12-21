import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import { pathToFileURL } from 'node:url';
import { scopedLog } from '../utils/log.js';

const mcpLog = scopedLog('mcp');
import type { PrismaClient } from '@prisma/client';
import { McpProcess } from './mcpProcess.js';
import { ASSISTANT_TOOL_NAMES, InProcessBuiltIn, type McpServerHandle } from './builtInServer.js';
import { writeAtomic } from '../utils/atomicWrite.js';
import { shutdownStatus } from '../utils/shutdownProgress.js';
import type { McpServerConfig, McpServerRuntimeState, McpTool } from './mcpServerContracts.js';
import { DATA_ROOT, PACKAGE_ROOT } from '../runtime/appPaths.js';

const CONFIG_PATH = path.resolve(DATA_ROOT, 'data', 'mcp-servers.json');
const BUILT_IN_ID = 'studyts-mcp';
// Crash restarts: up to MAX_CRASH_RESTARTS in a row, backing off 0.5 s, 1 s, 2 s. The count resets once the server has stayed up for CRASH_RESET_MS.
const MAX_CRASH_RESTARTS = 3;
const RESTART_BASE_MS = 500;
const CRASH_RESET_MS = 60_000;

const LEGACY_ID_MAP: Record<string, string> = {
  'notebook-bridge': 'studyts-mcp',
  'sqlite-course-db': 'studyts-mcp',
  'course-author': 'studyts-mcp',
};

// The bundle resolves the @core/* aliases at build time; tsx cannot do that inside node_modules.
const PACKED_BUNDLE = path.join(PACKAGE_ROOT, 'dist-server', 'mcp', 'servers', 'studyTsServer.mjs');
// Other AI apps start the installed server as plain Node, which cannot load an ES module from inside app.asar, so
// electron-builder unpacks it next to the archive and that copy is the one they are given.
export function unpackedBundle(bundle: string, exists: (file: string) => boolean = fsSync.existsSync): string {
  const unpacked = bundle.replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');
  return unpacked !== bundle && exists(unpacked) ? unpacked : bundle;
}
const SOURCE = path.join(PACKAGE_ROOT, 'server', 'mcp', 'servers', 'studyTsServer.ts');
const TSX_LOADER = pathToFileURL(path.join(PACKAGE_ROOT, 'node_modules', 'tsx', 'dist', 'loader.mjs')).href;
const runningFromSource = import.meta.url.endsWith('.ts') && fsSync.existsSync(SOURCE);

export function getBuiltInLaunch(): { command: string; args: string[] } {
  if (runningFromSource) {
    return { command: process.execPath, args: ['--import', TSX_LOADER, SOURCE] };
  }
  const installed = process.env.STUDYTS_DESKTOP_PACKAGED === '1';
  return { command: process.execPath, args: [installed ? unpackedBundle(PACKED_BUNDLE) : PACKED_BUNDLE] };
}

const STUDYTS_MCP_LAUNCH = getBuiltInLaunch();

const DEFAULT_SERVERS: McpServerConfig[] = [
  {
    id: BUILT_IN_ID,
    name: 'StudyTs-MCP',
    command: STUDYTS_MCP_LAUNCH.command,
    args: STUDYTS_MCP_LAUNCH.args,
    enabled: true,
    autoStart: false, // loaded on first AI/tool use, see ensureBuiltInRunning
  },
];

// A saved built-in entry can point at a dev launch (npx tsx) or at a node/bundle path from another install
// (an old npx cache, a previous app version). Those break once the app moves, so the launch is rewritten.
function isStaleBuiltIn(config: McpServerConfig): boolean {
  if (config.id !== BUILT_IN_ID || !launchesBuiltIn(config)) return false;
  return config.command !== STUDYTS_MCP_LAUNCH.command || JSON.stringify(config.args ?? []) !== JSON.stringify(STUDYTS_MCP_LAUNCH.args);
}

function launchesBuiltIn(config: McpServerConfig): boolean {
  return config.command === 'npx' || (config.args?.some((arg) => /(?:^|[\\/])studyTsServer\.(?:mjs|ts)$/.test(arg)) ?? false);
}

// Returns true when any entry was rewritten, so the caller knows to persist.
function refreshStaleLaunches(configs: McpServerConfig[]): boolean {
  const stale = configs.filter(isStaleBuiltIn);
  for (const c of stale) {
    c.command = STUDYTS_MCP_LAUNCH.command;
    c.args = STUDYTS_MCP_LAUNCH.args;
  }
  return stale.length > 0;
}

// Drops the old server ids; the built-in server is added back when none is left.
function withoutLegacy(configs: McpServerConfig[]): McpServerConfig[] {
  const cleaned = configs.filter((c) => !LEGACY_ID_MAP[c.id]);
  if (!cleaned.some((c) => c.id === BUILT_IN_ID)) cleaned.unshift(...DEFAULT_SERVERS);
  return cleaned;
}

function hasLegacyServers(configs: McpServerConfig[]): boolean {
  return Array.isArray(configs) && configs.some((c) => Boolean(LEGACY_ID_MAP[c.id]));
}

function runtimeState(config: McpServerConfig, proc: McpServerHandle | undefined): McpServerRuntimeState {
  return {
    config,
    status: proc?.status || 'stopped',
    tools: proc?.tools || [],
    lastPingMs: proc?.lastPingMs,
    errorMessage: proc?.errorMessage,
    pid: proc?.pid,
  };
}

interface CrashState { attempts: number; upSince?: number }

class MCPLinkerManager {
  private processes = new Map<string, McpServerHandle>();
  private configs = new Map<string, McpServerConfig>();
  private crashStates = new Map<string, CrashState>();
  private restartTimers = new Map<string, NodeJS.Timeout>();
  // The in-process built-in shares the database owner's client.
  private prisma?: PrismaClient;
  private shuttingDown = false;
  private stopping = new Set<Promise<void>>();

  public async init(options: { prisma?: PrismaClient } = {}): Promise<void> {
    this.prisma = options.prisma;
    await this.loadConfigs();
    for (const config of this.configs.values()) {
      // The built-in server is lazy: it waits for the first AI/tool request.
      if (!this.shuttingDown && config.enabled && config.autoStart && config.id !== BUILT_IN_ID) {
        this.startServer(config.id).catch((err) => {
          mcpLog.warn(`Auto-start failed for MCP server '${config.name}'`, undefined, err);
        });
      }
    }
  }

  private async writeDefaults(): Promise<void> {
    await fs.mkdir(path.dirname(CONFIG_PATH), { recursive: true });
    await writeAtomic(CONFIG_PATH, JSON.stringify(DEFAULT_SERVERS, null, 2));
    for (const s of DEFAULT_SERVERS) this.configs.set(s.id, s);
  }

  private async loadConfigs(): Promise<void> {
    try {
      if (!fsSync.existsSync(CONFIG_PATH)) {
        await this.writeDefaults();
        return;
      }
      const raw = await fs.readFile(CONFIG_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as McpServerConfig[];
      this.configs.clear();

      if (hasLegacyServers(parsed)) {
        for (const s of withoutLegacy(parsed)) this.configs.set(s.id, s);
        await this.saveConfigs();
        return;
      }

      const relaunched = refreshStaleLaunches(parsed);
      for (const s of parsed) this.configs.set(s.id, s);
      if (relaunched) await this.saveConfigs();
    } catch (err) {
      mcpLog.error('Failed to load MCP server configs', undefined, err);
      // Keep the broken file, so the defaults that are saved next do not destroy the user's custom servers.
      await fs.copyFile(CONFIG_PATH, `${CONFIG_PATH}.bak`).catch(() => undefined);
      for (const s of DEFAULT_SERVERS) this.configs.set(s.id, s);
    }
  }

  private async saveConfigs(): Promise<void> {
    try {
      await fs.mkdir(path.dirname(CONFIG_PATH), { recursive: true });
      const list = Array.from(this.configs.values());
      await writeAtomic(CONFIG_PATH, JSON.stringify(list, null, 2));
    } catch (err) {
      mcpLog.error('Failed to save MCP server configs', undefined, err);
    }
  }

  public getServers(): McpServerRuntimeState[] {
    return Array.from(this.configs.values()).map((config) => runtimeState(config, this.processes.get(config.id)));
  }

  public async addServer(config: McpServerConfig): Promise<McpServerRuntimeState> {
    this.configs.set(config.id, config);
    await this.saveConfigs();
    if (config.enabled && config.autoStart) await this.startServer(config.id);
    return this.getServers().find((s) => s.config.id === config.id)!;
  }

  public async updateServer(config: McpServerConfig): Promise<McpServerRuntimeState> {
    const wasRunning = this.processes.has(config.id);
    if (wasRunning) {
      this.stopServer(config.id);
    }
    this.configs.set(config.id, config);
    await this.saveConfigs();
    if (wasRunning && config.enabled && config.autoStart) await this.startServer(config.id);
    return this.getServers().find((s) => s.config.id === config.id)!;
  }

  public async removeServer(id: string): Promise<void> {
    this.stopServer(id);
    this.configs.delete(id);
    await this.saveConfigs();
  }

  // Starts the built-in server if it is enabled and not already up. Call before listing or calling its tools.
  public async ensureBuiltInRunning(): Promise<void> {
    const config = this.configs.get(BUILT_IN_ID);
    if (!config?.enabled) return;
    const proc = this.processes.get(BUILT_IN_ID);
    if (proc?.status === 'connected') return;
    await this.startServer(BUILT_IN_ID);
  }

  public async startServer(id: string): Promise<McpServerRuntimeState> {
    if (shutdownStatus().started) throw new Error('StudyTs is shutting down');
    const targetId = this.configs.has(id) ? id : (LEGACY_ID_MAP[id] ?? id);
    const config = this.configs.get(targetId);
    if (!config) throw new Error(`MCP server '${id}' not found`);
    let proc = this.processes.get(targetId);
    if (!proc) {
      proc = this.createHandle(targetId, config);
      this.processes.set(targetId, proc);
    }
    await proc.start();
    const state = this.crashStates.get(targetId) ?? { attempts: 0 };
    state.upSince = Date.now();
    this.crashStates.set(targetId, state);
    return this.getServers().find((s) => s.config.id === targetId)!;
  }

  // The built-in server runs inside this process; every other server is a stdio child.
  private createHandle(id: string, config: McpServerConfig): McpServerHandle {
    if (id === BUILT_IN_ID) return new InProcessBuiltIn(config, () => {
      if (!this.prisma) throw new Error('The StudyTs database owner is unavailable.');
      return this.prisma;
    });
    const created: McpProcess = new McpProcess(config, () => this.onProcessCrash(id, created));
    return created;
  }

  private onProcessCrash(id: string, proc: McpServerHandle): void {
    if (this.processes.get(id) !== proc) return;
    const state = this.crashStates.get(id) ?? { attempts: 0 };
    if (state.upSince !== undefined && Date.now() - state.upSince > CRASH_RESET_MS) state.attempts = 0;
    if (state.attempts >= MAX_CRASH_RESTARTS) {
      mcpLog.error(`MCP server '${id}' keeps crashing; not restarting it again`, { attempts: state.attempts });
      this.crashStates.set(id, state);
      return;
    }
    state.attempts += 1;
    state.upSince = undefined;
    this.crashStates.set(id, state);
    const delay = RESTART_BASE_MS * 2 ** (state.attempts - 1);
    mcpLog.warn(`MCP server '${id}' crashed; restarting in ${delay} ms`, { attempt: state.attempts });
    const timer = setTimeout(() => {
      this.restartTimers.delete(id);
      if (this.processes.get(id) !== proc) return;
      this.startServer(id).catch((err) => mcpLog.warn(`Restart of MCP server '${id}' failed`, undefined, err));
    }, delay);
    this.restartTimers.set(id, timer);
  }

  public stopServer(id: string): void {
    const targetId = this.processes.has(id) ? id : (LEGACY_ID_MAP[id] ?? id);
    this.clearRestartTimer(targetId);
    const proc = this.processes.get(targetId);
    if (proc) {
      const stopping = Promise.resolve(proc.stop());
      this.stopping.add(stopping);
      void stopping.finally(() => this.stopping.delete(stopping));
      this.processes.delete(targetId);
    }
  }

  private clearRestartTimer(id: string): void {
    const timer = this.restartTimers.get(id);
    if (timer) clearTimeout(timer);
    this.restartTimers.delete(id);
  }

  public async pingServer(id: string): Promise<number> {
    const targetId = this.processes.has(id) ? id : (LEGACY_ID_MAP[id] ?? id);
    const proc = this.processes.get(targetId);
    if (!proc) throw new Error(`MCP server '${id}' is not running`);
    return await proc.ping();
  }

  // The tools the in-app assistant gets: every connected server's, but of the built-in only ASSISTANT_TOOL_NAMES.
  public getAllTools(): McpTool[] {
    const tools: McpTool[] = [];
    for (const [id, proc] of this.processes) {
      if (proc.status !== 'connected') continue;
      tools.push(...(id === BUILT_IN_ID ? proc.tools.filter((t) => ASSISTANT_TOOL_NAMES.has(t.name)) : proc.tools));
    }
    return tools;
  }

  public async callTool(serverId: string, toolName: string, args: Record<string, unknown>): Promise<unknown> {
    const targetId = this.processes.has(serverId) ? serverId : (LEGACY_ID_MAP[serverId] ?? serverId);
    if (targetId === BUILT_IN_ID) await this.ensureBuiltInRunning();
    const proc = this.processes.get(targetId);
    if (!proc) throw new Error(`MCP server '${serverId}' is not running`);
    const started = Date.now();
    try {
      const result = await proc.callTool(toolName, args);
      mcpLog.info(`Tool ${toolName} done`, { server: targetId, durationMs: Date.now() - started });
      return result;
    } catch (err) {
      mcpLog.warn(`Tool ${toolName} failed`, { server: targetId, durationMs: Date.now() - started, args: Object.keys(args).join(', ') }, err);
      throw err;
    }
  }

  public async shutdownAll(): Promise<void> {
    this.shuttingDown = true;
    mcpLog.info('Shutting down all MCP subprocesses');
    for (const id of Array.from(this.restartTimers.keys())) this.clearRestartTimer(id);
    const processes = [...this.processes.values()];
    this.processes.clear();
    await Promise.allSettled([...this.stopping, ...processes.map(async (proc) => proc.stop())]);
  }
}

export const mcpLinker = new MCPLinkerManager();
