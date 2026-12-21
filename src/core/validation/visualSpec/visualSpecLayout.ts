import { lectureViewport } from './lectureGeometry';
import { isStepSpec } from './visualSpecKind';
import type { ClipVisualSpec, StepVisualSpec, VisualTweenSpec, VisualElementSpec, VisualSpec } from '../../types/visualSpec';
import { evaluateFrame } from '../../visualTimeline/evaluateFrame';
import { pathSegments, type PathSegment } from '../../geometry/pathSegments';
import { parseViewBox } from '../../shared/stageSize';
import { emptyStepSpecMs } from '../../visualBuilder/emptyStepTiming';
import { flattenVisualElements } from './allVisualElements';
import { tweenEndTimes } from '../../visualTimeline/stepTweenTiming';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

// An element as it looks at one moment of the lesson: its motion values applied, shifted by x/y, hidden at opacity 0.
interface Placed {
  el: VisualElementSpec;
  opacity: number;
  dx: number;
  dy: number;
}

// `ids` are the elements to outline in the editor; `message` is the sentence for lists and for the AI.
type LayoutIssueKind = 'outline' | 'crossed' | 'overlap' | 'outside' | 'partlyOutside' | 'orphan' | 'captionZone';

export interface LayoutIssue {
  ids: string[];
  // What kind of problem it is, so a screen can word it in its own language; `message` is the English sentence.
  kind: LayoutIssueKind;
  // The shape or line the text collides with, when there is one.
  other?: string;
  measurement?: { box: Box; viewport: Box; seconds: number };
  message: string;
}

const TEXT_KINDS = ['math', 'bubble'];
const SLOT_GROUP = /^(bubble|strip|say)-\d+$/;

const num = (value: unknown): number => Number(value ?? 0);

const viewBoxSize = (viewBox: string) => parseViewBox(viewBox);

const frameOf = (a: VisualElementSpec['attrs']): Box => ({ x: num(a.x), y: num(a.y), w: num(a.width), h: num(a.height) });

const BOX_READERS: Record<string, (a: VisualElementSpec['attrs']) => Box> = {
  circle: (a) => ({ x: num(a.cx) - num(a.r), y: num(a.cy) - num(a.r), w: num(a.r) * 2, h: num(a.r) * 2 }),
  ellipse: (a) => ({ x: num(a.cx) - num(a.rx), y: num(a.cy) - num(a.ry), w: num(a.rx) * 2, h: num(a.ry) * 2 }),
  rect: frameOf,
  math: frameOf,
  bubble: frameOf,
};

function placedBox(placed: Placed): Box | null {
  const box = BOX_READERS[placed.el.kind]?.(placed.el.attrs);
  return box ? { ...box, x: box.x + placed.dx, y: box.y + placed.dy } : null;
}

const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const areaOf = (box: Box): number => box.w * box.h;

const insideAreaOf = (box: Box, frame: Box): number => {
  const width = Math.min(box.x + box.w, frame.x + frame.w) - Math.max(box.x, frame.x);
  const height = Math.min(box.y + box.h, frame.y + frame.h) - Math.max(box.y, frame.y);
  return Math.max(0, width) * Math.max(0, height);
};

// Half or less outside is a warning-only straddle; more than half, or no visible area at all, is outside.
const isPartlyOutside = (box: Box, frame: Box): boolean => {
  const inside = insideAreaOf(box, frame);
  return inside > 0 && inside * 2 >= areaOf(box);
};

const contains = (outer: Box, inner: Box): boolean =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;

// The outline of a circle or ellipse crosses a box when the box holds points both inside and outside it.
function crossesEllipse(box: Box, shape: Box): boolean {
  const rx = shape.w / 2;
  const ry = shape.h / 2;
  const left = (box.x - (shape.x + rx)) / rx;
  const right = (box.x + box.w - (shape.x + rx)) / rx;
  const top = (box.y - (shape.y + ry)) / ry;
  const bottom = (box.y + box.h - (shape.y + ry)) / ry;
  const nearest = Math.hypot(Math.max(left, 0, -right), Math.max(top, 0, -bottom));
  const farthest = Math.hypot(Math.max(Math.abs(left), Math.abs(right)), Math.max(Math.abs(top), Math.abs(bottom)));
  return nearest <= 1 && farthest >= 1;
}

const crossesRect = (box: Box, shape: Box): boolean => overlaps(box, shape) && !contains(shape, box) && !contains(box, shape);

const OUTLINE_CROSSERS: Record<string, (box: Box, shape: Box) => boolean> = {
  circle: crossesEllipse,
  ellipse: crossesEllipse,
  rect: crossesRect,
};

