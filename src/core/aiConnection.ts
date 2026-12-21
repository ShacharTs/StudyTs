/** Which AI connection the app uses and whether it is set up. Shared by Study for exams and the app status bar. */
import { API_PATHS } from '@core/shared/apiPaths';
import { STORAGE_KEYS, getProviderKeyStorageName } from '@core/shared/storageKeys';
import { readPref } from '@core/shared/prefs';
import { areaLog } from './logger';

const aiLog = areaLog('ai');

// The same flag the chat settings write; it has no STORAGE_KEYS entry, so the literal name lives here too.
export const OMNIROUTE_FLAG_STORAGE = 'complexity_ai_selected_is_omniroute';

export function isOmnirouteSelected(): boolean {
  return readPref(OMNIROUTE_FLAG_STORAGE) === 'true';
}

// Same default as the chat settings (useAiSettings('gemini')): a provider nobody switched away from is still the active one.
export function selectedDirectProvider(): string {
  return readPref(STORAGE_KEYS.aiDirectProvider) || readPref('complexity_ai_direct_provider') || 'gemini';
}

/** The key saved in this browser for a direct provider, or null. */
export function browserKeyFor(provider: string): string | null {
  return readPref(getProviderKeyStorageName(provider)) || readPref(`complexity_ai_${provider}_key`) || null;
}

/** 'omniroute' or the selected direct provider id. */
export function activeAiProvider(): string {
  return isOmnirouteSelected() ? 'omniroute' : selectedDirectProvider();
}

// A key saved in the server vault is not in the browser, so the server's configured list decides for that case.
// A failed status call reads as no connection, and the reason is logged so the line is not a silent guess.
export async function hasAiConnection(): Promise<boolean> {
  if (isOmnirouteSelected()) return Boolean(readPref(STORAGE_KEYS.aiOmnirouteKey));
  const provider = selectedDirectProvider();
  if (browserKeyFor(provider)) return true;
  try {
    const response = await fetch(API_PATHS.aiKeys);
    if (!response.ok) return false;
    const body = (await response.json()) as { configured?: unknown };
    return Array.isArray(body.configured) && body.configured.includes(provider);
  } catch (error) {
    aiLog.warn('AI key status check failed; treating the connection as missing.', undefined, error);
    return false;
  }
}
