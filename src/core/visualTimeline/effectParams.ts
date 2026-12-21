import type { VisualMotionSpec, ClipVisualSpec as VisualSpec } from '../types/visualSpec';
import { EFFECTS } from './effectCatalog';
import { setEffectWindow, type EffectGroup } from './effectWindow';
import { clamp } from '../shared/valueHelpers';

// What a person can tune on an applied effect without touching the lesson's JSON: how far, how big, how turned (its
// parameters), how fast it runs (its speed) and how it eases.

export interface EffectParam {
  key: string;
  value: number;
  min: number;
  max: number;
  step: number;
}

// The animated properties that make sense to edit, with the range each can take. A dash offset is the drawing mechanism of an
// arrow, not something to tune, so it has no entry.
const RANGES: Record<string, Omit<EffectParam, 'key' | 'value'>> = {
  x: { min: -1200, max: 1200, step: 5 },
  y: { min: -1200, max: 1200, step: 5 },
  scale: { min: 0, max: 4, step: 0.05 },
  rotate: { min: -720, max: 720, step: 15 },
  opacity: { min: 0, max: 1, step: 0.05 },
  fillOpacity: { min: 0, max: 1, step: 0.05 },
  strokeWidth: { min: 0, max: 24, step: 0.5 },
};

const stepsOf = (spec: VisualSpec, group: EffectGroup): VisualMotionSpec[] =>
  group.motionIds.flatMap((id) => spec.motions.filter((motion) => motion.id === id)).sort((a, b) => a.timing.startTime - b.timing.startTime);

// A pulse or a bounce goes out and comes back: its second step starts where the first ended. Its parameter is the peak.
const isThereAndBack = (steps: VisualMotionSpec[]): boolean =>
  steps.length === 2 && Object.keys(steps[0].to).every((key) => steps[1].from[key] === steps[0].to[key]);

// An effect of one step, or one that goes out and back, has parameters. A longer chain of keyframes (a wiggle) has none:
// its numbers only mean something together.
export function effectParams(spec: VisualSpec, group: EffectGroup): EffectParam[] {
  const steps = stepsOf(spec, group);
  if (steps.length !== 1 && !isThereAndBack(steps)) return [];
  return Object.entries(steps[0].to).flatMap(([key, value]) => (key in RANGES ? [{ key, value, ...RANGES[key] }] : []));
}

export function setEffectParam(spec: VisualSpec, group: EffectGroup, key: string, value: number): VisualSpec {
  const range = RANGES[key];
  const steps = stepsOf(spec, group);
  if (!range || steps.length === 0) return spec;
  const next = clamp(value, range.min, range.max);
  const first = steps[0].id;
  const second = isThereAndBack(steps) ? steps[1].id : null;
  return {
    ...spec,
    motions: spec.motions.map((motion) => {
      if (motion.id === first) return { ...motion, to: { ...motion.to, [key]: next } };
      if (motion.id === second) return { ...motion, from: { ...motion.from, [key]: next } };
      return motion;
    }),
  };
}

export type EffectSpeed = 'slow' | 'normal' | 'fast';

// Normal is the length the catalogue gives the effect; Slow is half as long again and Fast a little over half.
const SPEED_FACTOR: Record<EffectSpeed, number> = { slow: 1.5, normal: 1, fast: 0.6 };
const FASTEST_SECONDS = 0.25;

const normalLength = (group: EffectGroup, effectId: string): number => EFFECTS.find((effect) => effect.id === effectId)?.durationSec ?? group.duration;

// Which speed a length reads as. A length that is not exactly one of them (typed by hand) reads as the nearest.
export function effectSpeed(group: EffectGroup, effectId: string): EffectSpeed {
  const ratio = group.duration / normalLength(group, effectId);
  if (ratio < 0.8) return 'fast';
  return ratio > 1.25 ? 'slow' : 'normal';
}

// The effect keeps its start and takes the new length; if that would run past the object, the start is pulled back.
export function setEffectSpeed(spec: VisualSpec, group: EffectGroup, effectId: string, speed: EffectSpeed): VisualSpec {
  const length = Math.max(FASTEST_SECONDS, normalLength(group, effectId) * SPEED_FACTOR[speed]);
  return setEffectWindow(spec, group.motionIds, group.start, length);
}

export const setEffectEasing = (spec: VisualSpec, group: EffectGroup, easing: string): VisualSpec => ({
  ...spec,
  motions: spec.motions.map((motion) => (group.motionIds.includes(motion.id) ? { ...motion, easing } : motion)),
});

// The one easing every step shares, 'mixed' when the steps differ, or '' when there are none.
export function effectEasing(spec: VisualSpec, group: EffectGroup): string {
  const easings = new Set(stepsOf(spec, group).map((motion) => motion.easing));
  if (easings.size === 0) return '';
  return easings.size === 1 ? [...easings][0] : 'mixed';
}
