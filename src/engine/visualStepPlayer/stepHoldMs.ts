import { measureStepTweensMs } from '@core/visualTimeline/stepTweenTiming';
import type { VisualElementSpec, VisualStepSpec } from './visualSpec';

export const STEP_BREATH_MS = 200;

// How long autoplay stays on a step: its animation plus a breath, so the next step follows without idling. A step with no animation returns null so the caller keeps its own reading time.
export function stepHoldMs(step: VisualStepSpec, factor = 1, elements?: readonly VisualElementSpec[]): number | null {
  if (!step.durationMs && step.tweens.length === 0) return null;
  const tweenEnd = measureStepTweensMs(step.tweens, step.labels, 1, elements);
  return Math.max(step.durationMs ?? 0, tweenEnd) / factor + STEP_BREATH_MS;
}
