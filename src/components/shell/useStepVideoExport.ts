import { useState } from 'react';
import { useTranslation, HUB_TEXT } from '@i18n';
import { type VisualSpec } from '@core/types/visualSpec';
import { areaLog } from '../../core/logger';

const videoLog = areaLog('video');

const MP4_EXTENSION = '.mp4';
const PERCENT_SCALE = 100;

export interface StepVideoExportState {
  /** "Rendering MP4… 3/12" while running, null otherwise. */
  progress: string | null;
  error: string | null;
  /** Frames rendered so far while running, for a progress bar; null otherwise. */
  frames?: { done: number; total: number } | null;
  /** The file name of the last finished export, so the dialog can confirm it. */
  saved?: string | null;
  exportVideo: () => Promise<void>;
}

// Characters Windows refuses in a file name, plus control characters; a name is typed by hand, so it may carry any of them.
// eslint-disable-next-line no-control-regex -- control characters are exactly what this strips
const FORBIDDEN_FILE_CHARS = /[<>:"/\\|?*\u0000-\u001f]/g;

/** The file name without extension for an export: the typed name cleaned for Windows, or the fallback when nothing is left. */
export function exportFileBase(name: string, fallback: string): string {
  const cleaned = name.replace(FORBIDDEN_FILE_CHARS, '').trim().replace(/[. ]+$/, '');
  return cleaned || fallback;
}

// Revoked right after the click: the browser has already started the download from the object URL.
function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** Renders the whole topic (every step, stage only) to an MP4 and downloads it. `name` is the file name; the spec id is the fallback. */
export function useStepVideoExport(spec: VisualSpec, name: string): StepVideoExportState {
  const { val } = useTranslation();
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [frames, setFrames] = useState<{ done: number; total: number } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const exportVideo = async (): Promise<void> => {
    if (progress) return;
    setError(null);
    setSaved(null);
    // A frame count means nothing to the viewer, so progress is shown as a percentage.
    const status = (done: number, total: number) =>
      val(HUB_TEXT.exportingVideo).replace('{percent}', String(total > 0 ? Math.floor((done / total) * PERCENT_SCALE) : 0));
    setProgress(status(0, 0));
    try {
      // Loaded on demand: the encoder and stage renderer are only needed when someone exports.
      const { exportLessonVideo } = await import('@engine/export');
      const blob = await exportLessonVideo(spec, {
        onProgress: (done, total) => {
          setProgress(status(done, total));
          setFrames({ done, total });
        },
      });
      const filename = `${exportFileBase(name, spec.id)}${MP4_EXTENSION}`;
      downloadBlob(blob, filename);
      setSaved(filename);
    } catch (cause) {
      // Logged so a failure can be diagnosed; the viewer sees the short label plus the reason.
      videoLog.error('MP4 export failed', undefined, cause);
      const reason = cause instanceof Error && cause.message ? `: ${cause.message}` : '';
      setError(`${val(HUB_TEXT.exportVideoFailed)}${reason}`);
    } finally {
      setProgress(null);
      setFrames(null);
    }
  };

  return { progress, error, frames, saved, exportVideo };
}
