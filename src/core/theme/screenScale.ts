// The viewport the layout is designed at (a maximized browser on a 24" 1080p monitor); every size is a ratio of it, so no monitor is special-cased.
const DESIGN_VIEWPORT = { width: 1920, height: 950 } as const;
const MIN_SCALE = 0.6;
const MAX_SCALE = 1.6;
const STEP = 0.05;
const MAX_ZOOM = 2.5;

export function screenScaleFor(width: number, height: number): number {
  const raw = Math.min(width / DESIGN_VIEWPORT.width, height / DESIGN_VIEWPORT.height);
  const stepped = Math.round(raw / STEP) * STEP;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, Number(stepped.toFixed(2))));
}

// The whole interface is zoomed (fonts, icons, spacing), not only control heights.
// Desktop: Electron's page zoom, like Ctrl + in a browser, so pointer maths and popovers stay exact.
// Browser: CSS zoom on <html> with the viewport units compensated (see applyBrowserZoom).
let userFactor = 1;
let appliedZoom = 1;

function desktopZoom(win: Window): StudytsDesktop['zoom'] | undefined {
  return win.studytsDesktop?.zoom;
}

// Size of the window in CSS pixels at zoom 1, so the screen part of the zoom never feeds on itself.
function unzoomedViewport(win: Window): { width: number; height: number } {
  return { width: win.innerWidth * appliedZoom, height: win.innerHeight * appliedZoom };
}

export function interfaceZoomFor(width: number, height: number, factor: number): number {
  return Math.min(MAX_ZOOM, Number((screenScaleFor(width, height) * factor).toFixed(2)));
}

// In a plain browser (npm start / npm run dev) there is no page-zoom bridge, so the choice is applied as CSS zoom on the
// root. Viewport-sized boxes divide by --ui-zoom so the window is still filled exactly.
function applyBrowserZoom(win: Window): void {
  const root = win.document.documentElement;
  if (userFactor === 1) {
    root.style.removeProperty('zoom');
    root.style.removeProperty('--ui-zoom');
    return;
  }
  root.style.setProperty('zoom', String(userFactor));
  root.style.setProperty('--ui-zoom', String(userFactor));
}

function applyZoom(win: Window): void {
  const desktop = desktopZoom(win);
  if (!desktop) {
    applyBrowserZoom(win);
    return;
  }
  const { width, height } = unzoomedViewport(win);
  const zoom = interfaceZoomFor(width, height, userFactor);
  if (zoom === appliedZoom && win.document.documentElement.dataset.uiZoom) return;
  appliedZoom = zoom;
  const root = win.document.documentElement;
  root.dataset.uiZoom = String(zoom);
  desktop.set(zoom);
}

// The Settings "UI scale" choice multiplies the size picked for the screen.
export function setUserScale(factor: number, win: Window = window): void {
  userFactor = factor;
  applyZoom(win);
}

// Keeps the zoom right for the monitor the window is on (size or pixel density can change when it moves).
export function installScreenScale(win: Window = window): () => void {
  appliedZoom = desktopZoom(win)?.get() ?? 1;
  delete win.document.documentElement.dataset.uiZoom;
  const apply = () => applyZoom(win);
  apply();
  win.addEventListener('resize', apply);
  const stopDensity = watchPixelDensity(win, apply);
  return () => {
    win.removeEventListener('resize', apply);
    stopDensity();
  };
}

// A density change fires no resize, so it is watched too.
function watchPixelDensity(win: Window, onChange: () => void): () => void {
  if (!win.matchMedia) return () => undefined;
  let query = win.matchMedia(`(resolution: ${win.devicePixelRatio}dppx)`);
  const handler = () => {
    onChange();
    query.removeEventListener('change', handler);
    query = win.matchMedia(`(resolution: ${win.devicePixelRatio}dppx)`);
    query.addEventListener('change', handler);
  };
  query.addEventListener('change', handler);
  return () => query.removeEventListener('change', handler);
}
