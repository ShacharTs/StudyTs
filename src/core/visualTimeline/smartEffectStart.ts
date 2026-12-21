import type { ClipVisualSpec as VisualSpec } from '@core/types/visualSpec';
import { EFFECTS } from './effectCatalog';
import { effectPhase } from './effectPhase';

// Where a new effect should begin so it lands where it makes sense without any dragging. An exit finishes exactly at the
// object's end. An entrance or loop starts at the playhead when the playhead is inside the object (the user pointed at a
// moment), and otherwise at the object's own start, never in empty time outside it.
export function smartEffectStart(spec: VisualSpec, effectId: string, targetId: string, playheadSec: number): number {
  const target = spec.elements.find((element) => element.id === targetId);
  const effect = EFFECTS.find((candidate) => candidate.id === effectId);
  if (!target || !effect) return playheadSec;
  const start = target.timing.startTime;
  const end = start + target.timing.duration;
  if (effectPhase(effectId) === 'out') return Math.max(start, end - effect.durationSec);
  return playheadSec >= start && playheadSec < end ? playheadSec : start;
}
