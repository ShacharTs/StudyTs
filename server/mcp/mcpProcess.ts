import { spawn, type ChildProcess } from 'child_process';
import { scopedLog } from '../utils/log.js';

const mcpLog = scopedLog('mcp');
import type { McpServerConfig, McpServerStatus, McpTool, JsonRpcResponse, JsonRpcRequest, JsonRpcNotification } from './mcpServerContracts.js';
import { Writable, Readable } from 'stream';
import { StringDecoder } from 'node:string_decoder';
import { PACKAGE_ROOT } from '../runtime/appPaths.js';
import { errorMessage } from '../../src/core/shared/valueHelpers.js';
import { stopStdioChild } from './stdioShutdown.js';

interface PendingRequest {
  resolve: (res: JsonRpcResponse) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

export class JsonRpcProtocol {
  private nextId = 1;
  private pending = new Map<string | number, PendingRequest>();
  private buffer = '';
  private readonly decoder = new StringDecoder('utf8');

  constructor(
    private stdin: Writable,
    stdout: Readable,
    private defaultTimeoutMs: number = 15000
  ) {
    stdout.on('data', (chunk: Buffer | string) => this.handleData(chunk));
    stdout.on('error', (err) => this.handleStreamError(err));
    stdin.on('error', (err) => this.rejectAll(new Error(`MCP stdin error: ${err.message}`)));
  }

  private handleData(chunk: Buffer | string): void {
    this.buffer += typeof chunk === 'string' ? chunk : this.decoder.write(chunk);
    const lines = this.buffer.split('\n');
    this.buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      try {
        const msg = JSON.parse(line) as JsonRpcResponse;
        if (msg.id !== undefined && this.pending.has(msg.id)) {
          const req = this.pending.get(msg.id)!;
          this.pending.delete(msg.id);
          clearTimeout(req.timer);
          req.resolve(msg);
        }
      } catch {
        // Ignore unparseable non-JSON lines (e.g. server debug banners)
      }
    }
  }

  private handleStreamError(err: Error): void {
    this.rejectAll(new Error(`MCP stdio error: ${err.message}`));
  }

  public rejectAll(error: Error): void {
    for (const [id, req] of this.pending.entries()) {
      clearTimeout(req.timer);
      req.reject(error);
      this.pending.delete(id);
    }
  }

  public sendRequest(method: string, params?: Record<string, unknown>, timeoutMs?: number): Promise<JsonRpcResponse> {
    const id = this.nextId++;
    const req: JsonRpcRequest = { jsonrpc: '2.0', id, method, params };
    const timeout = timeoutMs ?? this.defaultTimeoutMs;

    return new Promise<JsonRpcResponse>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`MCP JSON-RPC request '${method}' timed out after ${timeout}ms`));
        }
      }, timeout);

      this.pending.set(id, { resolve, reject, timer });

      try {
        this.stdin.write(JSON.stringify(req) + '\n');
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  public sendNotification(method: string, params?: Record<string, unknown>): void {
    const notification: JsonRpcNotification = { jsonrpc: '2.0', method, params };
    this.stdin.write(JSON.stringify(notification) + '\n');
  }

  public close(): void {
    this.rejectAll(new Error('MCP protocol closed'));
  }
}

