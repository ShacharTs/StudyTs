import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { loadPdfjs } from '@core/loadPdfjs';
import type { ExportFile } from '@canvasEditor/pdfExport/exportPlan';
import { readPptx } from '../shell/pptx/pptxRead';
import { SlideView } from '../shell/pptx/SlideView';
import type { Slide } from '../shell/pptx/pptxTypes';

// A4 portrait, the sheet the course PDF is printed on. 96 CSS pixels per inch.
const SHEET_WIDTH_MM = 210;
const SHEET_HEIGHT_MM = 297;
const SHEET_WIDTH_PX = (SHEET_WIDTH_MM / 25.4) * 96;
const PDF_RENDER_SCALE = 2;
const JPEG_QUALITY = 0.92;

function sheet(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'canvasPrintPage';
  el.style.cssText = `width:${SHEET_WIDTH_MM}mm;height:${SHEET_HEIGHT_MM}mm;display:flex;align-items:center;justify-content:center;background:#fff;overflow:hidden;`;
  return el;
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

async function pdfPages(file: ExportFile): Promise<HTMLElement[]> {
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({ data: await fetchBytes(file.filePath) }).promise;
  const pages: HTMLElement[] = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: PDF_RENDER_SCALE });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const img = document.createElement('img');
    img.src = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    img.style.cssText = 'max-width:100%;max-height:100%;object-fit:contain;';
    const el = sheet();
    el.append(img);
    pages.push(el);
  }
  return pages;
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function pptxPages(file: ExportFile): Promise<HTMLElement[]> {
  const slides: Slide[] = readPptx(await fetchBytes(file.filePath), []);
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:-100000px;top:0;pointer-events:none;';
  document.body.append(host);
  const root = createRoot(host);
  try {
    root.render(createElement('div', null, ...slides.map((slide) => {
      const scale = SHEET_WIDTH_PX / slide.width;
      return createElement('div', { key: slide.number, 'data-slide': slide.number, style: { width: SHEET_WIDTH_PX, height: slide.height * scale, overflow: 'hidden', position: 'relative' } },
        createElement('div', { style: { transform: `scale(${scale})`, transformOrigin: 'top left', width: slide.width, height: slide.height } }, createElement(SlideView, { slide })));
    })));
    await nextFrame();
    await nextFrame();
    await document.fonts?.ready;
    return [...host.querySelectorAll<HTMLElement>('[data-slide]')].map((slideEl) => {
      const el = sheet();
      el.append(slideEl.cloneNode(true));
      return el;
    });
  } finally {
    root.unmount();
    host.remove();
  }
}

/** Pages for the PDF and PowerPoint files of a lesson; a file that cannot be read is skipped. */
export async function renderAttachmentPages(files: ExportFile[]): Promise<HTMLElement[]> {
  const pages: HTMLElement[] = [];
  for (const file of files) {
    try {
      pages.push(...(file.type === 'pdf' ? await pdfPages(file) : await pptxPages(file)));
    } catch {
      // The rest of the course still exports.
    }
  }
  if (pages.length === 0) throw new Error('No readable pages');
  return pages;
}
