import { useState, useEffect, useCallback } from 'react';
import { errorMessage } from '@core/shared/valueHelpers';

export interface ConnectInfo {
  genericJson: string;
  codexToml: string;
  codexCommand: string;
  claudeCodeCommand: string;
  // Where Codex keeps its servers (~/.codex/config.toml, or under CODEX_HOME).
  codexConfigPath?: string;
  // Where Antigravity keeps its global MCP servers (~/.gemini/config/mcp_config.json).
  antigravityConfigPath?: string;
  // Where Gemini CLI keeps its servers (~/.gemini/settings.json).
  geminiCliConfigPath?: string;
  // Experimental: where Claude Desktop keeps its servers; null/absent where it does not exist (Linux).
  claudeDesktopConfigPath?: string | null;
  // The data folder every entry written from this copy opens; devCopy marks a git checkout.
  dataFolder?: string;
  devCopy?: boolean;
}

export type ConnectOutcome = { id: string; ok: true; removed?: boolean } | { id: string; ok: false; reason: string };

// `stale`: the saved entry starts another copy of StudyTs. `wrongData`: it starts this one on another data folder.
export interface ClaudeCodeConnection {
  connected: boolean;
  cliMissing?: boolean;
  stale?: boolean;
  wrongData?: boolean;
  dataFolder?: string | null;
  program?: string;
}

export type ClientConnection = ClaudeCodeConnection;

export function useConnectAi(fetchFn: typeof fetch = fetch) {
  const [info, setInfo] = useState<ConnectInfo | null>(null);
  // Null while unknown or when the server is older than the status route; the panel then shows no chip.
  const [claudeCode, setClaudeCode] = useState<ClaudeCodeConnection | null>(null);
  const [outcome, setOutcome] = useState<ConnectOutcome | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchFn('/api/mcp/connect-info')
      .then((res) => (res.ok ? (res.json() as Promise<ConnectInfo>) : null))
      // An older server without this route answers with something else; show no panel rather than a broken one.
      .then((data) => { if (!cancelled) setInfo(typeof data?.genericJson === 'string' ? data : null); })
      .catch((err: unknown) => {
        if (!cancelled) setOutcome({ id: 'info', ok: false, reason: errorMessage(err) });
      });
    return () => { cancelled = true; };
  }, [fetchFn]);

  const refreshClaudeCode = useCallback(() => {
    fetchFn('/api/mcp/claude-code/status')
      .then((res) => (res.ok ? (res.json() as Promise<ClaudeCodeConnection>) : null))
      .then((data) => setClaudeCode(typeof data?.connected === 'boolean' ? data : null))
      .catch(() => setClaudeCode(null));
  }, [fetchFn]);

  useEffect(refreshClaudeCode, [refreshClaudeCode]);

  // Codex, keyed by client id. Empty when the server is older than this route.
  const [clients, setClients] = useState<Record<string, ClientConnection>>({});
  const refreshClients = useCallback(() => {
    fetchFn('/api/mcp/client-status')
      .then((res) => (res.ok ? (res.json() as Promise<Record<string, ClientConnection>>) : {}))
      .then((data) => setClients(data && typeof data === 'object' ? (data as Record<string, ClientConnection>) : {}))
      .catch(() => setClients({}));
  }, [fetchFn]);

  useEffect(refreshClients, [refreshClients]);

  const post = useCallback(async (id: string, action: 'connect' | 'disconnect') => {
    setBusyId(id);
    setOutcome(null);
    try {
      const res = await fetchFn(`/api/mcp/${action}/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true }),
      });
      const body = (await res.json()) as { error?: string };
      setOutcome(res.ok ? { id, ok: true, removed: action === 'disconnect' } : { id, ok: false, reason: body.error ?? `HTTP ${res.status}` });
    } catch (err) {
      setOutcome({ id, ok: false, reason: errorMessage(err) });
    } finally {
      setBusyId(null);
      if (id === 'claude-code') refreshClaudeCode();
      else refreshClients();
    }
  }, [fetchFn, refreshClaudeCode, refreshClients]);

  const connect = useCallback((id: string) => post(id, 'connect'), [post]);
  const disconnect = useCallback((id: string) => post(id, 'disconnect'), [post]);

  return { info, outcome, busyId, claudeCode, clients, connect, disconnect };
}
