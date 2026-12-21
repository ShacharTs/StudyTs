import type { PrismaClient } from '@prisma/client';
import type { McpServerConfig, McpServerStatus, McpTool } from './mcpServerContracts.js';
import type { StudyTsToolHandler } from './servers/studyTsHandlers.js';
import { errorMessage } from '../../src/core/shared/valueHelpers.js';

// The built-in tools the in-app assistant may call. The authoring tools (upsert_course, upsert_lecture,
// upsert_animated_lecture) duplicate the assistant's own editing tools, so they stay for external AI apps only.
export const ASSISTANT_TOOL_NAMES: ReadonlySet<string> = new Set(['studyts_read', 'add_exam_questions', 'update_question', 'upsert_note']);

// What the linker needs from a running server: a stdio child (McpProcess) or the in-process built-in.
export interface McpServerHandle {
  readonly status: McpServerStatus;
  readonly tools: McpTool[];
  readonly errorMessage?: string;
  readonly lastPingMs?: number;
  readonly pid?: number;
  start(): Promise<void>;
  stop(): void | Promise<void>;
  ping(): Promise<number>;
  callTool(toolName: string, args: Record<string, unknown>): Promise<unknown>;
}

interface Loaded {
  handlers: Record<string, StudyTsToolHandler>;
  tools: McpTool[];
  toResult: (output: unknown) => unknown;
}

// The built-in StudyTs MCP server for the app itself: the tool handlers run inside the app server, on the app's
// database client, so the assistant spawns no child process. External AI apps still launch the stdio bundle.
// The handler modules load on first use, so they stay out of server startup.
export class InProcessBuiltIn implements McpServerHandle {
  private loaded: Loaded | null = null;
  private loading: Promise<void> | null = null;
  private _status: McpServerStatus = 'stopped';
  private _errorMessage?: string;
  private _lastPingMs?: number;

  constructor(public readonly config: McpServerConfig, private readonly getPrisma: () => PrismaClient) {}

  public get status(): McpServerStatus { return this._status; }
  public get tools(): McpTool[] { return this._status === 'connected' ? this.loaded?.tools ?? [] : []; }
  public get errorMessage(): string | undefined { return this._errorMessage; }
  public get lastPingMs(): number | undefined { return this._lastPingMs; }
  public get pid(): number | undefined { return undefined; }

  public start(): Promise<void> {
    if (this._status === 'connected') return Promise.resolve();
    if (!this.loading) this.loading = this.load().finally(() => { this.loading = null; });
    return this.loading;
  }

  private async load(): Promise<void> {
    this._status = 'connecting';
    this._errorMessage = undefined;
    try {
      if (!this.loaded) {
        const [{ STUDYTS_TOOLS, createStudyTsHandlers }, { toolTextResult }] = await Promise.all([
          import('./servers/studyTsHandlers.js'),
          import('./servers/BaseMcpServer.js'),
        ]);
        this.loaded = {
          handlers: createStudyTsHandlers(this.getPrisma()),
          tools: STUDYTS_TOOLS.map((t) => ({ ...t, serverId: this.config.id, serverName: this.config.name })),
          toResult: toolTextResult,
        };
      }
      this._status = 'connected';
    } catch (err) {
      this._status = 'error';
      this._errorMessage = errorMessage(err);
      throw err;
    }
  }

  // Nothing to kill: stopping only hides the tools until the next start.
  public stop(): void {
    this._status = 'stopped';
  }

  public async ping(): Promise<number> {
    if (this._status !== 'connected') throw new Error('MCP server is not connected');
    this._lastPingMs = 0;
    return this._lastPingMs;
  }

  // Same result and error text as a stdio tools/call through McpProcess, so the assistant cannot tell the paths apart.
  public async callTool(toolName: string, args: Record<string, unknown>): Promise<unknown> {
    if (this._status !== 'connected' || !this.loaded) throw new Error(`MCP server '${this.config.name}' is not connected`);
    const handler = ASSISTANT_TOOL_NAMES.has(toolName) ? this.loaded.handlers[toolName] : undefined;
    if (!handler) throw new Error(`MCP tool error: Unknown tool: ${toolName}`);
    let output: unknown;
    try {
      output = await handler(args);
    } catch (err) {
      throw new Error(`MCP tool error: ${errorMessage(err)}`, { cause: err });
    }
    return this.loaded.toResult(output);
  }
}
