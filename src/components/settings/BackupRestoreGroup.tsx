import { useCallback, useEffect, useRef, useState } from 'react';
import { COMMON_TEXT, SETTINGS_TEXT } from '../../i18n/dictionary';
import { ApiError, apiJson } from '@core/apiClient';
import { Banner, Button } from '../designNext/ui';
import { AppDialog } from '../designNext/ui/AppDialog';
import { SettingsGroup, SettingsRow } from './SettingsRow';

type Val = (input?: unknown) => string;

interface BackupStatus {
  canRestore: boolean;
  pending: { createdAt: string; legacy?: boolean } | null;
  lastSafetyCopy: string | null;
}

const ERROR_TEXT: Record<string, unknown> = {
  course_archive: SETTINGS_TEXT.restoreErrorCourseArchive,
  not_backup: SETTINGS_TEXT.restoreErrorNotBackup,
  unsafe_path: SETTINGS_TEXT.restoreErrorNotBackup,
  corrupt: SETTINGS_TEXT.restoreErrorNotBackup,
  unsupported_version: SETTINGS_TEXT.restoreErrorNewer,
  too_large: SETTINGS_TEXT.restoreErrorTooLarge,
  restore_unavailable: SETTINGS_TEXT.restoreUnavailable,
};

function restoreErrorText(val: Val, err: unknown): string {
  const code = err instanceof ApiError ? (err.body as { code?: string } | null)?.code : undefined;
  return val(ERROR_TEXT[code ?? ''] ?? SETTINGS_TEXT.restoreErrorFailed);
}

// Sends the chosen zip; the server checks it and keeps it for the next start. Nothing here changes current data.
function uploadBackup(file: File): Promise<unknown> {
  return apiJson('/api/data-backup/restore', {
    method: 'POST',
    headers: { 'Content-Type': 'application/zip', 'x-studyts-restore': 'confirm' },
    body: file,
  });
}

function pendingText(val: Val, pending: NonNullable<BackupStatus['pending']>): string {
  const date = pending.createdAt ? new Date(pending.createdAt).toLocaleString() : val(SETTINGS_TEXT.restorePendingUnknownDate);
  return val(SETTINGS_TEXT.restorePending).replace('{date}', date);
}

// The staged restore: restart now (desktop app) or by hand, or cancel it.
function PendingBanner({ val, pending, onCancel }: { val: Val; pending: NonNullable<BackupStatus['pending']>; onCancel: () => void }) {
  const relaunch = window.studytsDesktop?.relaunch;
  return (
    <Banner
      tone="info"
      actions={(
        <>
          {relaunch && <Button size="sm" onClick={() => void relaunch()}>{val(SETTINGS_TEXT.restoreRestartNow)}</Button>}
          <Button size="sm" variant="ghost" onClick={onCancel}>{val(SETTINGS_TEXT.restoreCancel)}</Button>
        </>
      )}
    >
      {pendingText(val, pending)}
      {!relaunch && ` ${val(SETTINGS_TEXT.restoreRestartByHand)}`}
    </Banner>
  );
}

function useBackupStatus() {
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const refresh = useCallback(() => {
    apiJson<BackupStatus>('/api/data-backup/status').then(setStatus).catch(() => setStatus(null));
  }, []);
  useEffect(refresh, [refresh]);
  return { status, refresh };
}

function restoreHint(val: Val, status: BackupStatus | null) {
  return (
    <>
      {val(status && !status.canRestore ? SETTINGS_TEXT.restoreUnavailable : SETTINGS_TEXT.restoreHint)}
      {status?.lastSafetyCopy && <><br />{val(SETTINGS_TEXT.restoreSafetyCopy).replace('{path}', status.lastSafetyCopy)}</>}
    </>
  );
}

interface RestoreRowProps {
  val: Val;
  status: BackupStatus | null;
  disabled: boolean;
  onChoose: (file: File | null) => void;
}

// "Choose file…" opens the system file picker for a .zip; the choice is confirmed in a dialog before anything runs.
function RestoreRow({ val, status, disabled, onChoose }: RestoreRowProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <SettingsRow title={val(SETTINGS_TEXT.restoreTitle)} hint={restoreHint(val, status)}>
      <input
        ref={input}
        type="file"
        accept=".zip,application/zip"
        hidden
        aria-label={val(SETTINGS_TEXT.restoreTitle)}
        onChange={(e) => {
          onChoose(e.target.files?.[0] ?? null);
          e.target.value = '';
        }}
      />
      <Button size="sm" disabled={!status?.canRestore || disabled} onClick={() => input.current?.click()}>
        {val(SETTINGS_TEXT.restoreButton)}
      </Button>
    </SettingsRow>
  );
}

// Settings > Storage: Back up now downloads one .zip of the user's work; Restore stages such a zip, and the app
// puts it in place when it starts again (the current data moves to a safety copy first).
export function BackupRestoreGroup({ val }: { val: Val }) {
  const { status, refresh } = useBackupStatus();
  const [chosen, setChosen] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const restore = async (file: File) => {
    setChosen(null);
    setBusy(true);
    setError(null);
    try {
      await uploadBackup(file);
      const relaunch = window.studytsDesktop?.relaunch;
      if (relaunch) return void (await relaunch());
      refresh();
    } catch (err) {
      setError(restoreErrorText(val, err));
    } finally {
      setBusy(false);
    }
  };
  const cancel = () => void apiJson('/api/data-backup/restore', { method: 'DELETE' }).finally(refresh);

  return (
    <>
      {error && <Banner tone="danger" alert>{error}</Banner>}
      {busy && <Banner tone="info">{val(SETTINGS_TEXT.restoreUploading)}</Banner>}
      {status?.pending && <PendingBanner val={val} pending={status.pending} onCancel={cancel} />}
      <SettingsGroup title={val(SETTINGS_TEXT.backupGroup)}>
        <SettingsRow title={val(SETTINGS_TEXT.backupTitle)} hint={val(SETTINGS_TEXT.backupHint)}>
          <Button size="sm" onClick={() => { window.location.href = '/api/data-backup/export'; }}>
            {val(SETTINGS_TEXT.backupButton)}
          </Button>
        </SettingsRow>
        <RestoreRow val={val} status={status} disabled={busy} onChoose={setChosen} />
      </SettingsGroup>
      <AppDialog
        open={chosen !== null}
        onOpenChange={(open) => { if (!open) setChosen(null); }}
        title={val(SETTINGS_TEXT.restoreConfirmTitle)}
        description={val(SETTINGS_TEXT.restoreConfirmText).replace('{file}', chosen?.name ?? '')}
        confirm={{
          label: val(SETTINGS_TEXT.restoreConfirmButton),
          cancelLabel: val(COMMON_TEXT.cancel),
          onConfirm: () => { if (chosen) void restore(chosen); },
        }}
      />
    </>
  );
}