// Liang-Barsky clip of a segment against a box.
function segmentHitsBox([x1, y1, x2, y2]: PathSegment, box: Box): boolean {
  const checks: Array<[number, number]> = [
    [x1 - x2, x1 - box.x],
    [x2 - x1, box.x + box.w - x1],
    [y1 - y2, y1 - box.y],
    [y2 - y1, box.y + box.h - y1],
  ];
  let enter = 0;
  let leave = 1;
  for (const [p, q] of checks) {
    if (p === 0 && q < 0) return false;
    if (p === 0) continue;
    if (p < 0) enter = Math.max(enter, q / p);
    else leave = Math.min(leave, q / p);
  }
  return enter <= leave;
}

const slotGroup = (id: string): string | null => (SLOT_GROUP.test(id) ? id.replace(/-\d+$/, '') : null);

function sameSlotGroup(a: string, b: string): boolean {
  const group = slotGroup(a);
  return group !== null && group === slotGroup(b);
}

// A shape drawn without a stroke (a filled strip or shadow) has no outline for text to sit on.
const hasOutline = (el: VisualElementSpec): boolean => el.style?.stroke !== undefined && el.style.stroke !== 'none';

function sitsOnOutline(box: Box, other: Placed): boolean {
  const shape = hasOutline(other.el) ? placedBox(other) : null;
  return shape !== null && OUTLINE_CROSSERS[other.el.kind]?.(box, shape) === true;
}

function crossedByLine(box: Box, other: Placed): boolean {
  if (other.el.kind !== 'path') return false;
  if (Number(other.el.style?.strokeDasharray) === 1 && Number(other.el.style?.strokeDashoffset) >= 1) return false;
  return pathSegments(String(other.el.attrs.d ?? ''), other.dx, other.dy).some((segment) => segmentHitsBox(segment, box));
}

// A label and its owner, or two members of one group, are drawn together on purpose; their contact is not a layout fault.
const isRelated = (a: VisualElementSpec, b: VisualElementSpec): boolean =>
  a.builder?.parent === b.id || b.builder?.parent === a.id || (a.builder?.group !== undefined && a.builder.group === b.builder?.group);

// A flow, spark, trace or travel overlay only passes over labels for a moment on its way along an arrow.
const isOverlay = (el: VisualElementSpec): boolean => el.builder?.overlay !== undefined || el.builder?.fx === true;

function crossingIssue(text: Placed, box: Box, other: Placed): LayoutIssue | null {
  if (isRelated(text.el, other.el) || isOverlay(other.el)) return null;
  if (sitsOnOutline(box, other)) return { ids: [text.el.id], other: other.el.id, kind: 'outline', message: `"${text.el.id}" sits on the outline of "${other.el.id}"` };
  return crossedByLine(box, other) ? { ids: [text.el.id], other: other.el.id, kind: 'crossed', message: `"${text.el.id}" is crossed by the line "${other.el.id}"` } : null;
}

function outlineIssues(texts: Placed[], shown: Placed[]): LayoutIssue[] {
  return texts.flatMap((text) => {
    const box = placedBox(text) as Box;
    return shown.map((other) => crossingIssue(text, box, other)).filter((issue): issue is LayoutIssue => issue !== null);
  });
}

function overlapIssues(texts: Placed[]): LayoutIssue[] {
  return texts.flatMap((first, index) =>
    texts
      .slice(index + 1)
      .filter((second) => !sameSlotGroup(first.el.id, second.el.id) && !isRelated(first.el, second.el) && overlaps(placedBox(first) as Box, placedBox(second) as Box))
      .map((second) => ({ ids: [first.el.id, second.el.id], kind: 'overlap' as const, message: `"${first.el.id}" overlaps "${second.el.id}"` })),
  );
}

function boundsIssues(shown: Placed[], viewBox: string, seconds?: number): LayoutIssue[] {
  const frame = lectureViewport(viewBox) ?? { x: 0, y: 0, ...viewBoxSize(viewBox) };
  return shown.flatMap((placed): LayoutIssue[] => {
    const box = placedBox(placed);
    if (box === null || contains(frame, box)) return [];
    const id = placed.el.id;
    const issue: LayoutIssue = isPartlyOutside(box, frame)
      ? { ids: [id], kind: 'partlyOutside', message: `"${id}" partly leaves the viewBox` }
      : { ids: [id], kind: 'outside', message: `"${id}" leaves the viewBox` };
    if (seconds !== undefined) issue.measurement = { box, viewport: frame, seconds };
    return [issue];
  });
}

