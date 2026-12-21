import type { VisualSpec } from '@core/types/visualSpec';
import { VIDEO_FPS, type ExportFps } from '@engine/export/videoSettings';
import { areaLog } from '../../../core/logger';

const videoLog = areaLog('video');

export type ExportPhase = 'idle' | 'running' | 'done' | 'cancelled' | 'error';

export interface Mp4ExportSnapshot {
  phase: ExportPhase;
  done: number;
  total: number;
  startedAt: number;
  error: string | null;
  blob: Blob | null;
}

interface ExportJob extends Mp4ExportSnapshot {
  controller: AbortController | null;
}

const IDLE_SNAPSHOT: Mp4ExportSnapshot = {
  phase: 'idle',
  done: 0,
  total: 0,
  startedAt: 0,
  error: null,
  blob: null,
};

const jobs = new Map<string, ExportJob>();
const listeners = new Set<() => void>();

const isAbort = (cause: unknown): boolean => cause instanceof DOMException && cause.name === 'AbortError';

function emit(): void {
  for (const listener of listeners) listener();
}

function updateJob(key: string, patch: Partial<ExportJob>): void {
  const prev = jobs.get(key) ?? { ...IDLE_SNAPSHOT, controller: null };
  jobs.set(key, { ...prev, ...patch });
  emit();
}

export function subscribeMp4Export(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getMp4ExportSnapshot(key: string): Mp4ExportSnapshot {
  return jobs.get(key) ?? IDLE_SNAPSHOT;
}

export function startMp4Export(key: string, spec: VisualSpec, failLabel: string, fps: ExportFps = VIDEO_FPS): void {
  const current = jobs.get(key);
  if (current?.phase === 'running' && current.controller) return;
  const controller = new AbortController();
  updateJob(key, {
    phase: 'running',
    done: 0,
    total: 0,
    startedAt: Date.now(),
    error: null,
    blob: null,
    controller,
  });
  void (async () => {
    try {
      // Loaded on demand: the encoder and stage renderer are only needed when someone exports.
      const { exportLessonVideo } = await import('@engine/export');
      const result = await exportLessonVideo(spec, {
        fps,
        signal: controller.signal,
        onProgress: (done, total) => updateJob(key, { done, total }),
      });
      updateJob(key, { phase: 'done', blob: result, controller: null });
    } catch (cause) {
      if (isAbort(cause)) {
        updateJob(key, { phase: 'cancelled', controller: null });
        return;
      }
      videoLog.error('MP4 export failed', undefined, cause);
      const reason = cause instanceof Error && cause.message ? `: ${cause.message}` : '';
      updateJob(key, { phase: 'error', error: `${failLabel}${reason}`, controller: null });
    }
  })();
}

export function cancelMp4Export(key: string): void {
  jobs.get(key)?.controller?.abort();
}

export function resetMp4Export(key: string): void {
  jobs.delete(key);
  emit();
}

export function clearMp4ExportJobsForTest(): void {
  for (const job of jobs.values()) job.controller?.abort();
  jobs.clear();
  emit();
}
