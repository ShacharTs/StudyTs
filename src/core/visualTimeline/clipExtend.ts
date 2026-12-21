import type { ClipVisualSpec as VisualSpec } from '@core/types/visualSpec';
import { clampNarrationOverlap, setTiming, type ClipRef } from './clipEdits';

// "Extend to end" stretches a clip's right edge to the lesson's end. It only ever lengthens. An effect is skipped because
// its window must stay inside its object, and a narration still stops at its next neighbour.
export function extendClipToEnd(spec: VisualSpec, ref: ClipRef, endSec: number): VisualSpec {
  if (ref.kind === 'motion') return spec;
  const clip = (ref.kind === 'element' ? spec.elements : spec.narrations).find((item) => item.id === ref.id);
  if (!clip) return spec;
  const duration = endSec - clip.timing.startTime;
  if (duration <= clip.timing.duration) return spec;
  if (ref.kind === 'element') return setTiming(spec, 'element', ref.id, { duration });
  const timing = clampNarrationOverlap(spec, ref.id, { startTime: clip.timing.startTime, duration });
  return timing.duration > clip.timing.duration ? setTiming(spec, 'narration', ref.id, timing) : spec;
}
