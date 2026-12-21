import type { Point } from '../geometry/geometryPrimitives';
import { UNTIMED, type BuilderShape, type DraftElement, type ClipVisualElementSpec as VisualElementSpec, type ClipVisualSpec as VisualSpec } from '../types/visualSpec';
import { deleteElement, setElementTextInSpec } from '../visualTimeline/elementEdits';
import { parseViewBox, type StageSize } from '../shared/stageSize';
import { nextId } from './builderIds';
import { boxesOverlap, clampBox, elementBox, MIN_SIZE, moveElement, setElementBox, type GeometryBox } from './builderGeometry';
import { createLabel, createShapeElements, labelBox } from './shapeCatalog';
import { connectShapes, rerouteLinks } from './connectors';
import { writeSlotText } from './diagramPacks/packLabelSlots';
import { elementLabelHostBox } from './diagramPacks/packObjectElements';
import { packObjectByRef } from './diagramPacks/stylePackRegistry';

export const childrenOf = (spec: VisualSpec, id: string): VisualElementSpec[] => spec.elements.filter((el) => el.builder?.parent === id);

// Lines and arrows are connectors, so only these closed shapes get a label.
const LABELLED_SHAPES: readonly BuilderShape[] = ['circle', 'ellipse', 'box', 'rounded', 'diamond', 'triangle'];

// Pack objects are labelled by their own kind and label slot: a closed or box object with a slot (state, router, server)
// takes one; text objects already hold their words and thin bars (packet, fork bar) have no room for one.
const LABELLED_PACK_KINDS: readonly string[] = ['closed', 'box'];

export function canLabelShape(el: VisualElementSpec): boolean {
  if (!isOwner(el)) return false;
  if (el.builder?.pack) {
    const object = packObjectByRef(el.builder.pack);
    return !!object && LABELLED_PACK_KINDS.includes(object.kind) && object.labelAt !== 'none';
  }
  return !!el.builder?.shape && LABELLED_SHAPES.includes(el.builder.shape);
}

// A shape's text is its child label, so the words move, resize and delete with the shape. The label is made on the first
// write and takes the shape's timing so it appears with the shape, never on its own.
export function setShapeLabelInSpec(spec: VisualSpec, id: string, text: string): VisualSpec {
  const owner = spec.elements.find((el) => el.id === id);
  if (!owner || !canLabelShape(owner)) return spec;
  // A label that lands past the edge (a router's label below a box at the bottom) pulls its shape back so both stay on stage.
  return bringInside(writeShapeLabel(spec, owner, id, text), id);
}

function writeShapeLabel(spec: VisualSpec, owner: VisualElementSpec, id: string, text: string): VisualSpec {
  const object = packObjectByRef(owner.builder?.pack);
  const slotted = object ? writeSlotText(spec, object, id, text) : null;
  if (slotted) return slotted;
  const existing = childrenOf(spec, id).find((el) => el.kind === 'math');
  if (existing) return setElementTextInSpec(spec, existing.id, text);
  // The host box follows labelAt, so a router's label lands below the box instead of across it.
  const label: VisualElementSpec = { ...createLabel(id, elementLabelHostBox(owner), text), timing: { ...owner.timing } };
  return { ...spec, elements: [...spec.elements, label] };
}

// A label or decoration belongs to its owner's group, so selecting or deleting it acts on the whole object.
function groupMemberSpecs(spec: VisualSpec, id: string): VisualElementSpec[] {
  const el = spec.elements.find((candidate) => candidate.id === id);
  const owner = el?.builder?.parent ? spec.elements.find((candidate) => candidate.id === el.builder?.parent) : el;
  const group = owner?.builder?.group;
  if (!group) return el ? [el] : [];
  return spec.elements.filter((candidate) => candidate.builder?.group === group);
}

export function orphansOf(spec: VisualSpec): string[] {
  const allIds = new Set(spec.elements.map((el) => el.id));
  return spec.elements
    .filter((el) => {
      if (el.builder?.parent && !allIds.has(el.builder.parent)) return true;
      const link = el.builder?.link;
      if (link && (!allIds.has(link.from) || !allIds.has(link.to))) return true;
      return false;
    })
    .map((el) => el.id);
}

const sizeOf = (spec: VisualSpec): StageSize => parseViewBox(spec.viewBox);

function unionBox(boxes: GeometryBox[]): GeometryBox {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return { x, y, w: Math.max(...boxes.map((box) => box.x + box.w)) - x, h: Math.max(...boxes.map((box) => box.y + box.h)) - y };
}

// Shifts a group of shapes (labels follow, links are rerouted by the caller) so the group stays on the canvas.
// Labels count in the box: a label placed below or above its shape can otherwise sit past the edge while the shape fits.
function keepInside(spec: VisualSpec, elements: VisualElementSpec[]): VisualElementSpec[] {
  const parts = elements.filter((el) => !el.builder?.link);
  if (parts.length === 0) return elements;
  const box = unionBox(parts.map(elementBox));
  const inside = clampBox(box, sizeOf(spec));
  const dx = inside.x - box.x;
  const dy = inside.y - box.y;
  if (dx === 0 && dy === 0) return elements;
  return elements.map((el) => (el.builder?.link ? el : moveElement(el, dx, dy)));
}

