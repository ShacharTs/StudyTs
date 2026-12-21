import { useEffect, useLayoutEffect } from 'react';
import { create } from 'zustand';
import { useCanvasStore } from '@canvasStore';
import { readPref, writePref } from '@core/shared/prefs';

const GRID_PREFERENCE_KEY = 'canvasEditor.showGrid';
export const GUIDES_PREFERENCE_KEY = 'canvasEditor.showGuides';

/** Storage can be blocked (private mode, disabled site data); the toggle then only lasts for this session. */
export function readViewFlag(key: string, fallback: boolean): boolean {
  const raw = readPref(key);
  return raw === null ? fallback : raw === 'true';
}

export function writeViewFlag(key: string, value: boolean): void {
  writePref(key, String(value));
}

interface GuidesVisibilityState {
  showGuides: boolean;
  toggleGuides(): void;
}

export const useGuidesVisibility = create<GuidesVisibilityState>((set, get) => ({
  showGuides: readViewFlag(GUIDES_PREFERENCE_KEY, true),
  toggleGuides: () => {
    const next = !get().showGuides;
    writeViewFlag(GUIDES_PREFERENCE_KEY, next);
    set({ showGuides: next });
  },
}));

/**
 * Restores the saved grid flag before the first paint, then saves every later change.
 * The canvas store owns the grid state; this only mirrors it to storage.
 */
export function useGridPreferenceSync(): void {
  useLayoutEffect(() => {
    useCanvasStore.setState({ showGrid: readViewFlag(GRID_PREFERENCE_KEY, false) });
  }, []);

  useEffect(
    () =>
      useCanvasStore.subscribe((state, previous) => {
        if (state.showGrid !== previous.showGrid) writeViewFlag(GRID_PREFERENCE_KEY, state.showGrid);
      }),
    []
  );
}
