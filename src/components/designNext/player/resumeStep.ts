import type { VisitPosition } from '../../../core/shared/visitHistory';

/** Pure. The step to offer on reopening a lecture, or null when there is nothing worth resuming. */
export function resumeStep(position: VisitPosition | undefined, totalSteps: number): number | null {
  if (!position || position.kind !== 'step') return null;
  // The first step is where a lecture starts anyway; the last means it was watched to the end.
  if (position.index <= 0 || position.index >= totalSteps - 1) return null;
  return position.index;
}