export const isOwner = (el: VisualElementSpec): boolean => !el.builder?.parent && !el.builder?.link;

function slotPositions(spec: VisualSpec): Point[] {
  const { w, h } = sizeOf(spec);
  const slots: Point[] = [];
  for (let y = 110; y <= h - 150; y += 110) {
    for (let x = 120; x <= w - 120; x += 160) slots.push({ x, y });
  }
  return slots;
}

// The first grid slot where the new shape's box (after clamping) overlaps no existing shape, or the middle when the canvas is full.
export type ElementsFactory = (id: string, at: Point, viewWidth: number) => DraftElement[];

// Shape factories build without a clip window; a placed element starts untimed until its caller sets one.
const untimed = (drafts: DraftElement[]): VisualElementSpec[] => drafts.map((draft) => ({ ...draft, timing: UNTIMED }));

const presetFactory = (shape: BuilderShape): ElementsFactory => (id, at, viewWidth) => createShapeElements(shape, id, at, viewWidth);

function freeSlotElements(spec: VisualSpec, make: ElementsFactory, id: string, taken: GeometryBox[]): VisualElementSpec[] {
  const middle = { x: sizeOf(spec).w / 2, y: (sizeOf(spec).h - 110) / 2 };
  let fallback: VisualElementSpec[] | null = null;
  for (const slot of [...slotPositions(spec), middle]) {
    const placed = keepInside(spec, untimed(make(id, slot, sizeOf(spec).w)));
    fallback ??= placed;
    const box = unionBox(placed.filter(isOwner).map(elementBox));
    if (taken.every((other) => !boxesOverlap(box, other))) return placed;
  }
  return fallback ?? [];
}

export function addShape(spec: VisualSpec, shape: BuilderShape, at?: Point): { spec: VisualSpec; id: string } {
  return appendShape(spec, shape, spec.elements.filter(isOwner).map(elementBox), at);
}

// `taken` is the set of boxes a free slot must avoid, so a step-scoped add can ignore what is not on screen.
function appendShape(spec: VisualSpec, shape: BuilderShape, taken: GeometryBox[], at?: Point): { spec: VisualSpec; id: string } {
  return appendObject(spec, shape, presetFactory(shape), taken, at);
}

// Same placement rules for any object; `make` draws it once a slot is chosen.
export function appendObject(spec: VisualSpec, prefix: string, make: ElementsFactory, taken: GeometryBox[], at?: Point): { spec: VisualSpec; id: string } {
  const id = nextId(prefix, spec.elements.map((el) => el.id));
  const created = at ? keepInside(spec, untimed(make(id, at, sizeOf(spec).w))) : freeSlotElements(spec, make, id, taken);
  return { spec: { ...spec, elements: [...spec.elements, ...created] }, id };
}


// Moves shapes (and their labels) and re-routes connectors.
export function moveElements(spec: VisualSpec, ids: string[], dx: number, dy: number): VisualSpec {
  const moving = new Set(ids.flatMap((id) => [id, ...childrenOf(spec, id).map((child) => child.id)]));
  const moved = spec.elements.filter((el) => moving.has(el.id)).map((el) => moveElement(el, dx, dy));
  const placed = new Map(keepInside(spec, moved).map((el) => [el.id, el]));
  return rerouteLinks({ ...spec, elements: spec.elements.map((el) => placed.get(el.id) ?? el) });
}

// A zero-step move: keepInside pulls the shape back onto the canvas.
export function bringInside(spec: VisualSpec, id: string): VisualSpec {
  return moveElements(spec, [id], 0, 0);
}

// A label re-centres; a pack decoration keeps its place relative to the parent box.
function refitChild(child: VisualElementSpec, from: GeometryBox, to: GeometryBox): VisualElementSpec {
  if (child.kind === 'math') return setElementBox(child, labelBox(to));
  const own = elementBox(child);
  const scaleX = from.w === 0 ? 1 : to.w / from.w;
  const scaleY = from.h === 0 ? 1 : to.h / from.h;
  return setElementBox(child, { x: to.x + (own.x - from.x) * scaleX, y: to.y + (own.y - from.y) * scaleY, w: own.w * scaleX, h: own.h * scaleY });
}

