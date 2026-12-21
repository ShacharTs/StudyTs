import { packAnchorsOnBox, packFrame, packOutlineOnBox } from '@core/visualBuilder/diagramPacks/packPlacement';
import { packObjectByRef } from '@core/visualBuilder/diagramPacks/stylePackRegistry';
import { RECT_GEOMETRY, type Anchor, type GeometryDef } from '@core/geometry/outline/geometryTypes';
import { intersect } from '@core/geometry/outline/outlineEngine';
import type { Point } from '@core/geometry/geometryPrimitives';

// Canvas shape kind -> the pack object that draws it. The canvas and the step player paint the same asset.
export const PACK_BACKED_SHAPES: Readonly<Record<string, string>> = {
  actor: 'uml/actor',
  router: 'network/router',
  switch: 'network/switch',
  firewall: 'network/firewall',
  pc: 'network/client',
  cloud: 'network/cloud',
  hub: 'network/hub',
  interface: 'uml/interface-lollipop',
  package: 'uml/package',
  fork: 'uml/fork-join',
  cylinder: 'network/database',
  server: 'network/server',
};

const ELLIPSE_GEOMETRY: GeometryDef = { type: 'ellipse' };

// Nearest point to `p` on the polygon's edges (vertices in mm).
function nearestOnPolygon(pts: Point[], p: Point): Point {
  let best = pts[0];
  let bestD = Infinity;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const e = { x: b.x - a.x, y: b.y - a.y };
    const len2 = e.x * e.x + e.y * e.y || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * e.x + (p.y - a.y) * e.y) / len2));
    const q = { x: a.x + e.x * t, y: a.y + e.y * t };
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < bestD) [best, bestD] = [q, d];
  });
  return best;
}

// The pack's anchors, moved onto the drawn outline so a dot and a connector end sit on the stroke.
function packBackedAnchors(ref: string, w: number, h: number): Anchor[] {
  const object = packObjectByRef(ref);
  if (!object) return [];
  const placed = packAnchorsOnBox(object, packFrame(object, { x: 0, y: 0, w, h }).box);
  const geometry = packBackedGeometry(ref, w, h);
  if (geometry.type === 'polygon') {
    const pts = geometry.vertices.map((v) => ({ x: v.x * w, y: v.y * h }));
    return placed.map((a) => ({ ...a, ...nearestOnPolygon(pts, a) }));
  }
  if (geometry.type === 'ellipse') return placed.map((a) => ({ ...a, ...intersect(geometry, w, h, a) }));
  return placed;
}

// The hit shape follows the drawing: its outline, mapped from the frame into box fractions. The frame keeps the
// drawing's aspect ratio inside a box of any shape, so a plain rect or ellipse outline must use the frame too,
// or connectors stop short of a router circle or a server drawn narrower than its box.
function packBackedGeometry(ref: string, w: number, h: number): GeometryDef {
  const object = packObjectByRef(ref);
  if (!object) return RECT_GEOMETRY;
  const frame = packFrame(object, { x: 0, y: 0, w, h }).box;
  const outline = packOutlineOnBox(object, frame);
  if (w <= 0 || h <= 0) return outline === 'ellipse' ? ELLIPSE_GEOMETRY : RECT_GEOMETRY;
  if (outline === 'ellipse') return { type: 'ellipse', rxRatio: frame.w / w, ryRatio: frame.h / h };
  if (outline === 'rect') {
    const [x0, y0, x1, y1] = [frame.x / w, frame.y / h, (frame.x + frame.w) / w, (frame.y + frame.h) / h];
    return { type: 'polygon', vertices: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }] };
  }
  const vertices = outline.polygon.map((point) => ({ x: point.x / w, y: point.y / h }));
  return { type: 'polygon', vertices };
}

// Undefined for kinds that are not pack-backed, so their definition keeps its own geometry and anchors.
export function packBackedGeometryFor(kind: string): ((_props: unknown, size: { w: number; h: number }) => GeometryDef) | undefined {
  const ref = PACK_BACKED_SHAPES[kind];
  return ref === undefined ? undefined : (_props, size) => packBackedGeometry(ref, size.w, size.h);
}

export function packBackedAnchorsFor(kind: string): ((w: number, h: number) => Anchor[]) | undefined {
  const ref = PACK_BACKED_SHAPES[kind];
  return ref === undefined ? undefined : (w, h) => packBackedAnchors(ref, w, h);
}
