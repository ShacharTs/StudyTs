import React, { useEffect, useRef, useState } from 'react';
import { COMMON_TEXT, SETTINGS_TEXT } from '../../i18n/dictionary';
import { apiJson } from '@core/apiClient';
import { clearAllPrefs } from '@core/shared/prefs';
import { deleteSavedChat } from '../../ai/chat/chatSessionApi';
import { Banner, Button } from '../designNext/ui';
import { AppDialog } from '../designNext/ui/AppDialog';
import { SettingsGroup, SettingsRow } from './SettingsRow';
import { BackupRestoreGroup } from './BackupRestoreGroup';

interface StorageSettingsTabProps {
  val: (input?: unknown) => string;
}

type Notice = { tone: 'success' | 'danger'; text: string };

// Everything "Reset all" removes: the saved AI chat and AI keys on the server, then this window's local settings.
async function resetAllLocalData(): Promise<void> {
  await deleteSavedChat();
  await apiJson('/api/ai/keys', { method: 'DELETE' });
  clearAllPrefs();
}

// Figma 04 Settings · Storage & data: a "Data on this computer" card (Clear/Reset per row) and Backup and restore.
// The banner says "Cleared" only once the server really removed the data.
export const StorageSettingsTab: React.FC<StorageSettingsTabProps> = ({ val }) => {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(hideTimer.current), []);

  const show = (next: Notice) => {
    clearTimeout(hideTimer.current);
    setNotice(next);
    hideTimer.current = setTimeout(() => setNotice(null), 3000);
  };
  const run = async (action: () => Promise<void>): Promise<boolean> => {
    try {
      await action();
      show({ tone: 'success', text: val(SETTINGS_TEXT.clearedSuccess) });
      return true;
    } catch {
      show({ tone: 'danger', text: val(SETTINGS_TEXT.clearFailed) });
      return false;
    }
  };

  const handleResetAll = async () => {
    setConfirmReset(false);
    if (await run(resetAllLocalData)) setTimeout(() => window.location.reload(), 800);
  };

  return (
    <>
      {notice && <Banner tone={notice.tone}>{notice.text}</Banner>}
      <SettingsGroup title={val(SETTINGS_TEXT.storageGroup)}>
        <SettingsRow title={val(SETTINGS_TEXT.chatHistoryTitle)} hint={val(SETTINGS_TEXT.chatHistoryHint)}>
          <Button size="sm" aria-label={val(SETTINGS_TEXT.clearChatHistory)} onClick={() => void run(deleteSavedChat)}>
            {val(SETTINGS_TEXT.clearButton)}
          </Button>
        </SettingsRow>
        <SettingsRow title={val(SETTINGS_TEXT.resetTitle)} hint={val(SETTINGS_TEXT.resetHint)}>
          <Button size="sm" variant="danger" aria-label={val(SETTINGS_TEXT.resetAll)} onClick={() => setConfirmReset(true)}>
            {val(SETTINGS_TEXT.resetButton)}
          </Button>
        </SettingsRow>
      </SettingsGroup>
      <BackupRestoreGroup val={val} />
      <AppDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title={val(SETTINGS_TEXT.resetConfirmTitle)}
        description={val(SETTINGS_TEXT.resetConfirmText)}
        confirm={{ label: val(SETTINGS_TEXT.resetButton), cancelLabel: val(COMMON_TEXT.cancel), onConfirm: () => void handleResetAll() }}
      />
    </>
  );
};
