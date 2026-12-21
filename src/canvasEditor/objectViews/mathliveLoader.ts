import { useEffect, useState } from 'react';
import { areaLog } from '../../core/logger';

const canvasLog = areaLog('canvas');

// Mathlive (the formula editor, ~800 kB) is loaded only when a formula is edited, or in idle time after a
// lecture opens, so opening a lecture does not parse it. Importing it defines the <math-field> element.
let pending: Promise<void> | null = null;
let ready = false;

export function loadMathlive(): Promise<void> {
  pending ??= import('mathlive').then(
    ({ MathfieldElement }) => {
      // Mathlive fetches its key sounds from ./sounds next to its own chunk, which the build does not ship
      // (every stray key was a 404). The editor stays silent instead.
      MathfieldElement.soundsDirectory = null;
      ready = true;
    },
    (error: unknown) => {
      // A failed chunk load may succeed later (dev server restart), so the next call tries again.
      pending = null;
      throw error;
    },
  );
  return pending;
}

// True once <math-field> is defined. Starts the load when `needed` turns true.
export function useMathlive(needed: boolean): boolean {
  const [loaded, setLoaded] = useState(ready);
  useEffect(() => {
    if (!needed || loaded) return;
    let live = true;
    loadMathlive().then(
      () => live && setLoaded(true),
      (error: unknown) => canvasLog.error('[canvas] could not load the formula editor', undefined, error),
    );
    return () => {
      live = false;
    };
  }, [needed, loaded]);
  return loaded;
}

const IDLE_DELAY_MS = 1500;

// Loads mathlive once the editor is idle, so the first formula edit opens at once. Returns a cancel.
export function preloadMathliveWhenIdle(): () => void {
  if (ready) return () => {};
  let idleId: number | null = null;
  const timer = window.setTimeout(() => {
    const start = () => void loadMathlive().catch(() => {});
    if (typeof window.requestIdleCallback === 'function') idleId = window.requestIdleCallback(start, { timeout: 5000 });
    else start();
  }, IDLE_DELAY_MS);
  return () => {
    window.clearTimeout(timer);
    if (idleId !== null) window.cancelIdleCallback(idleId);
  };
}
