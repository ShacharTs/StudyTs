/** What the app status bar shows: the data folder, the AI apps connected over MCP, the AI connection and the app version. */
import { useEffect, useState } from 'react';
import { activeAiProvider, hasAiConnection } from '@core/aiConnection';
import { DIRECT_PROVIDERS } from '../../../ai/providers/directProviderCatalog';

export interface AppStatus {
  dataFolder: string | null;
  // Names of the AI apps whose MCP entry opens this copy of StudyTs; null while unknown.
  mcpApps: string[] | null;
  // Display name of the AI provider when it is set up, '' when it is not, null while unknown.
  aiProvider: string | null;
  version: string | null;
}

interface ConnectInfoBody {
  dataFolder?: string;
}

type ClientStatusBody = Record<string, { connected?: boolean; stale?: boolean; wrongData?: boolean } | undefined>;

const EMPTY: AppStatus = { dataFolder: null, mcpApps: null, aiProvider: null, version: null };
const FIXED_NAMES: Record<string, string> = { codex: 'Codex', 'claude-desktop': 'Claude Desktop' };

async function readJson<T>(fetchFn: typeof fetch, url: string): Promise<T | null> {
  try {
    const res = await fetchFn(url);
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    // The bar is informational; a missing route or a failed read shows "unknown" rather than an error.
    return null;
  }
}

// Connected and pointing at this copy and its data folder; stale or wrong-data entries do not count.
export function connectedAppNames(statuses: ClientStatusBody | null): string[] | null {
  if (!statuses) return null;
  return Object.entries(statuses)
    .filter(([, s]) => s?.connected && !s.stale && !s.wrongData)
    .map(([id]) => FIXED_NAMES[id] ?? id);
}

export function providerDisplayName(provider: string): string {
  if (provider === 'omniroute') return 'OmniRoute';
  return DIRECT_PROVIDERS.find((p) => p.id === provider)?.name ?? provider;
}

async function readAiProvider(): Promise<string> {
  return (await hasAiConnection()) ? providerDisplayName(activeAiProvider()) : '';
}

async function readVersion(): Promise<string | null> {
  const desktop = typeof window === 'undefined' ? undefined : window.studytsDesktop;
  if (!desktop) return null;
  try {
    return (await desktop.update.getState()).currentVersion || null;
  } catch {
    return null;
  }
}

async function readStatus(fetchFn: typeof fetch): Promise<AppStatus> {
  const [info, statuses, aiProvider, version] = await Promise.all([
    readJson<ConnectInfoBody>(fetchFn, '/api/mcp/connect-info'),
    readJson<ClientStatusBody>(fetchFn, '/api/mcp/client-status'),
    readAiProvider(),
    readVersion(),
  ]);
  return { dataFolder: info?.dataFolder ?? null, mcpApps: connectedAppNames(statuses), aiProvider, version };
}

/** Read once on mount and again whenever `refreshKey` changes (the app passes whether Settings is open). No polling. */
export function useAppStatus(refreshKey: unknown, fetchFn: typeof fetch = fetch): AppStatus {
  const [status, setStatus] = useState<AppStatus>(EMPTY);
  useEffect(() => {
    let cancelled = false;
    void readStatus(fetchFn).then((next) => { if (!cancelled) setStatus(next); });
    return () => { cancelled = true; };
  }, [fetchFn, refreshKey]);
  return status;
}
