import React from 'react';
import { RefreshCw } from 'lucide-react';
import { useTranslation, UPDATE_TEXT } from '../../i18n';
import { useUpdateStatus, type UpdateStatusResponse } from '../../hooks/useUpdateStatus';
import { Banner, Button, type BannerTone } from '../designNext/ui';
import { SettingsGroup, SettingsRow } from './SettingsRow';
import rowStyles from './SettingsRow.module.css';
import styles from './UpdateSettingsTab.module.css';

type Val = ReturnType<typeof useTranslation>['val'];

const STATUS_BANNER: Record<string, { text: typeof UPDATE_TEXT[keyof typeof UPDATE_TEXT]; tone: BannerTone }> = {
  'up-to-date': { text: UPDATE_TEXT.upToDate, tone: 'success' },
  offline: { text: UPDATE_TEXT.offline, tone: 'danger' },
  'rate-limited': { text: UPDATE_TEXT.rateLimited, tone: 'warning' },
  'no-releases': { text: UPDATE_TEXT.noReleases, tone: 'info' },
  error: { text: UPDATE_TEXT.checkError, tone: 'danger' },
};

function matchesVersion(stored: string | undefined, latest: { version: string; tag: string }): boolean {
  return Boolean(stored && (stored === latest.version || stored === latest.tag));
}

// A newer version that the user has not skipped.
function isUpdateAvailable(state: UpdateStatusResponse): boolean {
  const isSkipped = Boolean(state.latest && matchesVersion(state.skippedVersion, state.latest));
  return state.status === 'available' && Boolean(state.latest) && !isSkipped;
}

interface BannerProps {
  state: UpdateStatusResponse;
  val: Val;
  onSchedule: (version: string) => void;
}

// Figma "Update available": info banner with "Update on next start"; after scheduling it says to restart.
function AvailableBanner({ state, val, onSchedule }: BannerProps) {
  const latest = state.latest!;
  if (matchesVersion(state.pendingVersion, latest)) return <Banner tone="info">{val(UPDATE_TEXT.restartHint)}</Banner>;
  return (
    <Banner
      tone="info"
      actions={<Button variant="ghost" size="sm" onClick={() => onSchedule(latest.version)}>{val(UPDATE_TEXT.updateAction)}</Button>}
    >
      {val(UPDATE_TEXT.availableBanner).replace('{version}', latest.version)}
    </Banner>
  );
}

// Figma "Up to date" / "Check failed": the check result as one banner; a failure offers Try again.
function StatusBanner({ state, val, onCheck }: { state: UpdateStatusResponse; val: Val; onCheck: () => void }) {
  const status = STATUS_BANNER[state.status];
  if (!status) return null;
  const failed = status.tone === 'danger';
  return (
    <Banner tone={status.tone} actions={failed ? <Button variant="ghost" size="sm" onClick={onCheck}>{val(UPDATE_TEXT.tryAgain)}</Button> : undefined}>
      {val(status.text).replace('{version}', state.currentVersion)}
      {/* The installer reports the real cause (for example a release without update files); without it a failed check is a dead end. */}
      {state.errorMessage ? <span className={styles.cause} dir="ltr">{state.errorMessage}</span> : null}
    </Banner>
  );
}

interface VersionGroupProps {
  state: UpdateStatusResponse | null;
  loading: boolean;
  available: boolean;
  onCheck: () => void;
  onSkip: (version: string) => void;
}

// The row that skips the offered version.
function SkipRow({ val, version, onSkip }: { val: Val; version: string; onSkip: (version: string) => void }) {
  return (
    <SettingsRow title={val(UPDATE_TEXT.skipVersion)} hint={val(UPDATE_TEXT.skipHint)}>
      <Button variant="ghost" size="sm" aria-label={val(UPDATE_TEXT.skipVersion)} onClick={() => onSkip(version)}>
        {val(UPDATE_TEXT.skipVersionButton).replace('{version}', version)}
      </Button>
    </SettingsRow>
  );
}

// The version Skip would apply to, only while an update is on offer.
function skippableVersion(state: UpdateStatusResponse | null, available: boolean): string | undefined {
  return available ? state?.latest?.version : undefined;
}

