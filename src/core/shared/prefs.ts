// The one place the app reads and writes browser preferences. Every call is guarded: blocked storage (private mode, quota)
// only costs the remembered value, never the action. localStorage is the store; when it refuses a write, sessionStorage
// keeps the value for this tab. Keys come from STORAGE_KEYS (prefix keys for per-course values).

function each(action: (storage: Storage) => void): void {
  for (const storage of [globalThis.localStorage, globalThis.sessionStorage]) {
    if (!storage) continue;
    try {
      action(storage);
    } catch { /* storage unavailable (private mode / quota) */ }
  }
}

export function readPref(key: string): string | null {
  for (const storage of [globalThis.localStorage, globalThis.sessionStorage]) {
    if (!storage) continue;
    try {
      const value = storage.getItem(key);
      if (value !== null && value !== '') return value;
    } catch { /* storage unavailable (private mode / quota) */ }
  }
  return null;
}

export function writePref(key: string, value: string): void {
  try {
    globalThis.localStorage.setItem(key, value);
    return;
  } catch { /* localStorage unavailable (private mode / quota): keep it for this tab instead */ }
  try {
    globalThis.sessionStorage?.setItem(key, value);
  } catch { /* no storage at all: the value lives only in memory */ }
}

export function removePref(key: string): void {
  each((storage) => storage.removeItem(key));
}

// A stored JSON value, or the fallback when it is missing or unreadable.
export function readJsonPref<T>(key: string, fallback: T): T {
  const raw = readPref(key);
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJsonPref(key: string, value: unknown): void {
  writePref(key, JSON.stringify(value));
}

// Settings → Reset all: both stores, so a tab-only value cannot come back after the reload.
export function clearAllPrefs(): void {
  each((storage) => storage.clear());
}
