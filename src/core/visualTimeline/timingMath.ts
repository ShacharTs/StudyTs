import type { VisualTiming } from '../types/visualSpec';

// Pure timeline arithmetic. Every edge is rounded to a whole frame so repeated edits and frame steps never drift.
export const FPS = 60;
export const MIN_CLIP_FRAMES = 3;
const MIN_CLIP_SECONDS = MIN_CLIP_FRAMES / FPS;
// Float error from seconds * FPS and from subtracting two frame-aligned times stays far below this.
const EPSILON = 1e-9;

// `+ 0` turns -0 into 0, so Object.is comparisons and string output stay clean.
export const toFrames = (seconds: number): number => Math.round(seconds * FPS) + 0;
export const fromFrames = (frames: number): number => frames / FPS;
export const quantizeToFrame = (seconds: number): number => fromFrames(toFrames(seconds));

export const timeToPx = (seconds: number, pxPerSec: number): number => seconds * pxPerSec;
export const pxToTime = (px: number, pxPerSec: number): number => px / pxPerSec;

const pad = (value: number): string => String(value).padStart(2, '0');

// MM:SS.mmm: real time to the millisecond, so a readout and the ruler can never disagree. The frame form above counts
// 1/60 s steps, which reads like milliseconds but is not.
export function formatClock(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const whole = Math.floor(ms / 1000);
  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}.${String(ms % 1000).padStart(3, '0')}`;
}

export interface SnapResult {
  time: number;
  snappedTo: number | null;
}

// Nearest candidate within the magnet distance. The distance check carries an epsilon, since 1.05 - 1 is a hair over 0.05.
// On a tie the earlier candidate wins, so the result does not depend on float noise.
export function snapTime(seconds: number, candidates: readonly number[], magnetSec: number): SnapResult {
  let best: number | null = null;
  let bestDistance = Infinity;
  for (const candidate of candidates) {
    const distance = Math.abs(candidate - seconds);
    if (distance <= magnetSec + EPSILON && distance < bestDistance - EPSILON) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best === null ? { time: seconds, snappedTo: null } : { time: best, snappedTo: best };
}

export function moveTiming(timing: VisualTiming, deltaSec: number): VisualTiming {
  return { ...timing, startTime: Math.max(0, quantizeToFrame(timing.startTime + deltaSec)) };
}

// The right edge stays where it is; the start is clamped at zero and at the minimum length. An open end keeps its flag,
// because the lesson end it runs to does not move when the start does.
export function trimLeftTiming(timing: VisualTiming, deltaSec: number): VisualTiming {
  const end = timing.startTime + timing.duration;
  const raw = quantizeToFrame(timing.startTime + deltaSec);
  const startTime = Math.min(Math.max(0, raw), quantizeToFrame(end - MIN_CLIP_SECONDS));
  return { ...timing, startTime, duration: Math.max(MIN_CLIP_SECONDS, end - startTime) };
}

// The start stays exactly as it is, even off a frame; only the end lands on a frame. Dragging the right edge is a Length,
// so it ends an open end.
export function trimRightTiming(timing: VisualTiming, deltaSec: number): VisualTiming {
  const end = quantizeToFrame(timing.startTime + timing.duration + deltaSec);
  return { startTime: timing.startTime, duration: Math.max(MIN_CLIP_SECONDS, end - timing.startTime), toEnd: false };
}

// null when either piece would be shorter than the minimum. Lengths are compared in frames so 3 - 2.95 still counts as 3.
// The left piece is a fixed length; the right piece runs to the same end, so it keeps an open end.
export function splitTiming(timing: VisualTiming, atSec: number): [VisualTiming, VisualTiming] | null {
  const at = quantizeToFrame(atSec);
  const end = timing.startTime + timing.duration;
  if (toFrames(at - timing.startTime) < MIN_CLIP_FRAMES || toFrames(end - at) < MIN_CLIP_FRAMES) return null;
  return [
    { startTime: timing.startTime, duration: at - timing.startTime },
    { ...timing, startTime: at, duration: end - at },
  ];
}

// The clock holds milliseconds. Stepping in whole frames from the rounded frame count avoids adding 16.67 ms sixty times.
export function stepFrames(ms: number, frames: number, lengthMs: number): number {
  const next = Math.max(0, toFrames(ms / 1000) + frames);
  return Math.min(lengthMs, (next * 1000) / FPS);
}