// Resizes a shape, re-centres its label and re-routes connectors.
export function resizeElement(spec: VisualSpec, id: string, requested: GeometryBox): VisualSpec {
  const canvas = sizeOf(spec);
  // Clamping the near edge alone would move the far edge; the far edge stays where the drag put it, pulled in to the stage.
  const x = Math.min(Math.max(0, requested.x), canvas.w - MIN_SIZE);
  const y = Math.min(Math.max(0, requested.y), canvas.h - MIN_SIZE);
  const box = {
    x,
    y,
    w: Math.min(Math.max(MIN_SIZE, Math.min(canvas.w, requested.x + requested.w) - x), canvas.w - x),
    h: Math.min(Math.max(MIN_SIZE, Math.min(canvas.h, requested.y + requested.h) - y), canvas.h - y),
  };
  const resized = spec.elements.map((el) => (el.id === id ? setElementBox(el, box) : el));
  const parent = resized.find((el) => el.id === id);
  const before = spec.elements.find((el) => el.id === id);
  const elements = parent && before ? resized.map((el) => (el.builder?.parent === id ? refitChild(el, elementBox(before), elementBox(parent)) : el)) : resized;
  return rerouteLinks({ ...spec, elements });
}

// Sets style keys (undefined deletes one). Changing the outline also changes the glow colour.
export function setElementStyle(spec: VisualSpec, id: string, patch: Record<string, number | string | undefined>): VisualSpec {
  const elements = spec.elements.map((el) => {
    if (el.id !== id) return el;
    const style: Record<string, number | string> = { ...el.style };
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete style[key];
      else style[key] = value;
    }
    if (typeof patch.stroke === 'string' && patch.stroke !== 'none') style.color = patch.stroke;
    return { ...el, style };
  });
  return { ...spec, elements };
}

// Text of a shape: its own content (text, note) or the label that belongs to it (created when missing).
export function setElementText(spec: VisualSpec, id: string, text: string): VisualSpec {
  const el = spec.elements.find((candidate) => candidate.id === id);
  if (!el) return spec;
  if (el.kind === 'math' || el.kind === 'bubble' || el.kind === 'text') {
    return { ...spec, elements: spec.elements.map((candidate) => (candidate.id === id ? { ...candidate, content: text } : candidate)) };
  }
  const object = packObjectByRef(el.builder?.pack);
  const slotted = object ? writeSlotText(spec, object, id, text) : null;
  if (slotted) return slotted;
  const label = childrenOf(spec, id).find((child) => child.kind === 'math');
  if (label) return { ...spec, elements: spec.elements.map((candidate) => (candidate.id === label.id ? { ...candidate, content: text } : candidate)) };
  const index = spec.elements.indexOf(el);
  const elements = [...spec.elements];
  // A label lives on its owner's timeline, so it appears and disappears with it.
  elements.splice(index + 1, 0, { ...createLabel(id, elementLabelHostBox(el), text), timing: el.timing });
  return { ...spec, elements };
}

function doomedIds(spec: VisualSpec, ids: string[]): Set<string> {
  const expanded = ids.flatMap((id) => groupMemberSpecs(spec, id).map((m) => m.id));
  const doomed = new Set(expanded.flatMap((id) => [id, ...childrenOf(spec, id).map((child) => child.id)]));
  const touchesDoomed = (el: VisualElementSpec): boolean => {
    const link = el.builder?.link;
    return link !== undefined && (doomed.has(link.from) || doomed.has(link.to));
  };
  spec.elements.filter(touchesDoomed).forEach((el) => doomed.add(el.id));
  return doomed;
}

// Deletes shapes with their labels, connectors touching them, and the motions that only moved them.
export function deleteElements(spec: VisualSpec, ids: string[]): VisualSpec {
  const doomed = doomedIds(spec, ids);
  return [...doomed].reduce(deleteElement, spec);
}

function isNameable(el: { builder?: { link?: unknown; parent?: unknown } } | undefined): boolean {
  if (!el) return false;
  return !el.builder?.link && !el.builder?.parent;
}

// Renames a shape; labels and links are not nameable (they follow their shape).
export function renameBuilderElement(spec: VisualSpec, id: string, name: string): VisualSpec {
  const el = spec.elements.find((candidate) => candidate.id === id);
  if (!isNameable(el)) return spec;
  const trimmed = name.trim();
  const rest = Object.fromEntries(Object.entries(el?.builder ?? {}).filter(([key]) => key !== 'name'));
  const builder = trimmed ? { ...rest, name: trimmed } : rest;
  return { ...spec, elements: spec.elements.map((candidate) => (candidate.id === id ? { ...candidate, builder } : candidate)) };
}

// Joins two shapes with an arrow from source to target. A self link is refused here, because connectShapes would make a loop
// and a click on the source during Connect should only cancel. The link takes the source's timing: an untimed link is never
// active on the stage, so it would stay invisible until selected.
export function connectTo(spec: VisualSpec, fromId: string, targetId: string): { spec: VisualSpec; id: string } | null {
  if (fromId === targetId) return null;
  const source = spec.elements.find((el) => el.id === fromId);
  const joined = connectShapes(spec, fromId, targetId, true);
  if (!source || !joined) return null;
  return { spec: { ...joined.spec, elements: joined.spec.elements.map((el) => (el.id === joined.id ? { ...el, timing: source.timing } : el)) }, id: joined.id };
}
