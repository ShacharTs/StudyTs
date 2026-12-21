import type { VisualMotionSpec, ClipVisualSpec as VisualSpec, VisualTiming } from '../types/visualSpec';
import { settleOpenEnds } from './clipTime';
import { FPS, MIN_CLIP_FRAMES, fromFrames, toFrames } from './timingMath';

// Motion times are lesson time, so an applied effect has to sit inside the object it animates. These helpers hold that rule
// for every caller; they live apart from effectCatalog so clipEdits can use them without an import cycle.
const EPSILON = 1e-9;
const MIN_STEP_SECONDS = MIN_CLIP_FRAMES / FPS;

export interface EffectGroup {
  key: string;
  effect: string;
  motionIds: string[];
  start: number;
  duration: number;
}

// One applied effect as the inspector lists it: its steps together, with the window they cover.
export function effectGroups(spec: VisualSpec, elementId: string): EffectGroup[] {
  const byKey = new Map<string, VisualMotionSpec[]>();
  // An effect drawn on top of the object (a flow, a token) plays on its overlay part but belongs to the object.
  const overlays = new Set(spec.elements.filter((element) => element.builder?.overlay && element.builder.parent === elementId).map((element) => element.id));
  for (const motion of spec.motions.filter((candidate) => candidate.targets.some((target) => target === elementId || overlays.has(target)))) {
    const key = motion.group ?? motion.id;
    byKey.set(key, [...(byKey.get(key) ?? []), motion]);
  }
  return [...byKey.entries()].map(([key, motions]) => {
    const start = Math.min(...motions.map((motion) => motion.timing.startTime));
    const end = Math.max(...motions.map((motion) => motion.timing.startTime + motion.timing.duration));
    return { key, effect: motions[0].effect, motionIds: motions.map((motion) => motion.id), start, duration: end - start };
  });
}

// The window an effect may take inside an object's window, in whole frames so a rounded edge never lands outside it.
// The start is pulled in, and the length cut, until the effect ends at or before the object does.
export function fitWindow(bounds: VisualTiming, startSec: number, durationSec: number): VisualTiming {
  const low = Math.ceil(bounds.startTime * FPS - EPSILON);
  const high = Math.floor((bounds.startTime + bounds.duration) * FPS + EPSILON);
  const room = Math.max(0, high - low);
  const length = Math.min(Math.max(MIN_CLIP_FRAMES, toFrames(durationSec)), room);
  const at = Math.min(Math.max(toFrames(startSec), low), high - length);
  return { startTime: fromFrames(at), duration: fromFrames(length) };
}

const timingOfFirstTarget = (spec: VisualSpec, motions: readonly VisualMotionSpec[]): VisualTiming | undefined => {
  const targets = new Set(motions.flatMap((motion) => motion.targets));
  return spec.elements.find((element) => targets.has(element.id))?.timing;
};

// Moves or stretches an applied effect as a whole: every step keeps its place in proportion, and the whole stays inside
// the object it animates.
export function setEffectWindow(input: VisualSpec, motionIds: readonly string[], start: number, duration: number, bounds?: VisualTiming): VisualSpec {
  // The object's window must be the lesson's current one, or an open-ended object would fit effects into a stale end.
  const spec = settleOpenEnds(input);
  const steps = spec.motions.filter((motion) => motionIds.includes(motion.id));
  if (steps.length === 0) return spec;
  const limit = bounds ?? timingOfFirstTarget(spec, steps);
  const oldStart = Math.min(...steps.map((motion) => motion.timing.startTime));
  const oldLength = Math.max(...steps.map((motion) => motion.timing.startTime + motion.timing.duration)) - oldStart;
  const fitted = limit ? fitWindow(limit, start, duration) : { startTime: Math.max(0, start), duration: Math.max(MIN_STEP_SECONDS, duration) };
  const scale = oldLength > 0 ? fitted.duration / oldLength : 1;
  return {
    ...spec,
    motions: spec.motions.map((motion) => (motionIds.includes(motion.id)
      ? { ...motion, timing: { startTime: fitted.startTime + (motion.timing.startTime - oldStart) * scale, duration: Math.max(MIN_STEP_SECONDS, motion.timing.duration * scale) } }
      : motion)),
  };
}

// Called after an object's window changes (a length cut, a trim, a move): any applied effect that now sticks out is fitted back in.
export function fitEffectsToElement(input: VisualSpec, elementId: string): VisualSpec {
  const spec = settleOpenEnds(input);
  const element = spec.elements.find((candidate) => candidate.id === elementId);
  if (!element) return spec;
  const { timing } = element;
  const end = timing.startTime + timing.duration;
  return effectGroups(spec, elementId).reduce((next, group) => {
    const inside = group.start >= timing.startTime - EPSILON && group.start + group.duration <= end + EPSILON;
    return inside ? next : setEffectWindow(next, group.motionIds, group.start, group.duration, timing);
  }, spec);
}
