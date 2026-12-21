import { useState } from 'react';
import type { DirectProvider } from './providers/directProviderCatalog';
import { readPref, writePref, removePref } from '@core/shared/prefs';
import { STORAGE_KEYS, getProviderKeyStorageName } from '@core/shared/storageKeys';

export function useAiSettings(initialProvider: DirectProvider = 'gemini') {
  const [provider, setProviderState] = useState<DirectProvider>(() => {
    const saved = (readPref(STORAGE_KEYS.aiDirectProvider) || readPref('complexity_ai_direct_provider')) as DirectProvider | null;
    return saved || initialProvider;
  });

  const [apiKey, setApiKeyState] = useState<string | null>(() => {
    const savedProvider = (readPref(STORAGE_KEYS.aiDirectProvider) as DirectProvider | null) || initialProvider;
    const activeKey = readPref(getProviderKeyStorageName(savedProvider)) || readPref(`complexity_ai_${savedProvider}_key`);
    return activeKey || null;
  });

  const setProvider = (newProvider: DirectProvider) => {
    writePref(STORAGE_KEYS.aiDirectProvider, newProvider);
    setProviderState(newProvider);
    const key = readPref(getProviderKeyStorageName(newProvider)) || readPref(`complexity_ai_${newProvider}_key`);
    setApiKeyState(key || null);
  };

  const setApiKey = (key: string, forProvider?: DirectProvider) => {
    const target = forProvider || provider;
    writePref(getProviderKeyStorageName(target), key);
    writePref(`complexity_ai_${target}_key`, key);
    setApiKeyState(key);
  };

  const clearApiKey = () => {
    removePref(getProviderKeyStorageName(provider));
    removePref(`complexity_ai_${provider}_key`);
    setApiKeyState(null);
  };

  return {
    provider,
    setProvider,
    apiKey,
    setApiKey,
    clearApiKey,
    isConnected: apiKey !== null,
    isReady: true,
  };
}
