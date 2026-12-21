import { useState, useCallback } from 'react';
import { CHAT_AUTOSCROLL_STORAGE } from '../../ai/chat/aiConnectionDefaults';
import { readPref, writePref } from '@core/shared/prefs';

export function useChatPreferences() {
  const [autoScroll, setAutoScrollState] = useState<boolean>(() => {
    const stored = readPref(CHAT_AUTOSCROLL_STORAGE);
    return stored === null ? true : stored === 'true';
  });

  const setAutoScroll = useCallback((enabled: boolean) => {
    setAutoScrollState(enabled);
    writePref(CHAT_AUTOSCROLL_STORAGE, String(enabled));
  }, []);

  return { autoScroll, setAutoScroll };
}
