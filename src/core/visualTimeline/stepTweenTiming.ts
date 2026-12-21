import { isRecord } from '../shared/valueHelpers';
import { flattenVisualElements } from '../validation/visualSpec/allVisualElements';
import type { VisualElementSpec, VisualTweenSpec } from '../types/visualSpec';

const DEFAULT_TWEEN_MS = 1000;

function anchorTime(anchor: string, labels: Record<string, number> | undefined, previous: { start: number; end: number }, stepStart: number, factor: number): number {
  if (anchor === '<<') return previous.start;
  if (anchor === '<' || !anchor) return previous.end;
  return stepStart + (labels?.[anchor] ?? 0) * factor;
}

export function resolveTweenAtMs(
  at: number | string | undefined,
  labels: Record<string, number> | undefined,
  previous: { start: number; end: number },
  stepStart = 0,
  factor = 1,
): number {
  if (at === undefined) return stepStart;
  if (typeof at === 'number') return Math.max(stepStart, stepStart + at * factor);
  const match = /^(.*?)([+-]=\d+(?:\.\d+)?)?$/.exec(at);
  const offset = Number((match?.[2] ?? '0').replace('=', '')) * factor;
  const base = anchorTime(match?.[1] ?? '', labels, previous, stepStart, factor);
  return Math.max(stepStart, base + offset);
}

function frameDuration(frame: unknown, fallback: number): number {
  if (!isRecord(frame)) return fallback;
  const duration = typeof frame.duration === 'number' ? frame.duration : fallback;
  const delay = typeof frame.delay === 'number' ? frame.delay : 0;
  return duration + delay;
}

function keyframeListMs(frames: unknown[], outer: number | undefined): number {
  const fallback = (outer ?? DEFAULT_TWEEN_MS) / Math.max(1, frames.length);
  return frames.reduce<number>((sum, frame) => sum + frameDuration(frame, fallback), 0);
}

function trackFramesMs(params: Record<string, unknown>, outer: number | undefined): number | undefined {
  let max = 0;
  let found = false;
  for (const value of Object.values(params)) {
    if (!Array.isArray(value) || value.length === 0) continue;
    if (!value.some((item) => isRecord(item) && typeof item.duration === 'number')) continue;
    found = true;
    max = Math.max(max, keyframeListMs(value, outer));
  }
  return found ? max : undefined;
}

export function tweenDurationMs(tween: VisualTweenSpec, factor = 1): number {
  const outer = typeof tween.params.duration === 'number' ? tween.params.duration : undefined;
  if (Array.isArray(tween.params.keyframes) && tween.params.keyframes.length > 0) {
    return keyframeListMs(tween.params.keyframes, outer) * factor;
  }
  const fromTracks = trackFramesMs(tween.params, outer);
  return (outer ?? fromTracks ?? DEFAULT_TWEEN_MS) * factor;
}

function splitUnitCount(tween: VisualTweenSpec, elements?: readonly VisualElementSpec[]): number | undefined {
  if (!tween.splitText || !elements?.length) return undefined;
  const flat = flattenVisualElements(elements);
  const ids = Array.isArray(tween.targets) ? tween.targets : [tween.targets];
  const by = tween.splitText.by ?? 'chars';
  return ids.reduce((total, id) => {
    const content = flat.find((el) => el.id === id)?.content ?? '';
    const tokens = by === 'lines' ? content.split(/\r?\n/) : by === 'words' ? content.trim().split(/\s+/).filter(Boolean) : [...content].filter((c) => !/\s/.test(c));
    return total + Math.max(1, tokens.length);
  }, 0);
}

export function tweenStaggerSpreadMs(tween: VisualTweenSpec, targetCount?: number, factor = 1): number {
  const each = tween.stagger?.each;
  if (typeof each !== 'number') return 0;
  const count = targetCount ?? (Array.isArray(tween.targets) ? tween.targets.length : 1);
  return Math.max(0, count - 1) * each * factor;
}

export function tweenWindowEndMs(
  tween: VisualTweenSpec,
  at: number,
  targetCount?: number,
  factor = 1,
): number {
  const cycle = tweenDurationMs(tween, factor) + tweenStaggerSpreadMs(tween, targetCount, factor);
  const staggerStart = typeof tween.stagger?.each === 'number' ? (tween.stagger.start ?? 0) * factor : undefined;
  const rawDelay = typeof tween.params.delay === 'number' ? tween.params.delay * factor : 0;
  const delay = staggerStart ?? rawDelay;
  const loopDelay = typeof tween.params.loopDelay === 'number' ? tween.params.loopDelay * factor : 0;
  const loops = typeof tween.params.loop === 'number' ? tween.params.loop : 0;
  return at + delay + cycle + loops * (cycle + loopDelay);
}

export function tweenEndTimes(
  tweens: readonly VisualTweenSpec[],
  labels?: Record<string, number>,
  stepStart = 0,
  factor = 1,
  elements?: readonly VisualElementSpec[],
): number[] {
  let previous = { start: stepStart, end: stepStart };
  return tweens.map((tween) => {
    const start = resolveTweenAtMs(tween.at, labels, previous, stepStart, factor);
    const count = splitUnitCount(tween, elements);
    const end = tweenWindowEndMs(tween, start, count, factor);
    previous = { start, end };
    return end;
  });
}

export function measureStepTweensMs(
  tweens: readonly VisualTweenSpec[],
  labels?: Record<string, number>,
  factor = 1,
  elements?: readonly VisualElementSpec[],
): number {
  return tweenEndTimes(tweens, labels, 0, factor, elements).reduce((latest, end) => Math.max(latest, end), 0);
}
