import { useCallback, useSyncExternalStore } from 'react';
import { useTranslation, HUB_TEXT } from '@i18n';
import { type VisualSpec } from '@core/types/visualSpec';
import type { ExportFps } from '@engine/export/videoSettings';
import {
  cancelMp4Export,
  getMp4ExportSnapshot,
  resetMp4Export,
  startMp4Export,
  subscribeMp4Export,
  type ExportPhase,
} from './mp4ExportStore';

export type { ExportPhase };

export interface Mp4Export {
  phase: ExportPhase;
  done: number;
  total: number;
  startedAt: number;
  error: string | null;
  blob: Blob | null;
  start: (fps?: ExportFps) => void;
  cancel: () => void;
  reset: () => void;
}

/** One MP4 render backed by the global background store so closing the dialog or switching lectures never cancels it. */
export function useMp4Export(spec: VisualSpec): Mp4Export {
  const { val } = useTranslation();
  const key = spec.id;
  const snapshot = useSyncExternalStore(
    subscribeMp4Export,
    () => getMp4ExportSnapshot(key),
    () => getMp4ExportSnapshot(key),
  );

  const start = useCallback((fps?: ExportFps) => {
    startMp4Export(key, spec, val(HUB_TEXT.exportVideoFailed), fps);
  }, [key, spec, val]);

  const cancel = useCallback(() => cancelMp4Export(key), [key]);
  const reset = useCallback(() => resetMp4Export(key), [key]);

  return { ...snapshot, start, cancel, reset };
}
