/** Draws a PDF into the page, one canvas per page. pdfjs is loaded on first use, so it costs nothing until a PDF is opened. */

import { loadPdfjs } from '@core/loadPdfjs';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

// Sharp on a high-density screen, without letting a large window make canvases of hundreds of megabytes.
const MAX_DENSITY = 2;
// Pages within this distance of the visible part are drawn ahead of time; pages further away give their pixels back.
const NEAR_MARGIN = '150% 0px';

interface PageSlot {
  number: number;
  canvas: HTMLCanvasElement;
  task: RenderTask | null;
}

// An empty canvas with the page's shape, so the scroll height is right before any page is drawn.
async function placeholder(doc: PDFDocumentProxy, number: number): Promise<PageSlot> {
  const size = (await doc.getPage(number)).getViewport({ scale: 1 });
  const canvas = document.createElement('canvas');
  canvas.width = 0;
  canvas.height = 0;
  canvas.style.inlineSize = '100%';
  canvas.style.aspectRatio = `${size.width} / ${size.height}`;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `${number} / ${doc.numPages}`);
  return { number, canvas, task: null };
}

// Draws one page at the width it is shown. A page that is still drawing, or already drawn, is left alone.
async function drawSlot(doc: PDFDocumentProxy, slot: PageSlot, width: number): Promise<void> {
  if (slot.task || slot.canvas.width > 0) return;
  const page = await doc.getPage(slot.number);
  const density = Math.min(window.devicePixelRatio || 1, MAX_DENSITY);
  const viewport = page.getViewport({ scale: (width / page.getViewport({ scale: 1 }).width) * density });
  slot.canvas.width = Math.floor(viewport.width);
  slot.canvas.height = Math.floor(viewport.height);
  slot.task = page.render({ canvas: slot.canvas, viewport });
  await slot.task.promise.catch(() => { /* cancelled because the page scrolled away */ });
  slot.task = null;
}

// A page far from view stops drawing and drops its pixels; its placeholder keeps the size.
function releaseSlot(slot: PageSlot): void {
  slot.task?.cancel();
  slot.task = null;
  slot.canvas.width = 0;
  slot.canvas.height = 0;
}

// Draws pages as they come near the visible part of `into` and frees the ones that move away.
function watchSlots(doc: PDFDocumentProxy, slots: PageSlot[], into: HTMLElement): IntersectionObserver {
  const byCanvas = new Map(slots.map((slot) => [slot.canvas as Element, slot]));
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const slot = byCanvas.get(entry.target);
      if (!slot) continue;
      if (entry.isIntersecting) void drawSlot(doc, slot, into.clientWidth || 800);
      else releaseSlot(slot);
    }
  }, { root: into, rootMargin: NEAR_MARGIN });
  for (const slot of slots) observer.observe(slot.canvas);
  return observer;
}

/** Lays out every page of the PDF and draws only the ones near the visible part. Stays live until `signal` aborts. */
export async function drawPdf(url: string, into: HTMLElement, signal: AbortSignal): Promise<number> {
  const pdfjs = await loadPdfjs();

  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`The PDF could not be loaded (${response.status})`);
  const loading = pdfjs.getDocument({ data: new Uint8Array(await response.arrayBuffer()) });
  try {
    const doc = await loading.promise;
    const slots: PageSlot[] = [];
    for (let number = 1; number <= doc.numPages && !signal.aborted; number += 1) slots.push(await placeholder(doc, number));
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    into.append(...slots.map((slot) => slot.canvas));
    const observer = watchSlots(doc, slots, into);
    signal.addEventListener('abort', () => {
      observer.disconnect();
      slots.forEach(releaseSlot);
      void loading.destroy();
    }, { once: true });
    return doc.numPages;
  } catch (error) {
    await loading.destroy();
    throw error;
  }
}