// Quotes each arg for cmd.exe (wraps in "..." and escapes embedded quotes)
// and joins into one command string, matching what shell:true wants on
// Windows without Node's DEP0190 array-with-shell warning.
function quoteWinCommand(command: string, args: string[]): string {
  const quote = (s: string) => (/[\s"&|<>^]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return [command, ...args].map(quote).join(' ');
}

// Inside the desktop app process.execPath is the Electron binary; without this flag it would open another app window
// instead of running the MCP script as plain Node.
export function mcpChildEnv(config: McpServerConfig, base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const runsOnElectron = Boolean(process.versions.electron) && config.command === process.execPath;
  return { ...base, ...(runsOnElectron ? { ELECTRON_RUN_AS_NODE: '1' } : {}), ...config.env };
}

export class McpProcess {
  private child: ChildProcess | null = null;
  private protocol: JsonRpcProtocol | null = null;
  private _status: McpServerStatus = 'stopped';
  private _tools: McpTool[] = [];
  private _errorMessage?: string;
  private _lastPingMs?: number;
  private startPromise: Promise<void> | null = null;
  private stopRequested = false;

  // Called when the child exits with a non-zero code without a stop() from us.
  constructor(public readonly config: McpServerConfig, private readonly onCrash?: () => void) {}

  public get status(): McpServerStatus { return this._status; }
  public get tools(): McpTool[] { return this._tools; }
  public get errorMessage(): string | undefined { return this._errorMessage; }
  public get lastPingMs(): number | undefined { return this._lastPingMs; }
  public get pid(): number | undefined { return this.child?.pid; }

  // Concurrent callers share one handshake: the second call waits for the first instead of returning early.
  public start(): Promise<void> {
    if (this._status === 'connected') return Promise.resolve();
    if (!this.startPromise) {
      this.startPromise = this.launch().finally(() => { this.startPromise = null; });
    }
    return this.startPromise;
  }

  private spawnChild(): ChildProcess {
    const options = { stdio: ['pipe', 'pipe', 'pipe'] as ['pipe', 'pipe', 'pipe'], env: mcpChildEnv(this.config), cwd: this.config.cwd || PACKAGE_ROOT };
    // Node 22+ warns (DEP0190) about an args array with shell:true on Windows, so that path gets one quoted string.
    return process.platform === 'win32'
      ? spawn(quoteWinCommand(this.config.command, this.config.args), { ...options, shell: true })
      : spawn(this.config.command, this.config.args, options);
  }

  private async launch(): Promise<void> {
    this.stopRequested = false;
    this._status = 'connecting';
    this._errorMessage = undefined;

    try {
      // Node 22+ warns (DEP0190) about passing an args array with shell:true on
      // Windows — it wants one pre-quoted command string instead. command/args
      // come from data/mcp-servers.json (editable config, not hardcoded), so
      // each arg is individually quoted rather than naively joined.
      const child = this.spawnChild();

      this.child = child;
      if (!child.stdin || !child.stdout) throw new Error('Child process stdio streams not available');

      this.protocol = new JsonRpcProtocol(child.stdin, child.stdout);

      child.stderr?.on('data', (data: Buffer | string) => {
        mcpLog.debug(`[MCP:${this.config.name}] stderr:`, { output: data.toString('utf-8').trim() });
      });

      child.on('exit', (code, signal) => {
        mcpLog.info(`[MCP:${this.config.name}] process exited`, { code, signal });
        // A child we stopped on purpose (or replaced) must not touch the current state.
        if (this.child !== child) return;
        const crashed = this._status === 'connected' && code !== 0 && !this.stopRequested;
        this.handleExit(code, signal);
        if (crashed) this.onCrash?.();
      });

      child.on('error', (err) => {
        if (this.child !== child) return;
        mcpLog.error(`[MCP:${this.config.name}] process spawn error:`, undefined, err);
        this._status = 'error';
        this._errorMessage = err.message;
        this.protocol?.rejectAll(err);
      });

      await this.initializeHandshake();
      await this.refreshTools();
      if (this.stopRequested) throw new Error('MCP server was stopped');
      this._status = 'connected';
    } catch (err) {
      if (!this.stopRequested) {
        await this.stop();
        this._status = 'error';
        this._errorMessage = errorMessage(err);
      }
      throw err;
    }
  }

  private async initializeHandshake(): Promise<void> {
    if (!this.protocol) throw new Error('Protocol not initialized');
    const response = await this.protocol.sendRequest('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'StudyTs', version: '1.0.0' },
    });
    if (response.error) throw new Error(`MCP initialize error: ${response.error.message}`);
    this.protocol.sendNotification('notifications/initialized');
  }

  public async refreshTools(): Promise<McpTool[]> {
    if (!this.protocol) throw new Error('MCP server is not connected');
    const res = await this.protocol.sendRequest('tools/list', {});
    if (res.error) throw new Error(`MCP tools/list error: ${res.error.message}`);
    const result = res.result as { tools?: Array<{ name: string; description?: string; inputSchema: Record<string, unknown> }> };
    const rawTools = result?.tools || [];
    this._tools = rawTools.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema || { type: 'object', properties: {} },
      serverId: this.config.id,
      serverName: this.config.name,
    }));
    return this._tools;
  }

  public async callTool(toolName: string, args: Record<string, unknown>): Promise<unknown> {
    if (!this.protocol || this._status !== 'connected') {
      throw new Error(`MCP server '${this.config.name}' is not connected`);
    }
    const res: JsonRpcResponse = await this.protocol.sendRequest('tools/call', {
      name: toolName,
      arguments: args,
    });
    const failure = toolFailureText(res);
    if (failure !== null) throw new Error(`MCP tool error: ${failure}`);
    return res.result;
  }

  public async ping(): Promise<number> {
    if (!this.protocol || this._status !== 'connected') throw new Error('MCP server is not connected');
    const start = Date.now();
    const response = await this.protocol.sendRequest('ping', {});
    if (response.error) throw new Error(`MCP ping error: ${response.error.message}`);
    this._lastPingMs = Date.now() - start;
    return this._lastPingMs;
  }

  private handleExit(code: number | null, signal: NodeJS.Signals | null): void {
    this._status = code === 0 ? 'stopped' : 'error';
    if (code !== 0 && !this._errorMessage) {
      this._errorMessage = `Process exited with code ${code ?? signal ?? 'unknown'}`;
    }
    this.protocol?.close();
    this.protocol = null;
    this.child = null;
  }

  public async stop(): Promise<void> {
    this.stopRequested = true;
    const child = this.child;
    this.protocol?.close();
    this.child = null;
    this.protocol = null;
    this._status = 'stopped';
    this._tools = [];
    if (child) await stopStdioChild(child);
  }
}

// The error text of a failed tools/call, or null. A tool failure can come back as a JSON-RPC
// error or as a result with isError; both are surfaced to our own callers as errors.
function toolFailureText(res: JsonRpcResponse): string | null {
  if (res.error) return res.error.message;
  const result = res.result as { isError?: boolean; content?: Array<{ text?: string }> } | undefined;
  if (!result?.isError) return null;
  return result.content?.map((c) => c.text ?? '').join('\n') || 'unknown error';
}
