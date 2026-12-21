import { spawn, type ChildProcess } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DATA_ROOT, PACKAGE_ROOT } from '../runtime/appPaths.js';
import { getBuiltInLaunch } from './linker.js';
import { writeAtomicSync } from '../utils/atomicWrite.js';
import databaseUrl from '../../prisma/databaseUrl.cjs';
import { probeLaunch } from './probeLaunch.js';
import { stopStdioChild } from './stdioShutdown.js';
import type { ClientEntry } from './mcpServerContracts.js';
import { shutdownStatus } from '../utils/shutdownProgress.js';

const CLIENT_SERVER_NAME = 'studyts';

export type { ClientEntry } from './mcpServerContracts.js';

type Env = NodeJS.ProcessEnv;

// This URL identifies the broker to contact, including when the AI client runs from a different directory.
function entryEnv(env: Env): Record<string, string> {
  const result: Record<string, string> = { STUDYTS_HOME: DATA_ROOT };
  if (getBuiltInLaunch().args.includes('--import')) result.TSX_TSCONFIG_PATH = path.join(PACKAGE_ROOT, 'tsconfig.json');
  result.DATABASE_URL = databaseUrl.resolveDatabaseUrl(env.DATABASE_URL, path.join(PACKAGE_ROOT, 'prisma'));
  return result;
}

// Windows MCP clients can reject ELECTRON_RUN_AS_NODE in server configuration.
function findWindowsNode(env: Env): string | undefined {
  const searchPath = env.Path ?? env.PATH ?? '';
  const directories = [...searchPath.split(path.delimiter), path.join(env.ProgramFiles ?? 'C:/Program Files', 'nodejs')];
  for (const directory of directories) {
    const absolute = directory.trim().replace(/^"|"$/g, '');
    if (!path.isAbsolute(absolute)) continue;
    const candidate = path.join(absolute, 'node.exe');
    if (fs.statSync(candidate, { throwIfNoEntry: false })?.isFile()) return candidate;
  }
  return undefined;
}

// What any MCP client must run to start the StudyTs server. The installed app has no Node, so its own executable
// runs the bundled script as plain Node. An AppImage mounts itself at a new path on every launch, so a script path
// inside it would go stale; there the image is started with --mcp instead.
export function buildClientEntry(env: Env = process.env): ClientEntry {
  if (env.STUDYTS_DESKTOP === '1' && env.APPIMAGE) return { command: env.APPIMAGE, args: ['--mcp'] };
  const launch = getBuiltInLaunch();
  if (env.STUDYTS_DESKTOP === '1' && env.STUDYTS_NODE_BIN) {
    const node = process.platform === 'win32' ? findWindowsNode(env) : undefined;
    if (node) return { command: node, args: launch.args, env: entryEnv(env) };
    return { command: env.STUDYTS_NODE_BIN, args: launch.args, env: { ELECTRON_RUN_AS_NODE: '1', ...entryEnv(env) } };
  }
  return { command: launch.command, args: launch.args, env: entryEnv(env) };
}

// The `mcpServers` shape is what Claude Code's .mcp.json reads, and most other MCP apps read it too, so it is also
// what Settings offers for an app StudyTs has not been tested with.
export function genericMcpJson(entry: ClientEntry): string {
  return JSON.stringify({ mcpServers: { [CLIENT_SERVER_NAME]: entry } }, null, 2);
}

// Codex reads TOML (~/.codex/config.toml). A JSON string is also a valid TOML basic string.
export function codexToml(entry: ClientEntry): string {
  const lines = [
    `[mcp_servers.${CLIENT_SERVER_NAME}]`,
    `command = ${JSON.stringify(entry.command)}`,
    `args = ${JSON.stringify(entry.args)}`,
  ];
  const env = Object.entries(entry.env ?? {});
  if (env.length) {
    lines.push('', `[mcp_servers.${CLIENT_SERVER_NAME}.env]`, ...env.map(([key, value]) => `${key} = ${JSON.stringify(value)}`));
  }
  return lines.join('\n');
}

