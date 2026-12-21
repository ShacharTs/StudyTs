import type { VisualElementKind, ClipVisualElementSpec as VisualElementSpec, ClipVisualSpec as VisualSpec } from '../types/visualSpec';
import { rerouteLinks } from '../visualBuilder/connectors';
import { elementBox, translateElement } from '../visualBuilder/builderGeometry';
import { removeClip } from './clipEdits';
import { groupIds } from './elementGroups';
import { fitWordsBox } from './wordsBox';

// Default length of a clip the studio inserts, in seconds. Users trim it on the timeline afterwards.
export const DEFAULT_CLIP_SECONDS = 4;

// Position attributes per kind: shapes with a centre use cx/cy, the rest use x/y.
const POSITION_KEYS: Partial<Record<VisualElementKind, [string, string]>> = {
  ellipse: ['cx', 'cy'],
  circle: ['cx', 'cy'],
  rect: ['x', 'y'],
  text: ['x', 'y'],
  math: ['x', 'y'],
  bubble: ['x', 'y'],
};

export function positionOf(element: VisualElementSpec): { x: number; y: number } {
  // A path has no position attribute: its place is the corner of the box it draws.
  if (element.kind === 'path') return { x: elementBox(element).x, y: elementBox(element).y };
  const [xKey, yKey] = POSITION_KEYS[element.kind] ?? ['x', 'y'];
  return { x: Number(element.attrs[xKey] ?? 0), y: Number(element.attrs[yKey] ?? 0) };
}

// Moves one element by a distance that is already decided for paths (their box corner); other kinds snap their own anchor.
function shiftElement(element: VisualElementSpec, pathDx: number, pathDy: number, place: (value: number) => number, dx: number, dy: number): VisualElementSpec {
  if (element.kind === 'path') return translateElement(element, pathDx, pathDy);
  const [xKey, yKey] = POSITION_KEYS[element.kind] ?? ['x', 'y'];
  return { ...element, attrs: { ...element.attrs, [xKey]: place(Number(element.attrs[xKey] ?? 0) + dx), [yKey]: place(Number(element.attrs[yKey] ?? 0) + dy) } };
}

// D-04: the canvas grid is 20 viewBox units.
export const GRID_UNITS = 20;

// `+ 0` turns -0 into 0 so a value just left of the origin does not print or compare as -0.
export const snapToGridUnits = (value: number, grid: number): number => Math.round(value / grid) * grid + 0;

// Moves an element by a delta in viewBox units. Only the position attributes change, so motions keep their own offsets.
// With a grid, the final position snaps to it, not the delta; without one the value passes through unrounded.
export function moveElementInSpec(spec: VisualSpec, id: string, dx: number, dy: number, grid?: number): VisualSpec {
  const owner = spec.elements.find((element) => element.id === id);
  if (!owner) return spec;
  const place = (value: number): number => (grid ? snapToGridUnits(value, grid) : value);
  const group = new Set(groupIds(spec, id));
  // The owner decides where the group lands (snapped to the grid, if on); its parts travel the same distance.
  const before = positionOf(owner);
  const moved = shiftElement(owner, place(before.x + dx) - before.x, place(before.y + dy) - before.y, place, dx, dy);
  const delta = { dx: positionOf(moved).x - before.x, dy: positionOf(moved).y - before.y };
  const elements = spec.elements.map((element) => (element.id === id ? moved : group.has(element.id) ? translateElement(element, delta.dx, delta.dy) : element));
  // Connectors store their drawn path, so they are redrawn from the moved ends (as builderEdits.moveElements does).
  return rerouteLinks({ ...spec, elements });
}

export function setElementTextInSpec(spec: VisualSpec, id: string, content: string): VisualSpec {
  return { ...spec, elements: spec.elements.map((element) => (element.id === id ? fitWordsBox({ ...element, content }) : element)) };
}

// Removes an element and every motion that only moved it. A motion that also moves other elements keeps them as targets.
export const deleteElement = (spec: VisualSpec, id: string): VisualSpec => removeClip(spec, 'element', id);

// Clears the whole timeline in one step: every object, every effect and every narration. Only the lesson's own fields
// (id, stage size) stay, so the lesson is as new as a blank one.
export function clearTimeline(spec: VisualSpec): VisualSpec {
  return { ...spec, elements: [], motions: [], narrations: [] };
}