// Check now: disabled and relabelled while a check runs, with a hint that says when it was just done.
function CheckRow({ val, loading, throttled, onCheck }: { val: Val; loading: boolean; throttled: boolean; onCheck: () => void }) {
  return (
    <SettingsRow title={val(UPDATE_TEXT.checkNow)} hint={val(throttled ? UPDATE_TEXT.justChecked : UPDATE_TEXT.checkHint)}>
      <Button size="sm" icon={RefreshCw} disabled={loading} aria-label={val(UPDATE_TEXT.checkNow)} onClick={onCheck}>
        {val(loading ? UPDATE_TEXT.checking : UPDATE_TEXT.checkNowShort)}
      </Button>
    </SettingsRow>
  );
}

// Figma "Version" card: current version, last checked, Check now, and Skip while an update is offered.
function VersionGroup({ state, loading, available, onCheck, onSkip }: VersionGroupProps) {
  const { val, lang } = useTranslation();
  const checked = state?.checkedAt ? new Date(state.checkedAt).toLocaleString(lang) : val(UPDATE_TEXT.neverChecked);
  const skippable = skippableVersion(state, available);
  return (
    <SettingsGroup title={val(UPDATE_TEXT.versionGroup)}>
      <SettingsRow title={val(UPDATE_TEXT.currentVersion)}>
        <span className={rowStyles.value}>{state?.currentVersion ?? '...'}</span>
      </SettingsRow>
      <SettingsRow title={val(UPDATE_TEXT.lastChecked)}>
        <span className={rowStyles.value}>{checked}</span>
      </SettingsRow>
      <CheckRow val={val} loading={loading} throttled={Boolean(state?.throttled)} onCheck={onCheck} />
      {skippable && <SkipRow val={val} version={skippable} onSkip={onSkip} />}
    </SettingsGroup>
  );
}

// The release notes of the offered version, when it has any.
function ReleaseNotes({ val, notes }: { val: Val; notes?: string }) {
  if (!notes) return null;
  return <section className={styles.notes} aria-label={val(UPDATE_TEXT.releaseNotes)} dir="auto">{notes}</section>;
}

// The last update failed and the app went back to the version before it.
function RollbackBanner({ val, onDismiss }: { val: Val; onDismiss: () => void }) {
  return (
    <Banner tone="warning" actions={<Button variant="ghost" size="sm" onClick={onDismiss}>{val(UPDATE_TEXT.dismiss)}</Button>}>
      {val(UPDATE_TEXT.rollbackNotice)}
    </Banner>
  );
}

// The banners and notes above the version card.
function UpdateBanners({ state, available, schedule, onCheck, onDismissResult }: { state: UpdateStatusResponse; available: boolean; schedule: BannerProps['onSchedule']; onCheck: () => void; onDismissResult: () => void }) {
  const { val } = useTranslation();
  return (
    <>
      {state.lastResult?.ok === false && <RollbackBanner val={val} onDismiss={onDismissResult} />}
      {available ? <AvailableBanner state={state} val={val} onSchedule={schedule} /> : <StatusBanner state={state} val={val} onCheck={onCheck} />}
      {available && <ReleaseNotes val={val} notes={state.latest?.notes} />}
    </>
  );
}

// Figma 04 Settings · Updates (Update available / Up to date / Check failed).
export const UpdateSettingsTab: React.FC = () => {
  const { val } = useTranslation();
  const { state, loading, check, schedule, skip, dismissResult } = useUpdateStatus();
  const available = Boolean(state && isUpdateAvailable(state));
  const onCheck = () => void check();

  return (
    <>
      {state && <UpdateBanners state={state} available={available} schedule={schedule} onCheck={onCheck} onDismissResult={() => void dismissResult()} />}
      <VersionGroup state={state} loading={loading} available={available} onCheck={onCheck} onSkip={skip} />
      {state && state.mode !== 'desktop' && <p className={styles.footnote}>{val(UPDATE_TEXT.appliedOnNextStart)}</p>}
    </>
  );
};
