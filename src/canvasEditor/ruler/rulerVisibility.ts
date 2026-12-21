import { create } from 'zustand';
import { STORAGE_KEYS } from '@core/shared/storageKeys';
import { readPref, writePref } from '@core/shared/prefs';

/** On, as in Figma 05 Canvas, unless the user turned it off on this device (More > Show ruler). */
export function readRulerPreference(): boolean {
  return readPref(STORAGE_KEYS.canvasRulerVisible) !== 'false';
}

interface RulerVisibilityState {
  visible: boolean;
  toggle(): void;
}

export const useRulerVisibility = create<RulerVisibilityState>((set, get) => ({
  visible: readRulerPreference(),
  toggle: () => {
    const next = !get().visible;
    writePref(STORAGE_KEYS.canvasRulerVisible, String(next));
    set({ visible: next });
  },
}));
