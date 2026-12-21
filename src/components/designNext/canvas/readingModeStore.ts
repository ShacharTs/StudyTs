import { useSyncExternalStore } from 'react';

// Reading mode hides the ribbon and both docks so a page can be read without chrome. It lasts for the session only.
let reading = false;
const listeners = new Set<() => void>();

export const isReadingMode = (): boolean => reading;

export function setReadingMode(value: boolean): void {
  if (reading === value) return;
  reading = value;
  listeners.forEach((listener) => listener());
}

export function subscribeReadingMode(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useReadingMode = (): boolean => useSyncExternalStore(subscribeReadingMode, isReadingMode, () => false);

