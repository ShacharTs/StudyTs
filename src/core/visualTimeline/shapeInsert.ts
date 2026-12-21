import type { Point } from '../geometry/geometryPrimitives';
import type { BuilderShape, ClipVisualElementSpec as VisualElementSpec, VisualMotionSpec, ClipVisualSpec as VisualSpec, VisualTiming } from '../types/visualSpec';
import { addShape, appendObject, isOwner } from '../visualBuilder/builderEdits';
import { elementBox, pathBounds, round } from '../visualBuilder/builderGeometry';
import { createStampedPackElements } from '../visualBuilder/diagramPacks/packObjectElements';
import { packObjectByRef } from '../visualBuilder/diagramPacks/stylePackRegistry';
import { freshId } from './clipEdits';
import { DEFAULT_CLIP_SECONDS } from './elementEdits';
import { fitWordsBox } from './wordsBox';

// What the Studio library offers, in the order the tiles are shown. The shape factories live in the builder core;
// the library only chooses which of them to expose and puts the result on the timeline.
// The shapes the Insert menu's Basic section can place. The menu itself (every category, previews, search) is the builder's own.
export const LIBRARY_SHAPES = ['circle', 'ellipse', 'box', 'rounded', 'diamond', 'triangle', 'line', 'arrow'] as const satisfies readonly BuilderShape[];
export const LIBRARY_TEXT_STYLES = ['text', 'heading', 'caption', 'note'] as const satisfies readonly BuilderShape[];
export type LibraryShape = (typeof LIBRARY_SHAPES)[number] | (typeof LIBRARY_TEXT_STYLES)[number];

// A new object starts at the playhead and runs to the lesson's end, however far the lesson grows later. Testers saw nodes
// vanish at four seconds while the lesson went on; an author who wants it shorter sets a Length, which makes it fixed.
function objectTiming(startSeconds: number): VisualTiming {
  return { startTime: startSeconds, duration: DEFAULT_CLIP_SECONDS, toEnd: true };
}

// The default entrance: half a second of fade-in from the object's start, so it does not pop onto the stage. There is no
// fade-out, the object stays to the lesson end. Built as a plain reveal rather than through applyEffect, whose catalogue
// stretches reveal to 0.8 s for readability; this default is meant to stay quick. Labels and links need no fade of their
// own: an effect on the owner plays on its parts too.
const ENTRANCE_SECONDS = 0.5;
function withEntranceFade(spec: VisualSpec, ownerId: string, startSeconds: number): VisualSpec {
  const motion: VisualMotionSpec = {
    id: freshId(spec, 'motion'),
    targets: [ownerId],
    effect: 'reveal',
    from: { opacity: 0 },
    to: { opacity: 1 },
    easing: 'outQuad',
    timing: { startTime: startSeconds, duration: ENTRANCE_SECONDS },
    group: freshId(spec, 'reveal'),
  };
  return { ...spec, motions: [...spec.motions, motion] };
}

// Adds one shape in the first free spot of the stage, as a clip that starts at the playhead.
export function insertShape(spec: VisualSpec, shape: LibraryShape, startSeconds: number): { spec: VisualSpec; id: string } {
  const added = addShape(spec, shape);
  const timing = objectTiming(startSeconds);
  const elements = added.spec.elements.map((element, index) => (index < spec.elements.length ? element : fitWordsBox({ ...element, timing })));
  return { spec: withEntranceFade({ ...added.spec, elements }, added.id, startSeconds), id: added.id };
}

const isLine = (element: VisualElementSpec): boolean => element.builder?.shape === 'line' || element.builder?.shape === 'arrow';

// Lines are drawn by their stroke, text by its colour and a bubble by its own variable; every other shape wears the colour on fill and outline.
function colourStyle(element: VisualElementSpec, colour: string): Record<string, number | string> {
  if (element.kind === 'math') return { color: colour };
  if (element.kind === 'bubble') return { '--bubble-color': colour };
  if (isLine(element)) return { stroke: colour, color: colour };
  return { fill: colour, stroke: colour, color: colour };
}

