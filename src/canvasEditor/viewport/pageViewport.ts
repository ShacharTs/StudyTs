import { useCanvasStore, pageSizeMm, PX_PER_MM, type Page } from '@canvasStore';
import { subscribeReadingMode } from '../../components/designNext/canvas/readingModeStore';

export function clampPageIndex(index: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(Math.max(index, 0), total - 1);
}

export const WORLD_PAD_MM = 24;
const WORLD_GAP_MM = 12;

let viewportEl: HTMLElement | null = null;

export function registerViewportEl(el: HTMLElement | null): void {
  viewportEl = el;
}

export function pageTopMm(pages: Page[], index: number): number {
  let topMm = WORLD_PAD_MM;
  for (let i = 0; i < index; i++) {
    topMm += pageSizeMm(pages[i].orientation, pages[i].paperSize).h + WORLD_GAP_MM;
  }
  return topMm;
}

export function centerPage(pages: Page[], index: number): void {
  if (!viewportEl) return;
  const page = pages[index];
  if (!page) return;
  const topMm = pageTopMm(pages, index);
  const size = pageSizeMm(page.orientation, page.paperSize);
  const cw = viewportEl.clientWidth;
  const half = (WORLD_PAD_MM + size.w / 2) * PX_PER_MM;
  useCanvasStore.getState().setViewport({
    zoom: 1,
    panX: cw / 2 - half,
    panY: 24 - topMm * PX_PER_MM,
  });
}

/** Zoom that shows the whole page width (never above 100%) and the pan that centres it, top 24px below the edge. */
export function fitPageView(
  pages: Page[],
  index: number,
  viewportWidthPx: number
): { zoom: number; panX: number; panY: number } | null {
  const page = pages[index];
  if (!page || viewportWidthPx <= 0) return null;
  const size = pageSizeMm(page.orientation, page.paperSize);
  const pagePx = size.w * PX_PER_MM;
  const zoom = Math.min(1, Math.max(0.25, viewportWidthPx / (pagePx + 2 * WORLD_PAD_MM * PX_PER_MM)));
  const panX = viewportWidthPx / 2 - (WORLD_PAD_MM * PX_PER_MM + pagePx / 2) * zoom;
  const panY = 24 - pageTopMm(pages, index) * PX_PER_MM * zoom;
  return { zoom, panX, panY };
}

// Set only by real user pan or zoom. Comparing the viewport values instead misfired, because any
// later setViewport call looked like a user move and the page never re-centred again.
let userMovedView = false;

export function markViewMovedByUser(): void {
  userMovedView = true;
}

function applyFit(widthPx: number): void {
  const s = useCanvasStore.getState();
  const index = Math.max(0, s.doc.pages.findIndex((p) => p.id === s.currentPageId));
  const next = fitPageView(s.doc.pages, index, widthPx);
  if (next) s.setViewport(next);
}

/** Fit-to-width control: clears the user-moved flag and re-centres the current page now. */
export function refitCurrentPage(): void {
  if (!viewportEl) return;
  userMovedView = false;
  applyFit(viewportEl.clientWidth);
}

/** Fits and centres the current page now, and again on width changes, reading-mode toggles and page changes until the user pans or zooms. */
export function watchFitPage(el: HTMLElement): () => void {
  // A fresh mount is an automatic fit, even if the previous mount was moved by the user.
  userMovedView = false;
  const apply = () => {
    if (!userMovedView) applyFit(el.clientWidth);
  };

  // Docks mount a frame after the mode change, so the width is only final after the next frame.
  let frame = 0;
  const refitAfterLayout = () => {
    userMovedView = false;
    apply();
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(apply);
  };

  apply();
  const observer = new ResizeObserver(apply);
  observer.observe(el);
  const unsubscribeReading = subscribeReadingMode(refitAfterLayout);
  let pageId = useCanvasStore.getState().currentPageId;
  const unsubscribeStore = useCanvasStore.subscribe((s) => {
    if (s.currentPageId === pageId) return;
    pageId = s.currentPageId;
    refitAfterLayout();
  });
  return () => {
    observer.disconnect();
    unsubscribeReading();
    unsubscribeStore();
    cancelAnimationFrame(frame);
  };
}

export function screenToPageMm(
  pageId: string,
  pages: Page[],
  clientX: number,
  clientY: number
): { x: number; y: number } | null {
  if (!viewportEl) return null;
  const index = pages.findIndex((p) => p.id === pageId);
  if (index === -1) return null;
  const rect = viewportEl.getBoundingClientRect();
  const localX = clientX - rect.left;
  const localY = clientY - rect.top;
  const { zoom, panX, panY } = useCanvasStore.getState().viewport;
  const worldPx = { x: (localX - panX) / zoom, y: (localY - panY) / zoom };
  const topMm = pageTopMm(pages, index);
  return {
    x: worldPx.x / PX_PER_MM - WORLD_PAD_MM,
    y: worldPx.y / PX_PER_MM - topMm,
  };
}

/** The page containing a point given in world millimetres (pages are stacked, left-aligned at WORLD_PAD_MM). */
export function pageIdAtWorldMm(pages: Page[], xMm: number, yMm: number): string | null {
  let top = WORLD_PAD_MM;
  for (const page of pages) {
    const size = pageSizeMm(page.orientation, page.paperSize);
    const inX = xMm >= WORLD_PAD_MM && xMm <= WORLD_PAD_MM + size.w;
    if (inX && yMm >= top && yMm <= top + size.h) return page.id;
    top += size.h + WORLD_GAP_MM;
  }
  return null;
}

/** The page under a screen point, or null over the gaps between pages and outside the viewport. */
export function pageIdAtClientPoint(pages: Page[], clientX: number, clientY: number): string | null {
  if (!viewportEl) return null;
  const rect = viewportEl.getBoundingClientRect();
  const { zoom, panX, panY } = useCanvasStore.getState().viewport;
  const xMm = (clientX - rect.left - panX) / zoom / PX_PER_MM;
  const yMm = (clientY - rect.top - panY) / zoom / PX_PER_MM;
  return pageIdAtWorldMm(pages, xMm, yMm);
}
