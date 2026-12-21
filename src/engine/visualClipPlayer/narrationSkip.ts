import type { ClipVisualSpec as VisualSpec } from '@core/types/visualSpec';
import { lessonLengthOf } from '@core/visualTimeline/clipTime';

// Clips start and end on exact seconds, so a jump lands on a boundary with a little slack either side.
const BOUNDARY_SLACK_MS = 1;

// The lesson is as long as its last clip ends; an empty spec has no length to play.
export function lessonLengthMs(spec: VisualSpec): number {
  return lessonLengthOf(spec) * 1000;
}

// Where each narration starts, in order. Next and Previous skip between these points.
export function narrationStartsMs(spec: VisualSpec): number[] {
  return spec.narrations.map((clip) => clip.timing.startTime * 1000).sort((a, b) => a - b);
}

// The first narration that starts after the playhead, or null when the playhead is in the last one.
export function nextNarrationMs(spec: VisualSpec, playheadMs: number): number | null {
  return narrationStartsMs(spec).find((start) => start > playheadMs + BOUNDARY_SLACK_MS) ?? null;
}

// The narration the playhead should return to: the start of the current one, or the one before it when the playhead is already on a start.
export function previousNarrationMs(spec: VisualSpec, playheadMs: number): number {
  const starts = narrationStartsMs(spec);
  const earlier = starts.filter((start) => start < playheadMs - BOUNDARY_SLACK_MS);
  return earlier.length > 0 ? earlier[earlier.length - 1] : 0;
}

// The index of the narration the playhead is in (the latest one that has started), or -1 before the first.
export function narrationIndexAt(spec: VisualSpec, playheadMs: number): number {
  const starts = narrationStartsMs(spec);
  let current = -1;
  starts.forEach((start, index) => {
    if (start <= playheadMs + BOUNDARY_SLACK_MS) current = index;
  });
  return current;
}
