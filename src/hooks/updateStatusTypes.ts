// What the update check reports, shared by the server and desktop update hooks.
export interface UpdateStatusInfo {
  version: string;
  tag: string;
  pageUrl: string;
  notes: string;
}

export interface UpdateStatusResponse {
  status: 'up-to-date' | 'available' | 'offline' | 'rate-limited' | 'no-releases' | 'error';
  currentVersion: string;
  latest?: UpdateStatusInfo;
  mode: string;
  checkedAt?: number;
  throttled?: boolean;
  pendingVersion?: string;
  skippedVersion?: string;
  // Desktop installer only: download progress, and whether this install type needs a manual download.
  downloadPercent?: number;
  manualOnly?: boolean;
  // Desktop installer only: why the last check or download failed.
  errorMessage?: string;
  lastResult?: {
    ok: boolean;
    from: string;
    to: string;
    strategy: string;
    error?: string;
    restartRequired: boolean;
  };
}
