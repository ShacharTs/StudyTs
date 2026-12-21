import type { Point } from '../geometry/geometryPrimitives';
import type { ClipVisualElementSpec as VisualElementSpec, VisualMotionPath, VisualMotionSpec, ClipVisualSpec as VisualSpec } from '../types/visualSpec';
import { boxCenter, elementBox } from '../visualBuilder/builderGeometry';
import { freshId } from './clipEdits';
import { objectKindOf } from './effectCatalog';
import type { EffectGroup } from './effectWindow';
import { motionPathPoints, TRAVEL_KEY } from './motionPath';

// How a moving effect gets from where it starts to where it ends: in a straight line, along an arrow that is on the stage,
// or on a curve that bends to one side. Every moving effect (a move, a slide, a path) can take any of the three.
export type MotionRoute = { kind: 'straight' } | { kind: 'arrow'; along: string } | { kind: 'curve'; bend: number };

export interface RouteOptions {
  reverse?: boolean;
  orient?: boolean;
}

const stepsOf = (spec: VisualSpec, group: EffectGroup): VisualMotionSpec[] =>
  group.motionIds.flatMap((id) => spec.motions.filter((motion) => motion.id === id)).sort((a, b) => a.timing.startTime - b.timing.startTime);

const isMove = (motion: VisualMotionSpec): boolean => motion.path !== undefined || 'x' in motion.to || 'y' in motion.to;

// The single moving step of an effect, or null when the effect does not move its object (a fade, a pulse) or moves it in
// several steps whose shape only means something together (a shake).
export function movingStep(spec: VisualSpec, group: EffectGroup): VisualMotionSpec | null {
  const steps = stepsOf(spec, group).filter(isMove);
  return steps.length === 1 ? steps[0] : null;
}

export function routeOf(spec: VisualSpec, group: EffectGroup): (MotionRoute & RouteOptions) | null {
  const step = movingStep(spec, group);
  if (!step) return null;
  const options = { reverse: step.path?.reverse, orient: step.path?.orient };
  if (step.path?.along) return { kind: 'arrow', along: step.path.along, ...options };
  if (step.path?.d) return { kind: 'curve', bend: bendOf(step.path.d), ...options };
  return { kind: 'straight' };
}

// The arrows and lines on the stage a move can follow, with the name the timeline shows for each.
export function routeArrows(spec: VisualSpec): Array<{ id: string; name: string }> {
  return spec.elements
    .filter((element) => !element.builder?.overlay && (objectKindOf(element) === 'arrow' || objectKindOf(element) === 'path'))
    .map((element) => ({ id: element.id, name: element.builder?.name ?? element.id }));
}

const centreOf = (element: VisualElementSpec): Point => boxCenter(elementBox(element));

// Where the moving step leaves its object, as an offset from where the object is drawn.
function endOffset(spec: VisualSpec, element: VisualElementSpec, step: VisualMotionSpec): Point {
  if (!step.path) return { x: step.to.x ?? 0, y: step.to.y ?? 0 };
  const end = motionPathPoints(spec, step)?.at(-1);
  const centre = centreOf(element);
  return end ? { x: end.x - centre.x, y: end.y - centre.y } : { x: 0, y: 0 };
}

const round = (value: number): number => Math.round(value * 10) / 10;

// A quadratic curve from the object's centre to its end point; bend is the share of the distance the middle is pushed
// sideways (positive to the left of the way it goes).
export function curvePath(from: Point, to: Point, bend: number): string {
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const control = { x: mid.x + (from.y - to.y) * bend, y: mid.y + (to.x - from.x) * bend };
  return `M ${round(from.x)} ${round(from.y)} Q ${round(control.x)} ${round(control.y)} ${round(to.x)} ${round(to.y)}`;
}

// Reads the bend back from a curve this file wrote.
function bendOf(d: string): number {
  const values = (d.match(/-?\d*\.?\d+/g) ?? []).map(Number);
  if (values.length < 6) return 0;
  const [x0, y0, cx, cy, x1, y1] = values;
  const length2 = (x1 - x0) ** 2 + (y1 - y0) ** 2;
  if (length2 === 0) return 0;
  return Math.round((((cx - (x0 + x1) / 2) * (y0 - y1) + (cy - (y0 + y1) / 2) * (x1 - x0)) / length2) * 100) / 100;
}

function routed(spec: VisualSpec, element: VisualElementSpec, step: VisualMotionSpec, route: MotionRoute, options: RouteOptions): VisualMotionSpec {
  const end = endOffset(spec, element, step);
  const rest = { ...step, from: withoutPlace(step.from), to: withoutPlace(step.to) };
  if (route.kind === 'straight') return { ...rest, path: undefined, from: { ...rest.from, x: 0, y: 0 }, to: { ...rest.to, x: end.x, y: end.y } };
  const path: VisualMotionPath = route.kind === 'arrow'
    ? { along: route.along }
    : { d: curvePath(centreOf(element), { x: centreOf(element).x + end.x, y: centreOf(element).y + end.y }, route.bend) };
  if (options.reverse) path.reverse = true;
  if (options.orient) path.orient = true;
  return { ...rest, path, from: { ...rest.from, [TRAVEL_KEY]: 0 }, to: { ...rest.to, [TRAVEL_KEY]: 1 } };
}

const PLACE_KEYS = new Set(['x', 'y', TRAVEL_KEY]);
const withoutPlace = (values: Record<string, number>): Record<string, number> => Object.fromEntries(Object.entries(values).filter(([key]) => !PLACE_KEYS.has(key)));

// Sends the effect's moving step along a new route. The end point is kept when switching between a straight line and a
// curve, so bending a move only changes the way it gets there.
export function setRoute(spec: VisualSpec, group: EffectGroup, element: VisualElementSpec, route: MotionRoute, options: RouteOptions = {}): VisualSpec {
  const step = movingStep(spec, group);
  if (!step) return spec;
  const next = routed(spec, element, step, route, options);
  return { ...spec, motions: spec.motions.map((motion) => (motion.id === step.id ? next : motion)) };
}

export type RepeatMode = 'back' | 'loop';

// Plays the effect again right after itself: 'back' adds the way back (every step reversed, last first), 'loop' adds the
// whole effect once more. The copies join the same effect, and none runs past the end of its object.
export function repeatEffect(spec: VisualSpec, group: EffectGroup, element: VisualElementSpec, mode: RepeatMode): VisualSpec {
  const steps = stepsOf(spec, group);
  const end = group.start + group.duration;
  if (steps.length === 0 || end + group.duration > element.timing.startTime + element.timing.duration + 1e-6) return spec;
  const copies = (mode === 'back' ? [...steps].reverse() : steps).map((step) => {
    const offset = step.timing.startTime - group.start;
    const startTime = mode === 'back' ? end + (group.duration - offset - step.timing.duration) : end + offset;
    return mode === 'back' ? { ...step, from: step.to, to: step.from, timing: { ...step.timing, startTime } } : { ...step, timing: { ...step.timing, startTime } };
  });
  return copies.reduce((current, copy) => ({ ...current, motions: [...current.motions, { ...copy, id: freshId(current, 'motion'), group: group.key }] }), spec);
}
