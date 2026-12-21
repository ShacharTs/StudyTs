import { stepPlayMs } from '@core/visualBuilder/laneEdits';
import type { VisualSpec } from './visualSpec';

export interface StepRow {
  index: number;
  /** The step title when set, otherwise what changed: the line a viewer scans. */
  headline: string;
  /** What changed, shown under a title; absent when it would repeat the headline. */
  detail?: string;
  why: string;
  durationMs: number;
}

// Pure on purpose: the drawer, a future outline and tests all read the same rows.
export function buildStepRows(spec: VisualSpec): StepRow[] {
  return spec.steps.map((step, index) => {
    const title = step.title?.trim();
    const headline = title || step.whatChanged;
    return {
      index,
      headline,
      detail: title && title !== step.whatChanged ? step.whatChanged : undefined,
      why: step.why,
      durationMs: stepPlayMs(spec, index),
    };
  });
}

export const totalDurationMs = (rows: StepRow[]): number => rows.reduce((sum, row) => sum + row.durationMs, 0);

export const formatDuration = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;