export function setElementColor(spec: VisualSpec, id: string, colour: string): VisualSpec {
  if (!spec.elements.some((element) => element.id === id)) return spec;
  return { ...spec, elements: spec.elements.map((element) => (element.id === id ? { ...element, style: { ...element.style, ...colourStyle(element, colour) } } : element)) };
}

// A pack drawing of several primitives (the accepting state is two circles) is one path of several subpaths, so it is one
// element, one clip and one selection. Circles become four cubic curves, which move and resize like any other path.
const KAPPA = 0.5522847498;
const pt = (x: number, y: number): string => `${round(x)} ${round(y)}`;

function ring(cx: number, cy: number, rx: number, ry: number): string {
  const kx = KAPPA * rx;
  const ky = KAPPA * ry;
  return [
    `M ${pt(cx + rx, cy)}`,
    `C ${pt(cx + rx, cy + ky)} ${pt(cx + kx, cy + ry)} ${pt(cx, cy + ry)}`,
    `C ${pt(cx - kx, cy + ry)} ${pt(cx - rx, cy + ky)} ${pt(cx - rx, cy)}`,
    `C ${pt(cx - rx, cy - ky)} ${pt(cx - kx, cy - ry)} ${pt(cx, cy - ry)}`,
    `C ${pt(cx + kx, cy - ry)} ${pt(cx + rx, cy - ky)} ${pt(cx + rx, cy)} Z`,
  ].join(' ');
}

const num = (value: number | string | undefined): number => Number(value ?? 0);

function subpath(element: VisualElementSpec): string {
  const a = element.attrs;
  if (element.kind === 'circle') return ring(num(a.cx), num(a.cy), num(a.r), num(a.r));
  if (element.kind === 'ellipse') return ring(num(a.cx), num(a.cy), num(a.rx), num(a.ry));
  if (element.kind === 'rect') return `M ${pt(num(a.x), num(a.y))} L ${pt(num(a.x) + num(a.width), num(a.y))} L ${pt(num(a.x) + num(a.width), num(a.y) + num(a.height))} L ${pt(num(a.x), num(a.y) + num(a.height))} Z`;
  return String(a.d ?? '');
}

const isDecoration = (element: VisualElementSpec, mainId: string): boolean => element.builder?.parent === mainId && element.id.includes('-part-');

// The object's main element with its decoration parts folded in. An object with no parts is returned as it is.
function foldIntoOnePath(elements: VisualElementSpec[]): VisualElementSpec[] {
  const [main, ...rest] = elements;
  const parts = rest.filter((element) => isDecoration(element, main.id));
  if (parts.length === 0) return elements;
  const d = [main, ...parts].map(subpath).join(' ');
  const merged: VisualElementSpec = { ...main, kind: 'path', attrs: { d }, style: { ...main.style, fillRule: 'evenodd' }, builder: { ...main.builder, box: pathBounds(d) } };
  return [merged, ...rest.filter((element) => !parts.includes(element))];
}

// Adds a pack object (with its parts and label slots) in the first free spot, every part a clip that starts at the playhead.
// Null when the reference names nothing.
export function insertPackObject(spec: VisualSpec, ref: string, startSeconds: number): { spec: VisualSpec; id: string } | null {
  const object = packObjectByRef(ref);
  if (!object) return null;
  const taken = spec.elements.filter(isOwner).map(elementBox);
  const draw = (id: string, at: Point, viewWidth: number) => foldIntoOnePath(createStampedPackElements(object, ref, id, at, viewWidth) as VisualElementSpec[]);
  const added = appendObject(spec, object.id, draw, taken);
  const timing = objectTiming(startSeconds);
  const elements = added.spec.elements.map((element, index) => (index < spec.elements.length ? element : { ...element, timing }));
  return { spec: withEntranceFade({ ...added.spec, elements }, added.id, startSeconds), id: added.id };
}
