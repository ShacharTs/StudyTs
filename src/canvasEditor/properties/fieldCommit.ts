import { patchObject, setProp, createObject, type SceneObject } from '@canvasStore';
import { val as textOf } from '../../i18n/localizedValue';
import type { FieldSpec } from './schemas';

export function readValue(obj: SceneObject, f: FieldSpec): unknown {
  if (f.core) return (obj as unknown as Record<string, unknown>)[f.key];
  return obj.props[f.key];
}

// Typing a width or height into a text box's or table's fields takes it off auto-fit, so the number sticks.
function takesOverTextSize(obj: SceneObject, f: FieldSpec): boolean {
  return (obj.type === 'text' || obj.type === 'table') && (f.key === 'w' || f.key === 'h');
}

// Undo history is written outside React, so the label uses the default language rather than the live one.
export function writeValue(obj: SceneObject, f: FieldSpec, value: unknown): void {
  const undoLabel = `Edit ${textOf({ key: f.label })}`;
  if (f.core && takesOverTextSize(obj, f)) {
    patchObject(obj.id, { [f.key]: value, props: { ...obj.props, autoFit: false } }, undoLabel);
  } else if (f.core) {
    patchObject(obj.id, { [f.key]: value }, undoLabel);
  } else {
    setProp(obj.id, f.key, value, undoLabel);
  }
}

export function fieldDefault(f: FieldSpec): unknown {
  switch (f.kind) {
    case 'number':
      return f.default ?? 0;
    case 'select':
      return f.default ?? '';
    case 'color':
      return f.default;
    case 'checkbox':
      return f.default ?? false;
    default:
      return '';
  }
}

export function clampToField(n: number, min?: number, max?: number): number {
  return Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));
}

/** The value a fresh object of this type starts with, used by Reset and double-click reset. */
export function initialValue(obj: SceneObject, f: FieldSpec): unknown {
  const fresh = createObject(obj.type);
  if (f.core) return (fresh as unknown as Record<string, unknown>)[f.key] ?? fieldDefault(f);
  return fresh.props[f.key] ?? fieldDefault(f);
}

// Scrubbing is in millimetres per pixel; Shift switches to coarse steps so long moves stay short.
const MM_PER_PX = 0.1;
const MM_PER_PX_COARSE = 1;

export function scrubbedValue(start: number, dxPx: number, coarse: boolean, min?: number, max?: number): number {
  const raw = start + dxPx * (coarse ? MM_PER_PX_COARSE : MM_PER_PX);
  // Two decimals hide float drift from repeated 0.1 steps without limiting real values.
  return Math.round(clampToField(raw, min, max) * 100) / 100;
}