// The name must come before -e: claude's -e takes a list, so a name placed after it is read as another variable
// ("Invalid environment variable format: studyts"). --scope sits between them and ends nothing; the -- ends the list.
export function claudeCodeAddArgs(entry: ClientEntry): string[] {
  const envFlags = Object.entries(entry.env ?? {}).flatMap(([key, value]) => ['-e', `${key}=${value}`]);
  return ['mcp', 'add', CLIENT_SERVER_NAME, '--scope', 'user', ...envFlags, '--', entry.command, ...entry.args];
}

export function codexAddArgs(entry: ClientEntry): string[] {
  const envFlags = Object.entries(entry.env ?? {}).flatMap(([key, value]) => ['--env', `${key}=${value}`]);
  return ['mcp', 'add', CLIENT_SERVER_NAME, ...envFlags, '--', entry.command, ...entry.args];
}

const quoteForShell = (arg: string) => (/[\s"&|<>^]/.test(arg) ? `"${arg.split('"').join('\\"')}"` : arg);

// The same command, written out so a person can paste it into a terminal.
export function commandLine(program: string, args: string[]): string {
  return [program, ...args].map(quoteForShell).join(' ');
}

const CLI_TIMEOUT_MS = 60_000;
const activeClientCommands = new Set<ChildProcess>();

export function stopClientCommands(): void {
  for (const child of activeClientCommands) void stopStdioChild(child);
}

export type CliRunner = (program: string, args: string[]) => Promise<string>;

// spawn, not execFile: inside Electron, execFile treats any command that mentions ".asar" as a file in that archive
// and fails with "Invalid package", and the installed app's server path does mention it. The claude shim can be a
// .cmd file on Windows, which only runs through a shell, so there each argument is quoted for cmd.
export const runCli: CliRunner = (program, args) => new Promise((resolve, reject) => {
  if (shutdownStatus().started) {
    reject(new Error('StudyTs is shutting down'));
    return;
  }
  const child = process.platform === 'win32' && !/\.exe$/i.test(program)
    ? spawn(commandLine(program, args), { shell: true, windowsHide: true })
    : spawn(program, args, { windowsHide: true });
  let stdout = '';
  let stderr = '';
  activeClientCommands.add(child);
  const timer = setTimeout(() => {
    reject(new Error(`${program} did not exit in time`));
    void stopStdioChild(child);
  }, CLI_TIMEOUT_MS);
  child.stdout?.on('data', (chunk: Buffer) => { stdout += chunk.toString(); });
  child.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
  child.on('error', (err) => { clearTimeout(timer); reject(err); });
  child.on('close', (code) => {
    clearTimeout(timer);
    activeClientCommands.delete(child);
    if (code === 0) resolve(stdout);
    else reject(new Error(stderr.trim() || stdout.trim() || `${program} exited with code ${code}`));
  });
});

// The user-scope studyts entry as Claude Code saved it in ~/.claude.json, kept so a failed replace can put it back.
export function readClaudeCodeEntry(configPath = path.join(os.homedir(), '.claude.json')): unknown {
  try {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { mcpServers?: Record<string, unknown> };
    return config.mcpServers?.[CLIENT_SERVER_NAME];
  } catch {
    return undefined;
  }
}

export interface ClaudeCodeDeps {
  run?: CliRunner;
  probe?: (entry: ClientEntry) => Promise<void>;
  previous?: () => unknown;
}

// Replaces any older studyts entry (`claude mcp add` refuses a name that exists) without ever leaving the user with
// none: the new launch must answer first, Claude Code must be there, and if the add still fails the old entry goes
// back exactly as it was.
export async function addToClaudeCode(entry: ClientEntry, deps: ClaudeCodeDeps = {}): Promise<void> {
  const { run = runCli, probe = probeLaunch, previous = readClaudeCodeEntry } = deps;
  await probe(entry);
  await run('claude', ['--version']);
  const old = previous();
  await run('claude', ['mcp', 'remove', '--scope', 'user', CLIENT_SERVER_NAME]).catch(() => undefined);
  try {
    await run('claude', claudeCodeAddArgs(entry));
  } catch (err) {
    if (old) await run('claude', ['mcp', 'add-json', CLIENT_SERVER_NAME, JSON.stringify(old), '--scope', 'user']).catch(() => undefined);
    throw err;
  }
}

export async function removeFromClaudeCode(): Promise<void> {
  await runCli('claude', ['mcp', 'remove', '--scope', 'user', CLIENT_SERVER_NAME]);
}

// What a client's saved studyts entry means for this copy of StudyTs. `stale`: it starts a different program (for
// example a git folder, not this install). `wrongData`: it starts this program but opens another data folder, so
// the AI would read and write courses this app never shows. `dataFolder` is the folder the entry would open.
export interface ClientStatus {
  connected: boolean;
  cliMissing?: boolean;
  stale?: boolean;
  wrongData?: boolean;
  dataFolder?: string | null;
  // The program a stale entry starts instead of this app.
  program?: string;
}

export type ClaudeCodeStatus = ClientStatus;

interface RegisteredLaunch {
  command: string;
  args: string[];
  env: Record<string, string>;
}

const normPath = (p: string) => p.trim().replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase();
const samePath = (a: string, b: string) => normPath(a) === normPath(b);

// `claude mcp get` prints "  Command: <exe>", "  Args: <space-joined args>" and an "  Environment:" block of
// "    KEY=value" lines for a stdio server.
function registeredLaunch(output: string): RegisteredLaunch | null {
  const command = /^\s*Command:\s*(.+)$/m.exec(output)?.[1];
  if (!command) return null;
  const args = /^\s*Args:\s*(.*)$/m.exec(output)?.[1] ?? '';
  const env: Record<string, string> = {};
  const block = /^\s*Environment:[ \t]*\r?\n((?:[ \t]{3,}\S[^\n]*\n?)*)/m.exec(output)?.[1] ?? '';
  for (const line of block.split('\n')) {
    const at = line.indexOf('=');
    if (at > 0) env[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  return { command, args: args ? [args] : [], env };
}

// The folder a registered launch would open. Without STUDYTS_HOME the bundled server falls back to the folder it
// was installed in, which is never the user's data, so that counts as a wrong folder (null). The one exception is a
// launch that sets no folder itself either (`StudyTs --mcp` on an AppImage), which finds the app's data folder alone.
function registeredDataFolder(launch: RegisteredLaunch, entry: ClientEntry, dataRoot: string): string | null {
  if (launch.env.STUDYTS_HOME) return launch.env.STUDYTS_HOME;
  return entry.env?.STUDYTS_HOME ? null : dataRoot;
}

function databaseMatches(launch: RegisteredLaunch, entry: ClientEntry): boolean {
  const want = entry.env?.DATABASE_URL;
  const have = launch.env.DATABASE_URL;
  return !want || !have || samePath(want, have);
}

// Compares a saved entry with what this copy would write: first the program, then the data folder it opens.
export function compareLaunch(launch: RegisteredLaunch, entry: ClientEntry, dataRoot: string = DATA_ROOT): ClientStatus {
  const sameProgram = samePath(launch.command, entry.command) && samePath(launch.args.join(' '), entry.args.join(' '));
  const dataFolder = registeredDataFolder(launch, entry, dataRoot);
  if (!sameProgram) return { connected: false, stale: true, dataFolder, program: [launch.command, ...launch.args].join(' ') };
  if (dataFolder === null || !samePath(dataFolder, dataRoot) || !databaseMatches(launch, entry)) {
    return { connected: false, wrongData: true, dataFolder };
  }
  return { connected: true, dataFolder };
}

// `claude mcp get` exits non-zero when the server is not registered; a shell that cannot find claude at all says so
// in its error text, which the UI shows as "Claude Code not found" instead of "not registered". A registered entry only
// counts as connected when it launches this app's own server on this app's data folder; output we cannot read is
// trusted rather than flagged.
export function toClaudeCodeStatus(err: Error | null, output = '', entry?: ClientEntry, dataRoot: string = DATA_ROOT): ClaudeCodeStatus {
  if (err) {
    const cliMissing = /ENOENT|not recognized|command not found/i.test(err.message);
    return cliMissing ? { connected: false, cliMissing } : { connected: false };
  }
  const registered = registeredLaunch(output);
  if (!entry || !registered) return { connected: true };
  return compareLaunch(registered, entry, dataRoot);
}

export function claudeCodeStatus(entry: ClientEntry): Promise<ClaudeCodeStatus> {
  return runCli('claude', ['mcp', 'get', CLIENT_SERVER_NAME]).then(
    (out) => toClaudeCodeStatus(null, out, entry),
    (err: Error) => toClaudeCodeStatus(err),
  );
}

function asLaunch(value: unknown): RegisteredLaunch | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as { command?: unknown; args?: unknown; env?: unknown };
  if (typeof raw.command !== 'string') return null;
  const args = Array.isArray(raw.args) ? raw.args.map(String) : [];
  const env = raw.env && typeof raw.env === 'object' ? Object.fromEntries(Object.entries(raw.env).map(([k, v]) => [k, String(v)])) : {};
  return { command: raw.command, args, env };
}

// EXPERIMENTAL, NOT TESTED against a real Claude Desktop yet (it cannot run in the cloud build). Claude Desktop reads
// claude_desktop_config.json; Windows and macOS only, since there is no Linux build. Returns null elsewhere.
export function claudeDesktopConfigPath(platform: NodeJS.Platform = process.platform, env: Env = process.env): string | null {
  const home = os.homedir();
  if (platform === 'win32') return path.join(env.APPDATA ?? path.join(home, 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json');
  if (platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
  return null;
}

// Adds or replaces only the studyts entry; every other server and setting in the user's file is kept, and the
// previous file is saved next to it. A file that is not valid JSON is never touched.
export function addToJsonMcpConfig(entry: ClientEntry, configPath: string): { path: string; backup?: string } {
  let config: { mcpServers?: Record<string, unknown> } = {};
  let backup: string | undefined;
  if (fs.existsSync(configPath)) {
    const raw = fs.readFileSync(configPath, 'utf8');
    try {
      config = raw.trim() ? JSON.parse(raw) : {};
    } catch {
      throw new Error(`${configPath} is not valid JSON, so it was left unchanged. Fix or remove it, then try again.`);
    }
    backup = `${configPath}.studyts.bak`;
    fs.copyFileSync(configPath, backup);
  }
  config.mcpServers = { ...config.mcpServers, [CLIENT_SERVER_NAME]: entry };
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  writeAtomicSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
  return { path: configPath, backup };
}

// Status read straight from a JSON mcpServers config file. A file that is missing or not valid JSON has no studyts
// entry as far as StudyTs can tell. Stale and wrong-data states come from the same comparison as Codex.
export function jsonMcpStatus(entry: ClientEntry, configPath: string | null, dataRoot: string = DATA_ROOT): ClientStatus {
  if (!configPath) return { connected: false };
  let config: { mcpServers?: Record<string, unknown> };
  try {
    config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as typeof config;
  } catch {
    return { connected: false };
  }
  const launch = asLaunch(config?.mcpServers?.[CLIENT_SERVER_NAME]);
  return launch ? compareLaunch(launch, entry, dataRoot) : { connected: false };
}

export const addToClaudeDesktop = addToJsonMcpConfig;

export function claudeDesktopStatus(entry: ClientEntry, configPath: string | null = claudeDesktopConfigPath(), dataRoot: string = DATA_ROOT): ClientStatus {
  return jsonMcpStatus(entry, configPath, dataRoot);
}

// Antigravity loads global MCP servers from ~/.gemini/config/mcp_config.json.
export function antigravityConfigPath(env: Env = process.env): string {
  if (env.ANTIGRAVITY_MCP_CONFIG) return env.ANTIGRAVITY_MCP_CONFIG;
  return path.join(os.homedir(), '.gemini', 'config', 'mcp_config.json');
}

export function antigravityStatus(entry: ClientEntry, configPath: string = antigravityConfigPath(), dataRoot: string = DATA_ROOT): ClientStatus {
  return jsonMcpStatus(entry, configPath, dataRoot);
}

// Gemini CLI stores mcpServers in ~/.gemini/settings.json (or under GEMINI_CLI_HOME).
export function geminiCliConfigPath(env: Env = process.env): string {
  return path.join(env.GEMINI_CLI_HOME ?? os.homedir(), '.gemini', 'settings.json');
}

export function geminiCliStatus(entry: ClientEntry, configPath: string = geminiCliConfigPath(), dataRoot: string = DATA_ROOT): ClientStatus {
  return jsonMcpStatus(entry, configPath, dataRoot);
}

export function codexConfigPath(env: Env = process.env): string {
  return path.join(env.CODEX_HOME ?? path.join(os.homedir(), '.codex'), 'config.toml');
}

// Reads only the [mcp_servers.studyts] and [mcp_servers.studyts.env] tables that codexToml / `codex mcp add` write.
// Values there are TOML basic strings, which JSON.parse reads.
// One TOML value as Codex writes it: a "basic" string (JSON-compatible), a 'literal' string (Codex uses these for
// any value with a backslash, so every Windows path), or an array of either.
const TOML_STRING = /"(?:[^"\\]|\\.)*"|'[^']*'/g;
export function parseTomlValue(raw: string): unknown {
  const value = raw.trim();
  if (value.startsWith("'") && value.endsWith("'") && value.length >= 2) return value.slice(1, -1);
  if (value.startsWith('[') && value.endsWith(']')) return (value.match(TOML_STRING) ?? []).map(parseTomlValue);
  return JSON.parse(value);
}

export function parseCodexEntry(toml: string): RegisteredLaunch | null {
  const table = (name: string) => {
    const lines = toml.split(/\r?\n/);
    const start = lines.findIndex((line) => line.trim() === `[${name}]`);
    if (start < 0) return null;
    const values: Record<string, unknown> = {};
    for (const line of lines.slice(start + 1)) {
      if (line.trim().startsWith('[')) break;
      const match = /^\s*("?)([\w.-]+)\1\s*=\s*(.+?)\s*$/.exec(line);
      if (!match) continue;
      try { values[match[2]] = parseTomlValue(match[3]); } catch { /* not a value StudyTs reads */ }
    }
    return values;
  };
  const server = table(`mcp_servers.${CLIENT_SERVER_NAME}`);
  if (!server) return null;
  return asLaunch({ ...server, env: table(`mcp_servers.${CLIENT_SERVER_NAME}.env`) ?? server.env });
}

export function codexStatus(entry: ClientEntry, configPath = codexConfigPath(), dataRoot: string = DATA_ROOT): ClientStatus {
  let toml: string;
  try {
    toml = fs.readFileSync(configPath, 'utf8');
  } catch {
    return { connected: false };
  }
  const launch = parseCodexEntry(toml);
  return launch ? compareLaunch(launch, entry, dataRoot) : { connected: false };
}

// Codex Desktop can install its CLI without adding it to the PATH inherited by StudyTs.
export function codexProgram(env: Env = process.env, platform = process.platform): string {
  if (platform !== 'win32') return 'codex';
  if (env.CODEX_CLI_PATH && path.isAbsolute(env.CODEX_CLI_PATH) && fs.existsSync(env.CODEX_CLI_PATH)) return env.CODEX_CLI_PATH;
  if (!env.LOCALAPPDATA) return 'codex';
  const root = path.join(env.LOCALAPPDATA, 'OpenAI', 'Codex', 'bin');
  try {
    const versions = fs.readdirSync(root, { withFileTypes: true }).filter((item) => item.isDirectory());
    const candidates = versions.map((item) => path.join(root, item.name, 'codex.exe'))
      .filter(fs.existsSync).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
    return candidates[0] ?? 'codex';
  } catch {
    return 'codex';
  }
}

// Check the server first, then let Codex replace its own registration without deleting it first.
export async function addToCodex(entry: ClientEntry, probe: (entry: ClientEntry) => Promise<void> = probeLaunch): Promise<void> {
  await probe(entry);
  const program = codexProgram();
  await runCli(program, ['--version']);
  await runCli(program, codexAddArgs(entry));
}
