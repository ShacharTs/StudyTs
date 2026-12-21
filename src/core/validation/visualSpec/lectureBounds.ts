import { flattenPath } from '../../geometry/pathSegments';
import { isRecord } from '../../shared/valueHelpers';
import type { StepVisualSpec, VisualElementSpec, VisualTweenSpec } from '../../types/visualSpec';
import { emptyStepSpecMs } from '../../visualBuilder/emptyStepTiming';
import { resolveTweenAtMs, tweenDurationMs, tweenWindowEndMs } from '../../visualTimeline/stepTweenTiming';
import { flattenVisualElements, STAGE_TARGET_IDS } from './allVisualElements';
import { crossedEdges, elementBounds, elementTransform, IDENTITY, LECTURE_TRANSFORM_TRACKS, lectureViewport, multiply, transformedBounds, unionBounds, type Bounds } from './lectureGeometry';

type Value = string | number;
type Pose = Map<string, Value>;
interface Cue {
  time: number;
  targets: string[];
  values: Pose;
  source: string;
}
interface Scene {
  spec: StepVisualSpec;
  poses: Map<string, Pose>;
  elements: Map<string, VisualElementSpec>;
  hidden: Set<string>;
  viewport: Bounds;
  issues: Map<string, LectureBoundsIssue>;
  camera?: string;
  tweenSources: Map<string, Map<string, string>>;
}
export interface LectureBoundsIssue {
  kind: 'clip' | 'margin' | 'camera';
  message: string;
  diagnostic?: {
    elementId: string;
    box: Bounds;
    viewport: Bounds;
    estimatedText: boolean;
    edges: string[];
    pose: string;
    tweens: Array<{ target: string; source: string }>;
    cameraTween?: string;
    motionIds?: string[];
  };
}

const DEFINITIONS = new Set(['defs', 'linearGradient', 'radialGradient', 'stop', 'pattern', 'clipPath', 'mask', 'marker']);
const STYLE_KEYS = new Set(['opacity', 'stroke', 'strokeWidth', 'fontSize', 'textAnchor', 'dominantBaseline']);
const ATTRIBUTE_KEYS = new Set(['x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points', 'textLength']);
const TRACK_KEYS = new Set([...STYLE_KEYS, ...ATTRIBUTE_KEYS, ...LECTURE_TRANSFORM_TRACKS, 'transform', 'viewBox']);
const NO_TRACKS: Pose = new Map();

function posedElement(el: VisualElementSpec, pose: Pose): VisualElementSpec {
  if (pose.size === 0) return el;
  const attrs = { ...el.attrs };
  const style = { ...el.style };
  for (const [key, value] of pose) {
    if (STYLE_KEYS.has(key)) style[key] = value;
    else if (ATTRIBUTE_KEYS.has(key)) attrs[key] = value;
  }
  return { ...el, attrs, style };
}

function recordIssue(scene: Scene, id: string, issue: LectureBoundsIssue) {
  const key = `${id}:${issue.kind}`;
  if (!scene.issues.has(key)) scene.issues.set(key, issue);
}

const EPSILON = 0.001;
const SAFE_INSET = 0.07;
const CAPTION_INSET = 0.15;

function safeFrame(frame: Bounds, caption: boolean): Bounds {
  const side = frame.w * SAFE_INSET;
  const top = frame.h * SAFE_INSET;
  const bottom = frame.h * (caption ? SAFE_INSET : CAPTION_INSET);
  return { x: frame.x + side, y: frame.y + top, w: frame.w - side * 2, h: frame.h - top - bottom };
}

