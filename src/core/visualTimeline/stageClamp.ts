import type { Point } from '../geometry/geometryPrimitives';
import { clampBox } from '../visualBuilder/builderGeometry';

export interface Size {
  w: number;
  h: number;
}

// Keeps the whole box on the stage (see clampBox): a dragged object must never end up past an edge, where it cannot be
// seen or grabbed. Takes the top-left corner so callers with a real box need not rebuild it.
export function clampToStage(position: Point, box: Size, stage: Size): Point {
  const kept = clampBox({ ...position, ...box }, stage);
  return { x: kept.x, y: kept.y };
}