const isOrphan = (el: VisualElementSpec, ids: Set<string>): boolean => {
  const builder = el.builder;
  if (builder === undefined) return false;
  if (builder.parent !== undefined && !ids.has(builder.parent)) return true;
  return builder.link !== undefined && (!ids.has(builder.link.from) || !ids.has(builder.link.to));
};

// A label or link whose owner was deleted; nothing draws it in a meaningful place any more.
function orphanIssues(spec: VisualSpec): LayoutIssue[] {
  const elements = isStepSpec(spec) ? flattenVisualElements(spec.elements) : spec.elements;
  const ids = new Set(elements.map((el) => el.id));
  return elements
    .filter((el) => isOrphan(el, ids))
    .map((el) => ({ ids: [el.id], kind: 'orphan' as const, message: `"${el.id}" has a missing parent or link end` }));
}

// Every moment where something can change: an element or narration starts or ends, or a motion starts or finishes.
function changeTimes(spec: ClipVisualSpec): number[] {
  const times = new Set<number>([0]);
  for (const el of spec.elements) {
    times.add(el.timing.startTime);
    times.add(el.timing.startTime + el.timing.duration);
  }
  for (const motion of spec.motions) {
    times.add(motion.timing.startTime);
    times.add(motion.timing.startTime + motion.timing.duration);
  }
  for (const clip of spec.narrations) times.add(clip.timing.startTime);
  return [...times].sort((a, b) => a - b);
}

// The state of every element at one lesson time, read from the same evaluator the player and the editor use.
function statesAt(spec: ClipVisualSpec, seconds: number): Map<string, Placed> {
  const frame = evaluateFrame(spec, seconds);
  return new Map(
    spec.elements.map((el) => [el.id, placedAt(el, frame.elements[el.id])]),
  );
}

type FrameElement = ReturnType<typeof evaluateFrame>['elements'][string] | undefined;

function placedAt(el: VisualSpec['elements'][number], current: FrameElement): Placed {
  const { x: dx = 0, y: dy = 0 } = current?.values ?? {};
  return { el, opacity: opacityOf(el, current), dx, dy };
}

function opacityOf(el: VisualSpec['elements'][number], current: FrameElement): number {
  return current?.visible ? num(current.values.opacity ?? el.style?.opacity ?? 1) : 0;
}

// The narration caption sits on the bottom of the picture (player and MP4 alike); this share of the height is kept free for it.
const CAPTION_ZONE_SHARE = 0.2;

// Anything the lesson draws in the caption strip is hidden behind the narration while a line is spoken.
function captionZoneIssues(shown: Placed[], viewBox: string, narrating: boolean): LayoutIssue[] {
  if (!narrating) return [];
  const { w, h } = viewBoxSize(viewBox);
  const zone: Box = { x: 0, y: h * (1 - CAPTION_ZONE_SHARE), w, h: h * CAPTION_ZONE_SHARE };
  return shown.flatMap((placed): LayoutIssue[] => {
    const box = placedBox(placed);
    if (box === null || SLOT_GROUP.test(placed.el.id) || !overlaps(box, zone)) return [];
    const id = placed.el.id;
    return [{ ids: [id], kind: 'captionZone' as const, message: `"${id}" sits in the bottom ${CAPTION_ZONE_SHARE * 100}% of the picture (y > ${Math.round(zone.y)}), where the narration caption is drawn; move it up` }];
  });
}

const PARAM_SETTERS: Record<string, (state: Placed, value: number) => void> = {
  opacity: (state, value) => void (state.opacity = value),
  translateX: (state, value) => void (state.dx = value),
  translateY: (state, value) => void (state.dy = value),
};

function applyParams(state: Placed, params: Record<string, unknown>): Placed {
  let next: Placed = { ...state, el: { ...state.el, attrs: { ...state.el.attrs }, style: { ...state.el.style } } };
  for (const [key, track] of Object.entries(params)) {
    const last = Array.isArray(track) ? track.at(-1) : track;
    if (key === 'keyframes' && last && typeof last === 'object') {
      next = applyParams(next, last as Record<string, unknown>);
      continue;
    }
    const value = last && typeof last === 'object' && 'to' in last ? (last as { to: unknown }).to : last;
    setTerminalValue(next, key, value);
  }
  return next;
}

const terminalBase = (state: Placed, key: string) => ({ translateX: state.dx, translateY: state.dy, opacity: state.opacity })[key] ?? 0;

