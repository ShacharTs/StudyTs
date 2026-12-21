import type { ConnectInfo } from './useConnectAi';

export const DEFAULT_CODEX_PATH = '~/.codex/config.toml';
export const DEFAULT_ANTIGRAVITY_PATH = '~/.gemini/config/mcp_config.json';
export const DEFAULT_GEMINI_PATH = '~/.gemini/settings.json';

// Prompts the user pastes into the AI app itself. They stay in English in both languages: the AI reads them, and
// the commands and config inside must not be translated.
export function claudeSetupPrompt(info: ConnectInfo): string {
  return [
    'Connect the StudyTs MCP server to Claude Code for my user, so it works in every folder.',
    '1. Run: claude mcp remove studyts --scope user   (it is fine if it says there is nothing to remove)',
    `2. Run exactly this command, do not change any path in it:\n${info.claudeCodeCommand}`,
    '3. Run: claude mcp list   and show me the studyts line. It should say Connected.',
    '4. Do not change any other MCP server or setting.',
    '5. Tell me to open a new claude session and ask it to list my StudyTs courses.',
  ].join('\n');
}

export function codexSetupPrompt(info: ConnectInfo): string {
  const file = info.codexConfigPath ?? DEFAULT_CODEX_PATH;
  return [
    'Connect the StudyTs MCP server to Codex.',
    `1. Make a backup copy of ${file} if it exists.`,
    '2. In that file, delete any [mcp_servers.studyts] and [mcp_servers.studyts.env] sections.',
    `3. Add exactly this at the end of the file, do not change any path in it:\n${info.codexToml}`,
    '4. Do not change any other server or setting.',
    '5. Run: codex mcp list   and show me the studyts line.',
    '6. Tell me to start a new codex session and ask it to list my StudyTs courses.',
  ].join('\n');
}

function jsonFileSetupPrompt(appName: string, file: string, genericJson: string, reloadStep: string): string {
  return [
    `Connect the StudyTs MCP server to ${appName}.`,
    `1. Make a backup copy of ${file} if it exists.`,
    `2. In that file, add this "studyts" entry inside "mcpServers" (create "mcpServers" if it is missing), do not change any path in it:\n${genericJson}`,
    '3. Do not change any other server or setting.',
    `4. ${reloadStep}`,
  ].join('\n');
}

export function antigravitySetupPrompt(info: ConnectInfo): string {
  return jsonFileSetupPrompt(
    'Antigravity',
    info.antigravityConfigPath ?? DEFAULT_ANTIGRAVITY_PATH,
    info.genericJson,
    'Tell me to reload or restart Antigravity (or refresh MCP Servers) and ask it to list my StudyTs courses.',
  );
}

export function geminiSetupPrompt(info: ConnectInfo): string {
  return jsonFileSetupPrompt(
    'Gemini CLI',
    info.geminiCliConfigPath ?? DEFAULT_GEMINI_PATH,
    info.genericJson,
    'Tell me to start a new gemini session, run /mcp to verify studyts is listed, and ask it to list my StudyTs courses.',
  );
}

// EXPERIMENTAL: Claude Desktop is not tested yet.
export function claudeDesktopSetupPrompt(info: ConnectInfo): string {
  return jsonFileSetupPrompt(
    'Claude Desktop',
    info.claudeDesktopConfigPath ?? 'claude_desktop_config.json',
    info.genericJson,
    'Tell me to quit Claude Desktop completely and start it again, then check Settings > Developer.',
  );
}
