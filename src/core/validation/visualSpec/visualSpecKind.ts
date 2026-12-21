import type { ClipVisualSpec, StepVisualSpec } from '../../types/visualSpec';
import { isRecord } from '../../shared/valueHelpers';

/** Step lessons keep the original `steps` shape; clip lessons keep their `motions` and `narrations` shape. */
export function isStepSpec(value: unknown): value is StepVisualSpec {
  return isRecord(value) && Array.isArray(value.steps);
}

export function isClipSpec(value: unknown): value is ClipVisualSpec {
  return isRecord(value) && !Array.isArray(value.steps) && Array.isArray(value.motions) && Array.isArray(value.narrations);
}