function inspectBox(scene: Scene, placed: Placed, box: Bounds, pose: string, ancestors: string[], background: boolean) {
  if (background && crossedEdges(scene.viewport, box).length === 0) return;
  const { el, estimatedText } = placed;
  const viewport = [scene.viewport.x, scene.viewport.y, scene.viewport.w, scene.viewport.h].join(' ');
  const edges = crossedEdges(box, scene.viewport);
  const tweens = [...ancestors, el.id].flatMap((target) =>
    [...new Set(scene.tweenSources.get(target)?.values())].map((source) => ({ target, source })));
  const location = [...new Set([...tweens.map((tween) => tween.source), ...(scene.camera ? [`camera ${scene.camera}`] : [])])].join(', ') || pose;
  if (edges.length) {
    recordIssue(scene, el.id, {
      kind: 'clip',
      message: `"${el.id}" leaves the viewBox (${viewport}) at the ${edges.join(' and ')} edge (${location}). Move or resize it inside the frame.`,
      diagnostic: { elementId: el.id, box, viewport: scene.viewport, estimatedText, edges, pose, tweens, cameraTween: scene.camera },
    });
    return;
  }
  const caption = el.kind === 'bubble' || el.builder?.say === true || /^(caption|say|bubble)(?:-|$)/i.test(el.id);
  const margins = crossedEdges(box, safeFrame(scene.viewport, caption));
  if (margins.length) {
    recordIssue(scene, el.id, {
      kind: 'margin',
      message: `"${el.id}" enters the ${margins.join(' and ')} safe margin (${location}). Inset content 7% and reserve the bottom 15% for captions.`,
    });
  }
}

interface Placed {
  el: VisualElementSpec;
  box: Bounds | null;
  children: Placed[];
  stroke: number;
  estimatedText: boolean;
  matrix: typeof IDENTITY;
}

function visible(el: VisualElementSpec): boolean {
  return Number(el.style?.opacity ?? el.attrs.opacity ?? 1) > 0
    && (el.style?.display ?? el.attrs.display) !== 'none'
    && (el.style?.visibility ?? el.attrs.visibility) !== 'hidden';
}

function place(scene: Scene, el: VisualElementSpec, inheritedStroke: number): Placed | null {
  if (DEFINITIONS.has(el.kind) || scene.hidden.has(el.id)) return null;
  const pose = scene.poses.get(el.id) ?? NO_TRACKS;
  const current = posedElement(el, pose);
  if (!visible(current)) return null;
  const { box, stroke, estimatedText } = elementBounds(current, inheritedStroke);
  const children = (el.children ?? []).flatMap((child) => place(scene, child, stroke) ?? []);
  const pivot = box ?? unionBounds(children.flatMap((child) => child.box ? [transformedBounds(child.box, child.matrix)] : []));
  return { el, box: box ?? (children.length ? pivot : null), children, stroke, estimatedText, matrix: elementTransform(current, pivot, pose) };
}

function padded(box: Bounds, stroke: number): Bounds {
  return { x: box.x - stroke / 2, y: box.y - stroke / 2, w: box.w + stroke, h: box.h + stroke };
}

function isFullStageRect(el: VisualElementSpec, frame: Bounds): boolean {
  if (el.kind !== 'rect') return false;
  const { box } = elementBounds(el, 0);
  return box !== null && crossedEdges(box, frame).length === 0 && crossedEdges(frame, box).length === 0;
}

function inspectPlaced(scene: Scene, placed: Placed, parent: typeof IDENTITY, source: string, initial: Bounds, ancestors: string[] = []) {
  const matrix = multiply(parent, placed.matrix);
  if (placed.box && placed.el.kind !== 'g') {
    const box = transformedBounds(padded(placed.box, placed.stroke), matrix);
    inspectBox(scene, placed, box, source, ancestors, placed.stroke === 0 && isFullStageRect(placed.el, initial));
  }
  for (const child of placed.children) inspectPlaced(scene, child, matrix, source, initial, [...ancestors, placed.el.id]);
}

function inspectScene(scene: Scene, source: string, initial: Bounds) {
  for (const el of scene.spec.elements) {
    const placed = place(scene, el, 0);
    if (placed) inspectPlaced(scene, placed, IDENTITY, source, initial);
  }
}

function restingValue(element: VisualElementSpec | undefined, key: string): Value {
  const fallback = key.startsWith('scale') || key === 'opacity' ? 1 : 0;
  return element?.style?.[key] ?? element?.attrs[key] ?? fallback;
}

