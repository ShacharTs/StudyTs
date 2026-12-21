import { useSyncExternalStore } from 'react';

// KaTeX (~270 KB + CSS) loads on first use, not at startup: plain views render the TeX source until it arrives.
type Katex = typeof import('katex').default;

let katexModule: Katex | null = null;
let pending: Promise<Katex> | null = null;
const listeners = new Set<() => void>();

export function getKatex(): Katex | null {
  return katexModule;
}

/** Registers an already imported KaTeX (chunks that import it statically, test setup). */
export function registerKatex(katex: Katex): void {
  if (katexModule) return;
  katexModule = katex;
  listeners.forEach((notify) => notify());
}

export function loadKatex(): Promise<Katex> {
  if (katexModule) return Promise.resolve(katexModule);
  pending ??= Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(([mod]) => {
    registerKatex(mod.default);
    return mod.default;
  });
  return pending;
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

/** KaTeX once loaded (null before); starts the load when `needed`, re-renders when it arrives. */
export function useKatex(needed: boolean): Katex | null {
  const katex = useSyncExternalStore(subscribe, getKatex, getKatex);
  if (needed && !katex) void loadKatex();
  return katex;
}
