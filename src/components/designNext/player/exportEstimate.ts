const MIN_SHARE = 0.05;

/** Pure. Seconds left from the pace so far, or null while too little is done to tell. */
export function estimateSecondsLeft(done: number, total: number, elapsedMs: number): number | null {
  if (total <= 0 || done / total < MIN_SHARE || elapsedMs <= 0) return null;
  const msPerFrame = elapsedMs / done;
  return Math.max(0, Math.ceil((msPerFrame * (total - done)) / 1000));
}
