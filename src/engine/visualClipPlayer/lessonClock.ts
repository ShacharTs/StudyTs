// Lesson clock: the playback time in milliseconds, shared by the editor and the player. Module-level so the value survives a remount.
// The owner of each view drives the frame loop; this module only stores the time and tells subscribers when it moves.
let playbackMs = 0;
const listeners = new Set<() => void>();

export const getPlaybackMs = (): number => playbackMs;

export function setPlaybackMs(ms: number): void {
  if (ms === playbackMs) return;
  playbackMs = ms;
  listeners.forEach((listener) => listener());
}

export function subscribePlaybackMs(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