function applyValue(pose: Pose, key: string, value: Value, element: VisualElementSpec | undefined) {
  const relative = typeof value === 'string' ? /^([+-])=(\d+(?:\.\d+)?)$/.exec(value) : null;
  if (!relative) {
    pose.set(key, value);
    return;
  }
  const origin = pose.get(key) ?? restingValue(element, key);
  pose.set(key, (parseFloat(String(origin)) || 0) + Number(relative[1] + relative[2]));
}

function applyCameraCue(scene: Scene, cue: Cue, target: string) {
  if (!cue.values.has('viewBox')) return;
  const viewport = lectureViewport(cue.values.get('viewBox'));
  if (!viewport) {
    recordIssue(scene, target, {
      kind: 'camera',
      message: `${cue.source} targets "${target}" (params.viewBox): use four finite numbers with positive width and height.`,
    });
    return;
  }
  scene.viewport = viewport;
  scene.camera = cue.source;
}

function applyCue(scene: Scene, cue: Cue) {
  for (const target of cue.targets) {
    const pose = scene.poses.get(target);
    if (pose) {
      const sources = scene.tweenSources.get(target) ?? new Map<string, string>();
      scene.tweenSources.set(target, sources);
      for (const [key, value] of cue.values) {
        sources.set(key, cue.source);
        applyValue(pose, key, value, scene.elements.get(target));
      }
    } else if (STAGE_TARGET_IDS.has(target)) {
      applyCameraCue(scene, cue, target);
    }
  }
}

function primitive(value: unknown): value is Value {
  return typeof value === 'string' || typeof value === 'number' && Number.isFinite(value);
}

function addValue(events: Map<number, Pose>, time: number, key: string, value: unknown) {
  if (!TRACK_KEYS.has(key) || !primitive(value)) return;
  const at = events.get(time) ?? new Map();
  at.set(key, value);
  events.set(time, at);
}

function addFrames(events: Map<number, Pose>, key: string | undefined, frames: unknown[], duration: number) {
  let elapsed = 0;
  const fallback = duration / Math.max(1, frames.length);
  for (const frame of frames) {
    const record = isRecord(frame) ? frame : {};
    elapsed += Number(record.delay ?? 0);
    if (key) addValue(events, elapsed, key, record.from);
    elapsed += Number(record.duration ?? fallback);
    if (key) addValue(events, elapsed, key, record.to ?? frame);
    else for (const [name, value] of Object.entries(record)) addValue(events, elapsed, name, value);
  }
}

function addTrack(events: Map<number, Pose>, key: string, track: unknown, duration: number) {
  if (key === 'keyframes' && Array.isArray(track)) {
    addFrames(events, undefined, track, duration);
  } else if (Array.isArray(track)) {
    if (track.some(isRecord)) addFrames(events, key, track, duration);
    else track.forEach((value, index) => addValue(events, duration * (track.length === 1 ? 1 : index / (track.length - 1)), key, value));
  } else if (isRecord(track)) {
    addFrames(events, key, [track], duration);
  } else {
    addValue(events, duration, key, track);
  }
}

function morphEndpoint(tween: VisualTweenSpec, elements: Map<string, VisualElementSpec>): [string, Value] | null {
  if (!tween.morphTo) return null;
  const target = elements.get(tween.morphTo.to);
  const to = target?.attrs.d ?? target?.attrs.points ?? tween.morphTo.to;
  return [/^\s*M/i.test(String(to)) ? 'd' : 'points', to];
}

function sampledMotionPath(path: NonNullable<VisualTweenSpec['motionPath']>, elements: Map<string, VisualElementSpec>) {
  const d = path.along ? elements.get(path.along)?.attrs.d : path.d;
  // Only pass absolute commands handled by the shared curve sampler.
  if (typeof d !== 'string' || /[^MLQCZ\d.,+\s-]/.test(d)) return [];
  const points = flattenPath(d).flat();
  return path.reverse ? points.reverse() : points;
}

