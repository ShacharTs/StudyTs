import { useState, useEffect, useCallback } from 'react';
import { useDesktopUpdateStatus } from './useDesktopUpdateStatus';
import type { UpdateStatusResponse } from './updateStatusTypes';
import { areaLog } from '../core/logger';

const updateLog = areaLog('update');

export type { UpdateStatusInfo, UpdateStatusResponse } from './updateStatusTypes';

const UPDATE_POLL_MS = 6 * 60 * 60 * 1000; // 6 hours
const RESTART_HEALTH_POLL_MS = 2000; // between /api/health checks while the server restarts

function useServerUpdateStatus() {
  const [state, setState] = useState<UpdateStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchStatus = useCallback(async (signal?: AbortSignal) => {
    try {
      setLoading(true);
      const res = await fetch('/api/update/status', { signal });
      if (res.ok) {
        const data = (await res.json()) as UpdateStatusResponse;
        setState(data);
      }
    } catch {
      // A poll while the server is down or restarting: the next poll tries again, nothing to report.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchStatus(controller.signal);

    const interval = setInterval(() => {
      void fetchStatus();
    }, UPDATE_POLL_MS);

    return () => {
      controller.abort();
      clearInterval(interval);
    };
  }, [fetchStatus]);

  const check = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/update/check', { method: 'POST' });
      if (res.ok) setState((await res.json()) as UpdateStatusResponse);
    } catch (err) {
      // The previous state stays when the server is unreachable.
      updateLog.warn('Checking for updates failed', undefined, err);
    } finally {
      setLoading(false);
    }
  }, []);

  const schedule = useCallback(
    async (version: string) => {
      try {
        const res = await fetch('/api/update/schedule', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ version }),
        });
        if (res.ok) {
          setState((prev) => (prev ? { ...prev, pendingVersion: version } : null));
        }
      } catch (err) {
        updateLog.warn('Scheduling the update failed', { version }, err);
      }
    },
    [],
  );

  // Schedules the release, then restarts; the launcher applies it before relaunching.
  // Resolves false if the restart request was refused, so the caller can re-enable its button.
  const updateAndRestart = useCallback(
    async (version: string) => {
      await schedule(version);
      try {
        const res = await fetch('/api/update/restart', { method: 'POST' });
        if (!res.ok) return false;
      } catch {
        return false;
      }
      // Wait before polling: the old server exits ~300ms after replying, and an
      // early poll would hit it and reload into a dead page.
      for (let i = 0; i < 300; i++) {
        await new Promise((r) => setTimeout(r, RESTART_HEALTH_POLL_MS));
        try {
          const health = await fetch('/api/health');
          if (health.ok) {
            window.location.reload();
            return true;
          }
        } catch {
          // still restarting
        }
      }
      return false;
    },
    [schedule],
  );

  const skip = useCallback(
    async (version: string) => {
      try {
        const res = await fetch('/api/update/skip', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ version }),
        });
        if (res.ok) {
          setState((prev) => (prev ? { ...prev, skippedVersion: version } : null));
        }
      } catch (err) {
        updateLog.warn('Skipping the update failed', { version }, err);
      }
    },
    [],
  );

  const dismissResult = useCallback(async () => {
    try {
      await fetch('/api/update/clear-result', { method: 'POST' });
      setState((prev) => (prev ? { ...prev, lastResult: undefined } : null));
    } catch (err) {
      updateLog.warn('Dismissing the update result failed', undefined, err);
    }
  }, []);

  return {
    state,
    loading,
    refresh: fetchStatus,
    check,
    schedule,
    updateAndRestart,
    skip,
    dismissResult,
  };
}

// preload.cjs defines window.studytsDesktop before any page script runs, so this choice never changes
// during a session and the hook order stays stable.
const useUpdateStatusImpl = typeof window !== 'undefined' && window.studytsDesktop?.update ? useDesktopUpdateStatus : useServerUpdateStatus;

export function useUpdateStatus() {
  return useUpdateStatusImpl();
}
