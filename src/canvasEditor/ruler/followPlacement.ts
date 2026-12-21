// Keeps the ruler on the paper without measuring every frame while nothing moves. A change (pan, zoom,
// resize, scroll, a finished transition) starts a short frame loop that stops once the page has been still
// for a few frames, so an idle canvas costs no CPU.

/** Frames the page must stay put before the loop stops. Covers CSS transitions that end a little late. */
export const STILL_FRAMES_TO_STOP = 12;

interface FollowOptions {
  /** Reads the current placement; returns true when it changed since the last read. */
  measure(): boolean;
  /** Elements whose size changes move the page (the ruler row, the page, the stage around it). */
  observe: Element[];
  /** Subscribes to state that moves the page (store pan/zoom); returns its unsubscribe. */
  subscribe(onChange: () => void): () => void;
}

export function followPlacement({ measure, observe, subscribe }: FollowOptions): () => void {
  let frame = 0;
  let still = 0;
  const tick = () => {
    still = measure() ? 0 : still + 1;
    frame = still >= STILL_FRAMES_TO_STOP ? 0 : requestAnimationFrame(tick);
  };
  const wake = () => {
    still = 0;
    if (!frame) frame = requestAnimationFrame(tick);
  };

  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(wake);
  observe.forEach((el) => resize?.observe(el));
  const unsubscribe = subscribe(wake);
  const docEvents = ['scroll', 'transitionend', 'animationend'] as const;
  window.addEventListener('resize', wake);
  docEvents.forEach((name) => document.addEventListener(name, wake, true));
  measure();
  wake();

  return () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    resize?.disconnect();
    unsubscribe();
    window.removeEventListener('resize', wake);
    docEvents.forEach((name) => document.removeEventListener(name, wake, true));
  };
}
