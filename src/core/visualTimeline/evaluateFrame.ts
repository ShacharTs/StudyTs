import type { VisualMotionSpec, ClipVisualSpec as VisualSpec } from '../types/visualSpec';
import { clipProgress, isActive, lessonLengthOf } from './clipTime';
import { groupIds, motionTargets } from './elementGroups';
import { valueAt } from './easing';
import { clampToStageOffset, motionPathPoints, offsetOnPath, TRAVEL_KEY } from './motionPath';

// The first motion to touch a property decides its starting value: later motions do not replace it until they start.
function seedFromValues(spec: VisualSpec, elements: Record<string, ElementFrame>, motion: VisualMotionSpec): void {
  for (const target of motionTargets(spec, motion)) {
    const frame = elements[target];
    if (!frame) continue;
    for (const key of Object.keys(motion.from)) {
      if (motion.to[key] !== undefined && frame.values[key] === undefined) frame.values[key] = motion.from[key];
    }
  }
}

// A path motion turns its travel value into a move: each target's centre sits on the path, and the target's parts (its
// label) move by the same amount so they stay together.
function applyPath(spec: VisualSpec, elements: Record<string, ElementFrame>, motion: VisualMotionSpec, progress: number): void {
  const points = motionPathPoints(spec, motion);
  const travel = valueAt(motion, TRAVEL_KEY, progress);
  if (!points || travel === undefined) return;
  for (const target of motion.targets) {
    const owner = spec.elements.find((element) => element.id === target);
    if (!owner) continue;
    const offset = offsetOnPath(owner, points, travel);
    for (const id of groupIds(spec, target)) {
      const frame = elements[id];
      if (!frame) continue;
      frame.values.x = offset.x;
      frame.values.y = offset.y;
      if (motion.path?.orient) frame.values.rotate = offset.angle;
    }
  }
}

// A motion that has started writes its value at this moment onto every element it targets.
function applyMotion(spec: VisualSpec, elements: Record<string, ElementFrame>, motion: VisualMotionSpec, lessonSeconds: number): void {
  const progress = clipProgress(motion.timing, lessonSeconds);
  if (motion.path) {
    applyPath(spec, elements, motion, progress);
    return;
  }
  const frames = motionTargets(spec, motion).map((target) => elements[target]).filter((frame): frame is ElementFrame => frame !== undefined);
  for (const frame of frames) {
    for (const key of Object.keys(motion.from)) {
      const value = valueAt(motion, key, progress);
      if (value !== undefined) frame.values[key] = value;
    }
    if (motion.morph) frame.morphTo = motion.morph.to;
  }
}

// Only an object of its own is held in: a part follows its owner, and a connector follows the shapes it joins.
const holdsItself = (element: VisualSpec['elements'][number]): boolean => Boolean(element.attrs) && !element.builder?.parent && !element.builder?.link;
const isPlaced = (values: Record<string, number>): boolean => values.x !== undefined || values.y !== undefined || values.scale !== undefined;

// Shifts an object and its parts by the same amount, so a label never leaves its shape.
function shiftGroup(spec: VisualSpec, elements: Record<string, ElementFrame>, ownerId: string, dx: number, dy: number): void {
  for (const id of groupIds(spec, ownerId)) {
    const part = elements[id];
    if (!part) continue;
    part.values.x = (part.values.x ?? 0) + dx;
    part.values.y = (part.values.y ?? 0) + dy;
  }
}

// No moving effect may carry an object past the stage edge: each object that moves or grows is held inside.
function keepOnStage(spec: VisualSpec, elements: Record<string, ElementFrame>): void {
  for (const element of spec.elements.filter(holdsItself)) {
    const values = elements[element.id]?.values;
    if (!values || !isPlaced(values)) continue;
    const kept = clampToStageOffset(spec, element, values);
    const dx = kept.x - (values.x ?? 0);
    const dy = kept.y - (values.y ?? 0);
    if (dx !== 0 || dy !== 0) shiftGroup(spec, elements, element.id, dx, dy);
  }
}

// What one element looks like at one moment: whether it is drawn, and the animated property values it carries.
interface ElementFrame {
  visible: boolean;
  values: Record<string, number>;
  // The path an element is morphing into, when a motion gives one.
  morphTo?: string;
}

export interface SpecFrame {
  elements: Record<string, ElementFrame>;
  // The subtitle of the narration clip active at this moment, or null when none is.
  narration: string | null;
}

// Evaluates every clip at one lesson time. Before a property's first motion starts it shows that motion's `from` value
// (D-11, the same as the player's timeline), so a fade-in is hidden until it fades in. A motion that has started keeps
// holding its `to` values after it ends, as the Anime.js timeline does. When two started motions set the same property
// on one element, the one that starts later wins, so the most recent edit is what the viewer sees.
export function evaluateFrame(spec: VisualSpec, lessonSeconds: number): SpecFrame {
  const lessonEnd = lessonLengthOf(spec);
  const elements: Record<string, ElementFrame> = {};
  for (const element of spec.elements) {
    elements[element.id] = { visible: !element.hidden && isActive(element.timing, lessonSeconds, lessonEnd), values: {} };
  }
  const byStart = [...spec.motions].sort((a, b) => a.timing.startTime - b.timing.startTime);
  for (const motion of byStart) seedFromValues(spec, elements, motion);
  for (const motion of byStart.filter((candidate) => candidate.timing.startTime <= lessonSeconds)) applyMotion(spec, elements, motion, lessonSeconds);
  keepOnStage(spec, elements);
  const narration = spec.narrations.find((clip) => isActive(clip.timing, lessonSeconds, lessonEnd));
  return { elements, narration: narration ? narration.text : null };
}
