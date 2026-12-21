import readline from 'readline';
import { errorMessage } from '../../../src/core/shared/valueHelpers.js';
import { log, scopedLog } from '../../utils/log.js';

// In the external process this goes to .logs/mcp.log (studyTsServer.ts picks it), never to stdout.
const mcpLog = scopedLog('mcp');

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

// The MCP tools/call result for a tool's output. BigInt (SQLite counts, PRAGMA rows) is written as a number.
export function toolTextResult(output: unknown): { content: Array<{ type: 'text'; text: string }> } {
  return { content: [{ type: 'text', text: JSON.stringify(output, (_key, value) => (typeof value === 'bigint' ? Number(value) : value)) }] };
}

class MethodNotFound extends Error {}

// Opportunistic probes are ordinary optional-method responses and should not flood the diagnostics log.
const OPTIONAL_PROBES = new Set(['server/discover', 'resources/list', 'resources/templates/list']);
const SUPPORTED_PROTOCOLS = new Set(['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25']);
// Unknown tool names are a caller mistake, so they get the JSON-RPC invalid-params code, not a tool result.
class InvalidParams extends Error {}

type RpcMessage = { id?: string | number; method?: string; params?: { name?: string; arguments?: Record<string, unknown>; protocolVersion?: string } };

// A line that is not JSON is logged and ignored.
function parseMessage(line: string): RpcMessage | null {
  try {
    return JSON.parse(line) as RpcMessage;
  } catch (parseErr) {
    mcpLog.warn('A message from the MCP client is not JSON; ignored', { start: line.slice(0, 200) }, parseErr);
    return null;
  }
}

function rpcErrorCode(err: unknown): number {
  if (err instanceof MethodNotFound) return -32601;
  return err instanceof InvalidParams ? -32602 : -32603;
}

// Bound the entire shutdown, including requests still running after the client disconnects.
const CLOSE_TIMEOUT_MS = 2000;

export abstract class BaseMcpServer {
  protected abstract readonly serverName: string;
  protected abstract readonly serverVersion: string;
  protected readonly instructions?: string;
  protected abstract readonly tools: McpToolDefinition[];

  protected abstract handleToolCall(name: string, args: Record<string, unknown>): Promise<unknown>;

  private stopping = false;
  private readonly inFlight = new Set<Promise<void>>();

  public start(): void {
    const rl = readline.createInterface({ input: process.stdin, terminal: false });
    rl.on('line', (line) => {
      if (this.stopping) return;
      const request = this.handleLine(line).finally(() => this.inFlight.delete(request));
      this.inFlight.add(request);
    });
    process.once('SIGINT', () => rl.close());
    process.once('SIGTERM', () => rl.close());
    rl.once('close', () => { void this.stop(); });
  }

  public async stop(): Promise<void> {
    if (this.stopping) return;
    this.stopping = true;
    const deadline = setTimeout(() => process.exit(0), CLOSE_TIMEOUT_MS);
    try {
      await Promise.allSettled([...this.inFlight]);
      mcpLog.info('MCP client closed the connection; exiting');
      await log.flush();
    } catch (err) {
      mcpLog.error('Closing the MCP server failed', undefined, err);
    } finally {
      clearTimeout(deadline);
    }
    process.exit(0);
  }

  private async handleLine(line: string): Promise<void> {
    const trimmed = line.trim();
    if (!trimmed) return;

    const msg = parseMessage(trimmed);
    if (!msg || msg.id === undefined || msg.id === null) return;

    try {
      this.sendResponse(msg.id, await this.route(msg));
    } catch (err) {
      if (!(err instanceof MethodNotFound && msg.method && OPTIONAL_PROBES.has(msg.method))) {
        mcpLog.warn(`MCP request ${String(msg.method)} refused`, undefined, err);
      }
      this.sendResponse(msg.id, undefined, { code: rpcErrorCode(err), message: errorMessage(err) });
    }
  }

  /** The JSON-RPC result for a request; throws MethodNotFound for methods this server does not speak. */
  private async route(msg: RpcMessage): Promise<unknown> {
    switch (msg.method) {
      case 'initialize': {
        const requested = msg.params?.protocolVersion;
        mcpLog.info('MCP client connected', { pid: process.pid });
        return {
          protocolVersion: requested && SUPPORTED_PROTOCOLS.has(requested) ? requested : '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: this.serverName, version: this.serverVersion },
          ...(this.instructions ? { instructions: this.instructions } : {}),
        };
      }
      case 'tools/list':
        return { tools: this.tools };
      case 'tools/call':
        return this.callTool(msg.params?.name as string, msg.params?.arguments ?? {});
      case 'ping':
        return {};
      default:
        throw new MethodNotFound(`Method not found: ${msg.method}`);
    }
  }

  private async callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    if (!this.tools.some((t) => t.name === name)) throw new InvalidParams(`Unknown tool: ${String(name)}`);
    // Per MCP SEP-1303 a failing tool returns isError, so the model can read the message and retry with other input.
    const started = Date.now();
    try {
      const output = await this.handleToolCall(name, args);
      mcpLog.info(`Tool ${name} done`, { durationMs: Date.now() - started });
      return toolTextResult(output);
    } catch (err) {
      mcpLog.warn(`Tool ${name} failed`, { durationMs: Date.now() - started, args: Object.keys(args).join(', ') }, err);
      return { content: [{ type: 'text', text: errorMessage(err) }], isError: true };
    }
  }

  protected sendResponse(id: string | number, result?: unknown, error?: { code: number; message: string }): void {
    const res = { jsonrpc: '2.0', id, ...(error ? { error } : { result }) };
    process.stdout.write(JSON.stringify(res) + '\n');
  }
}