function motionPathEndpoints(events: Map<number, Pose>, path: VisualTweenSpec['motionPath'], elements: Map<string, VisualElementSpec>, duration: number) {
  if (!path) return;
  const points = sampledMotionPath(path, elements);
  for (const [time, point, neighbor, sign] of [[0, points[0], points[1], 1], [duration, points.at(-1), points.at(-2), -1]] as const) {
    if (!point) continue;
    addValue(events, time, 'translateX', point.x);
    addValue(events, time, 'translateY', point.y);
    if (neighbor && path.orient !== false) {
      addValue(events, time, 'rotate', Math.atan2(sign * (neighbor.y - point.y), sign * (neighbor.x - point.x)) * 180 / Math.PI);
    }
  }
}

function tweenCues(tween: VisualTweenSpec, start: number, source: string, elements: Map<string, VisualElementSpec>): Cue[] {
  const events = new Map<number, Pose>();
  const duration = tweenDurationMs(tween);
  for (const [key, track] of Object.entries(tween.params)) addTrack(events, key, track, duration);
  for (const [key, value] of Object.entries(tween.from ?? {})) addValue(events, 0, key, value);
  const morph = morphEndpoint(tween, elements);
  if (morph) addValue(events, duration, ...morph);
  motionPathEndpoints(events, tween.motionPath, elements, duration);
  const targets = Array.isArray(tween.targets) ? tween.targets : [tween.targets];
  const delay = Number(tween.stagger?.start ?? tween.params.delay ?? 0);
  return [...events].map(([time, values]) => ({ time: start + delay + time, values, targets, source }));
}

function collectCues(tweens: VisualTweenSpec[], start: number, labels: Record<string, number> | undefined, source: string, elements: Map<string, VisualElementSpec>) {
  let previous = { start, end: start };
  let end = start;
  const cues = tweens.flatMap((tween, index) => {
    const at = resolveTweenAtMs(tween.at, labels, previous, start);
    previous = { start: at, end: tweenWindowEndMs(tween, at) };
    end = Math.max(end, previous.end);
    return tweenCues(tween, at, `${source}.tweens[${index}]`, elements);
  });
  return { cues, end };
}

function inspectCues(scene: Scene, cues: Cue[], initial: Bounds, through: number): Cue[] {
  const sorted = cues.sort((a, b) => a.time - b.time);
  let index = 0;
  while (index < sorted.length && sorted[index].time < through) {
    const first = sorted[index++];
    applyCue(scene, first);
    while (sorted[index]?.time === first.time) applyCue(scene, sorted[index++]);
    inspectScene(scene, `t=${first.time} ms`, initial);
  }
  return sorted.slice(index);
}

function enterStep(scene: Scene, step: StepVisualSpec['steps'][number]) {
  for (const id of step.enter ?? []) scene.hidden.delete(id);
  for (const id of step.exit ?? []) scene.hidden.add(id);
}

function stepHold(spec: StepVisualSpec, step: StepVisualSpec['steps'][number], index: number): number {
  return step.durationMs ?? (index > 0 && !step.tweens.length ? emptyStepSpecMs(spec.speed ?? 1) : 0);
}

export function findLectureBoundsIssues(spec: StepVisualSpec, initial: Bounds): LectureBoundsIssue[] {
  const elements = new Map(flattenVisualElements(spec.elements).map((el) => [el.id, el]));
  const scene: Scene = {
    spec, elements, viewport: initial,
    poses: new Map([...elements.keys()].map((id) => [id, new Map()])),
    hidden: new Set(spec.steps.flatMap((step) => step.enter ?? [])),
    issues: new Map(),
    tweenSources: new Map(),
  };
  let pending = collectCues(spec.lessonTweens ?? [], 0, undefined, 'lesson', elements).cues;
  let start = 0;
  for (const [index, step] of spec.steps.entries()) {
    const source = `step "${step.id}"`;
    const { cues, end } = collectCues(step.tweens, start, step.labels, source, elements);
    enterStep(scene, step);
    pending.push(...cues);
    pending = inspectCues(scene, pending, initial, start + EPSILON);
    inspectScene(scene, index === 0 ? 'initial pose' : source, initial);
    start = Math.max(end, start + stepHold(spec, step, index));
    pending = inspectCues(scene, pending, initial, start + EPSILON);
  }
  inspectCues(scene, pending, initial, Infinity);
  return [...scene.issues.values()];
}
