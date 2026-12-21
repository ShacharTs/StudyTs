import { getPlaybackMs, setPlaybackMs } from './lessonClock';

// The one place that schedules animation frames for playback. The Studio and the lesson player both start it while
// they are playing, so there is never more than one loop moving the lesson clock.
export interface FrameScheduler {
  request: (callback: (now: number) => void) => number;
  cancel: (handle: number) => void;
  now: () => number;
}

// The browser functions are looked up at call time, so a test can replace them.
const browserScheduler: FrameScheduler = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => cancelAnimationFrame(handle),
  now: () => performance.now(),
};

export interface PlaybackOptions {
  lengthMs: number;
  loop: boolean;
  /** Called once when playback reaches the end and does not loop. */
  onEnd: () => void;
  scheduler?: FrameScheduler;
}

// Advances the lesson clock by the real time between frames, so a slow frame does not slow the lesson down.
// A frame is never clamped: a hidden tab or a long task simply moves the clock by the time that passed.
// A seek while playing works because every frame reads the clock instead of keeping its own copy. Returns stop.
export function startPlayback({ lengthMs, loop, onEnd, scheduler = browserScheduler }: PlaybackOptions): () => void {
  if (lengthMs <= 0) {
    onEnd();
    return () => {};
  }
  let handle = 0;
  let stopped = false;
  let last = scheduler.now();
  const tick = (now: number): void => {
    if (stopped) return;
    const next = getPlaybackMs() + (now - last);
    last = now;
    if (next < lengthMs) {
      setPlaybackMs(next);
    } else if (loop) {
      setPlaybackMs(0);
    } else {
      setPlaybackMs(lengthMs);
      stopped = true;
      onEnd();
      return;
    }
    handle = scheduler.request(tick);
  };
  handle = scheduler.request(tick);
  return () => {
    stopped = true;
    scheduler.cancel(handle);
  };
}
