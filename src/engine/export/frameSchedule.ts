/** Pure frame plan for the MP4 export: which timeline instant and which step each video frame shows. */

// Export plays at 1:1 real-time speed without artificial step holds, matching the live lesson duration.
export const STEP_HOLD_MS = 0;
export const EXPORT_SLOWDOWN = 1;

export interface Pacing {
  slowdown: number;
  stepHoldMs: number;
}

export const DEFAULT_PACING: Pacing = { slowdown: EXPORT_SLOWDOWN, stepHoldMs: STEP_HOLD_MS };

export interface FramePlan {
  timeMs: number;
  stepIndex: number;
}

export function planFrames(boundaries: number[], fps: number, pacing: Pacing = DEFAULT_PACING): FramePlan[] {
  const totalMs = boundaries.at(-1) ?? 0;
  if (totalMs <= 0) return [{ timeMs: 0, stepIndex: 0 }];

  // Slowing down means sampling the timeline more finely: one video frame advances the animation by less.
  const sampleMs = 1000 / fps / pacing.slowdown;
  const holdFrames = Math.round((pacing.stepHoldMs * fps) / 1000);
  const frames: FramePlan[] = [];
  boundaries.forEach((end, stepIndex) => {
    const start = stepIndex > 0 ? (boundaries[stepIndex - 1] ?? 0) : 0;
    for (let timeMs = start; timeMs < end; timeMs += sampleMs) frames.push({ timeMs, stepIndex });
    // The step index is explicit: a time exactly on a boundary would otherwise read as the next step.
    for (let i = 0; i < holdFrames; i += 1) frames.push({ timeMs: end, stepIndex });
  });
  return frames;
}
