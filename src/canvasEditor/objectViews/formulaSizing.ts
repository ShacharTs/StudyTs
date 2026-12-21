import { pxToMm } from '@canvasStore';

// Breathing room between the rendered math and the drawn box, per side. Keeps the outermost glyph
// from touching the selection outline without leaving the empty slab the old fixed box had.
const FORMULA_PADDING_MM = 1;
const MIN_FORMULA_MM = 3;
const SIZE_EPSILON_MM = 0.5;

export interface FormulaBox {
  w: number;
  h: number;
}

/**
 * The box (mm) that shrink-wraps the measured KaTeX output. Measured px are un-zoomed layout
 * pixels (offsetWidth ignores CSS transforms), so no zoom factor is applied here.
 */
export function formulaBoxFor(contentPx: FormulaBox): FormulaBox | null {
  // A zero measurement means no layout (a test DOM or a hidden element); fitting it would clamp to the minimum.
  if (contentPx.w <= 0 || contentPx.h <= 0) return null;
  const pad = FORMULA_PADDING_MM * 2;
  const roundUpToHalf = (mm: number) => Math.ceil(mm * 2) / 2;
  return {
    w: Math.max(MIN_FORMULA_MM, roundUpToHalf(pxToMm(contentPx.w) + pad)),
    h: Math.max(MIN_FORMULA_MM, roundUpToHalf(pxToMm(contentPx.h) + pad)),
  };
}

/** The fitted box when the current one differs, or null so an already-fitted object is never patched again. */
export function formulaBoxPatch(current: FormulaBox, contentPx: FormulaBox): FormulaBox | null {
  const next = formulaBoxFor(contentPx);
  if (!next) return null;
  const same =
    Math.abs(next.w - current.w) <= SIZE_EPSILON_MM && Math.abs(next.h - current.h) <= SIZE_EPSILON_MM;
  return same ? null : next;
}
