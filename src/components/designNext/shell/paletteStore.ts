import { useSyncExternalStore } from 'react';

// A tiny store so the top bar button, the keyboard shortcut and the dialog agree without prop drilling.
let open = false;
const listeners = new Set<() => void>();

function set(value: boolean): void {
  if (open === value) return;
  open = value;
  listeners.forEach((listener) => listener());
}

export const isPaletteOpen = (): boolean => open;
export const openPalette = (): void => set(true);
export const closePalette = (): void => set(false);
export const togglePalette = (): void => set(!open);

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const usePaletteOpen = (): boolean => useSyncExternalStore(subscribe, isPaletteOpen, () => false);