function setTerminalValue(state: Placed, key: string, value: unknown): void {
  const setter = PARAM_SETTERS[key];
  if (setter) {
    const relative = typeof value === 'string' ? /^([+-])=(\d+(?:\.\d+)?)$/.exec(value) : null;
    if (relative) setter(state, terminalBase(state, key) + Number(relative[1] + relative[2]));
    else if (typeof value === 'number') setter(state, value);
    return;
  }
  if (key === 'd' && typeof value === 'string') state.el.attrs.d = value;
  if (typeof value !== 'number') return;
  if (key === 'strokeDashoffset') state.el.style = { ...state.el.style, strokeDashoffset: value };
  else if (key in state.el.attrs) state.el.attrs[key] = value;
}

function applyTween(states: Map<string, Placed>, tween: VisualTweenSpec): void {
  const targets = Array.isArray(tween.targets) ? tween.targets : [tween.targets];
  for (const id of targets) {
    const state = states.get(id);
    if (state) states.set(id, applyParams(state, tween.morphTo ? { ...tween.params, d: tween.morphTo.to } : tween.params));
  }
}

function startingStates(spec: StepVisualSpec): Map<string, Placed> {
  return new Map(flattenVisualElements(spec.elements).map((el) => [el.id, { el, opacity: num(el.style?.opacity ?? 1), dx: 0, dy: 0 }]));
}

function stepLayout(spec: StepVisualSpec): LayoutIssue[] {
  const states = startingStates(spec);
  const lessonTweens = spec.lessonTweens ?? [];
  const lessonEnds = tweenEndTimes(lessonTweens, undefined, 0);
  const wholeLesson = lessonTweens.map((tween, i) => ({ tween, end: lessonEnds[i] })).sort((a, b) => a.end - b.end);
  let nextLessonTween = 0;
  let start = 0;
  const hidden = new Set(spec.steps.flatMap((step) => step.enter ?? []));
  return spec.steps.flatMap((step, index) => {
    step.enter?.forEach((id) => hidden.delete(id));
    step.exit?.forEach((id) => hidden.add(id));
    const stepEnds = tweenEndTimes(step.tweens, step.labels, start);
    const ending = step.tweens.map((tween, i) => ({ tween, end: stepEnds[i] }));
    const length = step.durationMs ?? (index > 0 && !ending.length ? emptyStepSpecMs(spec.speed ?? 1) : 0);
    const end = ending.reduce((latest, track) => Math.max(latest, track.end), start + length);
    while (nextLessonTween < wholeLesson.length && (wholeLesson[nextLessonTween].end <= end || index === spec.steps.length - 1)) {
      ending.push(wholeLesson[nextLessonTween++]);
    }
    ending.sort((a, b) => a.end - b.end).forEach(({ tween }) => applyTween(states, tween));
    start = end;
    return stepIssues(new Map([...states].filter(([id]) => !hidden.has(id))), spec.viewBox, false);
  });
}

function stepIssues(states: Map<string, Placed>, viewBox: string, narrating: boolean, seconds?: number): LayoutIssue[] {
  const shown = [...states.values()].filter((placed) => placed.opacity > 0);
  const texts = shown.filter((placed) => TEXT_KINDS.includes(placed.el.kind));
  return [...outlineIssues(texts, shown), ...overlapIssues(texts), ...boundsIssues(shown, viewBox, seconds), ...captionZoneIssues(shown, viewBox, narrating)];
}

const isNarratedAt = (spec: ClipVisualSpec, seconds: number): boolean =>
  spec.narrations.some((clip) => seconds >= clip.timing.startTime && seconds < clip.timing.startTime + clip.timing.duration);

// Geometry check for authored specs, run on what is on the stage at each change of the lesson: text boxes must not sit
// on shape outlines or lines, must not overlap each other (bubble-N and strip-N slots may share a spot), and everything
// visible stays inside the viewBox. Orphans are checked once against the spec. Each issue is reported once.
export function findLayoutIssues(spec: VisualSpec, includeMeasurements = false): LayoutIssue[] {
  const issues = isStepSpec(spec) ? stepLayout(spec) : changeTimes(spec).flatMap((seconds) =>
    stepIssues(statesAt(spec, seconds), spec.viewBox, isNarratedAt(spec, seconds), includeMeasurements ? seconds : undefined));
  const unique = new Map<string, LayoutIssue>();
  for (const issue of [...orphanIssues(spec), ...issues]) {
    if (!unique.has(issue.message)) unique.set(issue.message, issue);
  }
  return [...unique.values()];
}

export const checkVisualSpecLayout = (spec: VisualSpec): string[] => findLayoutIssues(spec)
  .filter((issue) => !isStepSpec(spec) || issue.kind !== 'partlyOutside')
  .map((issue) => issue.message);
