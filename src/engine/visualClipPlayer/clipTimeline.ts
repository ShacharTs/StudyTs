import { createTimeline, type AnimationParams, type Timeline } from 'animejs';
import type { VisualMotionSpec, ClipVisualSpec as VisualSpec } from '@core/types/visualSpec';
import { ANIMATABLE_PROPERTIES, COLOUR_PROPERTIES, type AnimatableProperty, type ColourProperty } from '@core/visualTimeline/animatableProperties';
import { easingFunction } from '@core/visualTimeline/easing';
import { motionTargets } from '@core/visualTimeline/elementGroups';
import { evaluateFrame } from '@core/visualTimeline/evaluateFrame';
import { morphPath } from '@core/visualTimeline/pathMorph';

// The keys of each colour's three channels, in red, green, blue order, taken from the registry.
const COLOUR_KEYS = Object.fromEntries(
  COLOUR_PROPERTIES.map((css) => [
    css,
    ANIMATABLE_PROPERTIES.filter((property): property is AnimatableProperty & { write: { kind: 'colour'; css: ColourProperty; channel: 0 | 1 | 2 } } => property.write.kind === 'colour' && property.write.css === css)
      .sort((a, b) => a.write.channel - b.write.channel)
      .map((property) => property.key),
  ]),
) as Record<ColourProperty, string[]>;

const STYLE_PROPERTIES = ANIMATABLE_PROPERTIES.filter((property) => property.write.kind === 'style');
const channelValue = (value: number): number => Math.min(255, Math.max(0, Math.round(value)));

// The move, turn and scale of one element as one SVG transform. A turn is left out while it is 0, so an element that
// never rotates keeps exactly the transform it always had.
function transformOf(values: Record<string, number>): string {
  const turn = values.rotate ? ` rotate(${values.rotate})` : '';
  const scaleX = (values.scale ?? 1) * (values.scaleX ?? 1);
  const scaleY = (values.scale ?? 1) * (values.scaleY ?? 1);
  const stretch = scaleX === scaleY ? `${scaleX}` : `${scaleX} ${scaleY}`;
  return `translate(${values.x ?? 0} ${values.y ?? 0})${turn} scale(${stretch})`;
}

// A colour is painted only when all three of its channels are present. fill and stroke go onto the shape inside the
// group, which owns its own paint; the text colour goes on the group, where the shape's currentColor reads it.
function writeColour(node: SVGGElement, css: ColourProperty, values: Record<string, number>): void {
  const channels = COLOUR_KEYS[css].map((key) => values[key]);
  if (channels.some((channel) => channel === undefined)) return;
  const [red, green, blue] = channels.map(channelValue);
  const paint = `rgb(${red}, ${green}, ${blue})`;
  const shape = node.firstElementChild as SVGElement | null;
  if (css === 'color') {
    node.style.color = paint;
    // A shape names its own colour (its glow reads it), which the group's would not override; words keep their text colour.
    if (shape && shape.tagName !== 'foreignObject' && shape.tagName !== 'text') shape.style.color = paint;
    return;
  }
  if (shape) shape.style[css] = paint;
}

function writeStyleProperties(node: SVGGElement, values: Record<string, number>): void {
  for (const property of STYLE_PROPERTIES) {
    if (property.write.kind !== 'style') continue;
    const value = values[property.key] ?? (property.write.always ? property.defaultValue : undefined);
    if (value !== undefined) (node.style as unknown as Record<string, string>)[property.write.css] = `${value}${property.write.unit ?? ''}`;
  }
}

// Writes one element's visibility and animated values onto its group node. The player and the MP4 exporter both use it,
// so a frame looks the same on screen and in the video. Every property it knows comes from the animatable registry.
// The size a rect or ellipse was drawn with, kept on the shape the first time a tween touches it, so it can be restored.
type ShapeBase = { x: number; y: number; w: number; h: number };
const number = (element: Element, name: string): number => Number(element.getAttribute(name) ?? 0);

function baseSizeOf(shape: SVGElement): ShapeBase {
  const stored = shape.dataset.studytsBase;
  if (stored) return JSON.parse(stored) as ShapeBase;
  const base: ShapeBase = shape.tagName === 'rect'
    ? { x: number(shape, 'x'), y: number(shape, 'y'), w: number(shape, 'width'), h: number(shape, 'height') }
    : { x: number(shape, 'cx'), y: number(shape, 'cy'), w: 2 * number(shape, 'rx'), h: 2 * number(shape, 'ry') };
  shape.dataset.studytsBase = JSON.stringify(base);
  return base;
}

// Width and height change the shape itself. A rect moves its corner so the middle stays put; an ellipse keeps its centre.
function writeSize(node: SVGGElement, values: Record<string, number>): void {
  const shape = node.firstElementChild as SVGElement | null;
  if (!shape || (shape.tagName !== 'rect' && shape.tagName !== 'ellipse')) return;
  if (values.width === undefined && values.height === undefined && !shape.dataset.studytsBase) return;
  const base = baseSizeOf(shape);
  const w = values.width ?? base.w;
  const h = values.height ?? base.h;
  if (shape.tagName === 'rect') {
    shape.setAttribute('x', String(base.x + (base.w - w) / 2));
    shape.setAttribute('y', String(base.y + (base.h - h) / 2));
    shape.setAttribute('width', String(w));
    shape.setAttribute('height', String(h));
  } else {
    shape.setAttribute('rx', String(w / 2));
    shape.setAttribute('ry', String(h / 2));
  }
}

