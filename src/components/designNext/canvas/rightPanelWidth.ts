import type { RightPanelId } from './rightDockStore';
import { readPref, writePref } from '@core/shared/prefs';
import { STORAGE_KEYS } from '@core/shared/storageKeys';

interface PanelWidthRule {
  min: number;
  max: number;
  width: (windowWidth: number) => number;
}

const INSPECTOR_WIDTH: PanelWidthRule = { min: 260, max: 360, width: (windowWidth) => windowWidth * 0.15 };

/** One entry per right-column panel. A new panel adds its rule here and nothing else. */
export const RIGHT_PANEL_WIDTH: Record<RightPanelId, PanelWidthRule> = {
  // Properties, Layers and Pages are tabs of one Inspector column (Figma B, 280px), so they share one width:
  // switching tabs never resizes the stage, and the three tab labels always fit.
  layers: INSPECTOR_WIDTH,
  pages: INSPECTOR_WIDTH,
  properties: INSPECTOR_WIDTH,
  // Same slot as Layers and Pages: the AI panel must not reserve a wider column than the other dock panels.
  // The chat needs room to read; it is wider than the lists, and the stage gives up that space.
  ai: { min: 300, max: 360, width: () => 320 },
};

function panelWidth(id: RightPanelId, windowWidth: number): number {
  const rule = RIGHT_PANEL_WIDTH[id];
  return Math.min(rule.max, Math.max(rule.min, Math.round(rule.width(windowWidth))));
}

/** The column is as wide as its widest active panel, so narrower panels fill it with no gap. */
export function columnWidth(active: RightPanelId[], windowWidth: number): number {
  if (active.length === 0) return 0;
  return Math.max(...active.map((id) => panelWidth(id, windowWidth)));
}

/** The min and max of the widest active panel: the range a dragged column width is held to. */
export function columnBounds(active: RightPanelId[], windowWidth: number): { min: number; max: number } {
  const widest = active.reduce((best, id) => (panelWidth(id, windowWidth) > panelWidth(best, windowWidth) ? id : best));
  return { min: RIGHT_PANEL_WIDTH[widest].min, max: RIGHT_PANEL_WIDTH[widest].max };
}

export function clampColumnWidth(width: number, active: RightPanelId[], windowWidth: number): number {
  const { min, max } = columnBounds(active, windowWidth);
  return Math.min(max, Math.max(min, width));
}

/** Column width from the pointer, measured from the column's outer edge: the inline-end edge in LTR, the start edge in RTL. */
export function widthFromPointer(rect: { left: number; right: number }, pointerX: number, rtl: boolean): number {
  return rtl ? pointerX - rect.left : rect.right - pointerX;
}

// Per-device memory of the width the user dragged to; absent until the first drag.
export function readColumnWidth(): number | null {
  const n = Number(readPref(STORAGE_KEYS.canvasRightColumnWidth));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function writeColumnWidth(width: number): void {
  writePref(STORAGE_KEYS.canvasRightColumnWidth, String(Math.round(width)));
}
