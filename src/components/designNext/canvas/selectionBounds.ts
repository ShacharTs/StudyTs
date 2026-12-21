import type { SceneObject } from '@canvasStore';

export interface SelectionBounds {
  count: number;
  /** Millimetres: the document is laid out in mm. Rotation is ignored, as in the properties panel. */
  w: number;
  h: number;
}

type Box = Pick<SceneObject, 'x' | 'y' | 'w' | 'h'>;

/** Pure. The box around the selected objects, or null when nothing selected still exists. */
export function selectionBounds(objects: Record<string, Box>, ids: string[]): SelectionBounds | null {
  const boxes = ids.map((id) => objects[id]).filter((box): box is Box => Boolean(box));
  if (boxes.length === 0) return null;
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.w));
  const bottom = Math.max(...boxes.map((b) => b.y + b.h));
  return { count: boxes.length, w: right - left, h: bottom - top };
}

/** One decimal at most, and no ".0": 148 stays 148, 52.46 becomes 52.5. */
export function formatMm(value: number): string {
  return String(Math.round(value * 10) / 10);
}