// The path data the element was drawn with, kept on the first morph so the blend always starts from it.
function writeMorph(node: SVGGElement, morph: number | undefined, morphTo: string | undefined): void {
  const shape = node.firstElementChild as SVGElement | null;
  if (!shape || shape.tagName !== 'path' || morph === undefined || morphTo === undefined) return;
  shape.dataset.studytsBaseD ??= shape.getAttribute('d') ?? '';
  shape.setAttribute('d', morphPath(shape.dataset.studytsBaseD, morphTo, morph));
}

// A dash pattern is two lengths; if only one is animated, the other repeats it.
function writeDash(node: SVGGElement, values: Record<string, number>): void {
  const shape = node.firstElementChild as SVGElement | null;
  const on = values.dashOn ?? values.dashOff;
  const off = values.dashOff ?? values.dashOn;
  if (!shape || on === undefined || off === undefined) return;
  shape.style.strokeDasharray = `${on} ${off}`;
}

export function writeElementValues(node: SVGGElement, visible: boolean, values: Record<string, number>, morphTo?: string): void {
  node.style.display = visible ? '' : 'none';
  node.setAttribute('transform', transformOf(values));
  // A turn or a size change pivots on the element's own centre, not on the stage corner. Without this a pulse or a grow
  // would scale the element's distance from the corner too, so it would slide across the stage as it swelled.
  if (values.rotate !== undefined || values.scale !== undefined || values.scaleX !== undefined || values.scaleY !== undefined) {
    node.style.transformBox = 'fill-box';
    node.style.transformOrigin = 'center';
  }
  writeStyleProperties(node, values);
  writeSize(node, values);
  writeDash(node, values);
  writeMorph(node, values.morph, morphTo);
  for (const css of COLOUR_PROPERTIES) writeColour(node, css, values);
}

export interface ClipTimeline {
  timeline: Timeline;
  /** One plain value bag per element, which the timeline writes into as it is seeked. */
  bags: Map<string, Record<string, number>>;
}

// One tween per property of one motion on one element's value bag. The easing goes in as the same function the editor
// evaluates with, so the two cannot disagree.
function addTweens(timeline: Timeline, bag: Record<string, number>, motion: VisualMotionSpec): void {
  // Clip timing is in seconds; Anime.js v4 timelines run in milliseconds.
  const start = motion.timing.startTime * 1000;
  const duration = motion.timing.duration * 1000;
  for (const key of Object.keys(motion.from)) {
    const from = motion.from[key];
    const to = motion.to[key];
    if (from === undefined || to === undefined) continue;
    // The earliest motion decides the starting value, matching evaluateFrame (D-11): it shows before any motion starts.
    if (bag[key] === undefined) bag[key] = from;
    timeline.add(bag, { [key]: [from, to], duration, ease: easingFunction(motion.easing) } as unknown as AnimationParams, start);
  }
}

// Anime.js owns the tweens. Each element gets a plain value bag that the timeline writes into; the player only seeks the
// timeline to the lesson clock and copies the bag onto the element nodes.
export function buildClipTimeline(spec: VisualSpec): ClipTimeline {
  const bags = new Map<string, Record<string, number>>();
  const timeline = createTimeline({ autoplay: false });
  for (const motion of [...spec.motions].sort((a, b) => a.timing.startTime - b.timing.startTime)) {
    for (const target of motionTargets(spec, motion)) {
      const bag = bags.get(target) ?? {};
      bags.set(target, bag);
      addTweens(timeline, bag, motion);
    }
  }
  return { timeline, bags };
}

// A paused lesson at its start that has not been played yet is a poster: it shows the picture, not an empty stage.
// Once the learner presses Play the lesson runs from 0 with its fade-ins, so the poster is only for the first look.
export const isPosterFrame = (ms: number, played: boolean): boolean => !played && ms === 0;

// The opacity each element ends at when a fade-in that starts at 0 is treated as already complete. Only fades that begin
// at the lesson's start count, so an object that appears later still fades in when its time comes.
export function posterOpacityOverrides(spec: VisualSpec): Map<string, number> {
  const overrides = new Map<string, number>();
  for (const motion of spec.motions) {
    if (motion.timing.startTime > 0 || motion.from.opacity !== 0 || motion.to.opacity === undefined) continue;
    for (const target of motionTargets(spec, motion)) overrides.set(target, motion.to.opacity);
  }
  return overrides;
}

const PLACEMENT_KEYS = ['x', 'y', 'rotate'] as const;
const placementOf = (values: Record<string, number>): Record<string, number> => Object.fromEntries(PLACEMENT_KEYS.flatMap((key) => (values[key] === undefined ? [] : [[key, values[key]]])));

// Draws one frame: seeks the timeline to the lesson time, writes every element's values onto its node, and returns the
// subtitle that is active at that moment, or null when there is none. A poster frame shows the start fade-ins complete
// without touching the timeline, so Play still starts from the real opacity 0.
export function renderClipFrame(clip: ClipTimeline, spec: VisualSpec, ms: number, nodes: ReadonlyMap<string, SVGGElement>, poster = false): string | null {
  clip.timeline.seek(ms, true);
  const frame = evaluateFrame(spec, ms / 1000);
  const posterOpacity = poster ? posterOpacityOverrides(spec) : new Map<string, number>();
  for (const element of spec.elements) {
    const node = nodes.get(element.id);
    const elementFrame = frame.elements[element.id];
    if (!node || !elementFrame) continue;
    // Placement (a path, the stage edge) is worked out by the frame, so position and turn come from there.
    const values = { ...(clip.bags.get(element.id) ?? {}), ...placementOf(elementFrame.values) };
    const opacity = posterOpacity.get(element.id);
    writeElementValues(node, elementFrame.visible, opacity === undefined ? values : { ...values, opacity }, elementFrame.morphTo);
  }
  return frame.narration;
}
