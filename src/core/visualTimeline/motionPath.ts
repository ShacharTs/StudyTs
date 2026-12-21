import type { Point } from '../geometry/geometryPrimitives';
import { flattenPath, pointAtFraction } from '../geometry/pathSegments';
import { parseViewBox } from '../shared/stageSize';
import type { ClipVisualElementSpec as VisualElementSpec, VisualMotionSpec, ClipVisualSpec as VisualSpec } from '../types/visualSpec';
import { boxCenter, elementBox } from '../visualBuilder/builderGeometry';

// The motion key a path motion animates: 0 is the start of its path, 1 the end.
export const TRAVEL_KEY = 'travel';

// The points of a motion's path, start to end, or null when it has none or names a missing line. An arrow's own path also
// draws its head as a second line; only the first line (the shaft) is travelled.
export function motionPathPoints(spec: VisualSpec, motion: Pick<VisualMotionSpec, 'path'>): Point[] | null {
  const path = motion.path;
  if (!path) return null;
  const d = path.along ? spec.elements.find((element) => element.id === path.along)?.attrs.d : path.d;
  const [shaft] = flattenPath(String(d ?? ''));
  if (!shaft) return null;
  return path.reverse ? [...shaft].reverse() : shaft;
}

// The offset that puts an element's centre on the path at a fraction of its length, and the heading there in degrees.
export function offsetOnPath(element: VisualElementSpec, points: Point[], fraction: number): { x: number; y: number; angle: number } {
  const centre = boxCenter(elementBox(element));
  const at = pointAtFraction(points, fraction);
  const ahead = pointAtFraction(points, Math.min(1, fraction + 0.01));
  const behind = pointAtFraction(points, Math.max(0, fraction - 0.01));
  const angle = (Math.atan2(ahead.y - behind.y, ahead.x - behind.x) * 180) / Math.PI;
  return { x: at.x - centre.x, y: at.y - centre.y, angle };
}

// One axis of the stage clamp: the offset that keeps [start, start + size] inside [0, stage]. The object's own resting
// place is always allowed, so a shape placed half off the stage is never pushed; only a motion beyond the edge is held back.
// An object larger than the stage keeps its offset, since no position would fit it.
function clampAxis(offset: number, start: number, size: number, stage: number): number {
  if (size > stage) return offset;
  return Math.min(Math.max(0, stage - start - size), Math.max(Math.min(0, -start), offset));
}

// The move an element may make without leaving the stage, with its size change taken into account (scale pivots on the
// centre). Every moving effect goes through this, so a slide, a bounce or a path can never carry an object out of view.
export function clampToStageOffset(spec: VisualSpec, element: VisualElementSpec, values: Record<string, number>): { x: number; y: number } {
  const stage = parseViewBox(spec.viewBox);
  const box = elementBox(element);
  const scale = values.scale ?? 1;
  const w = box.w * scale;
  const h = box.h * scale;
  const left = box.x + (box.w - w) / 2;
  const top = box.y + (box.h - h) / 2;
  return { x: clampAxis(values.x ?? 0, left, w, stage.w), y: clampAxis(values.y ?? 0, top, h, stage.h) };
}
