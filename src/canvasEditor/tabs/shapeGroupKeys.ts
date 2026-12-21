import type { SceneObject } from '@canvasStore';
import { SCHEMAS } from '../properties/schemas';

/**
 * Schema keys that every selected object supports. A control is enabled only when the
 * whole selection supports its key, so a mixed selection never shows a control that
 * would silently skip some of the objects.
 */
/**
 * True when at least one selected object has an outline, which is what makes the Shape
 * Format tab appear. Text is keyed on `fill` only for its background, so it is keyed on
 * `stroke` to stay out.
 */
export function hasShapeFormatTarget(selectedObjects: SceneObject[]): boolean {
  return selectedObjects.some((o) => (SCHEMAS[o.type] ?? []).some((f) => f.key === 'stroke'));
}

export function supportedKeys(selectedObjects: SceneObject[]): Set<string> {
  const keySets = selectedObjects.map((o) => new Set((SCHEMAS[o.type] ?? []).map((f) => f.key)));
  if (keySets.length === 0) return new Set();
  return new Set([...keySets[0]].filter((key) => keySets.every((set) => set.has(key))));
}
