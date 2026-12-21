import { isStepSpec } from '@core/validation/visualSpec/visualSpecKind';
import type { VisualSpec } from '@core/types/visualSpec';
import { exportClipVideo, type ExportClipVideoOptions } from './exportClipVideo';
import { exportStepVideo, type ExportStepVideoOptions } from './exportStepVideo';
import type { ExportFps } from './videoSettings';

export { exportClipVideo, exportStepVideo };
export type { ExportClipVideoOptions, ExportFps, ExportStepVideoOptions };

export function exportLessonVideo(spec: VisualSpec, options: ExportStepVideoOptions = {}) {
  return isStepSpec(spec) ? exportStepVideo(spec, options) : exportClipVideo(spec, options);
}
