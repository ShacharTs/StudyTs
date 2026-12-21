/**
 * Draws a live stage SVG onto a canvas. An SVG drawn as an Image cannot read the page's CSS variables,
 * so they are inlined as concrete colours first.
 */

import { flattenForeignObjects, type CachedForeignObject } from './flattenForeignObjects';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const SVG_MIME = 'image/svg+xml';
const STAGE_EXPORT_CSS = '[data-visual-id], [data-element-id] { transform-box: fill-box; transform-origin: center; }';

export interface RasterizeTimings {
  flattenMs: number;
  decodeMs: number;
}

interface StageRasterCache {
  foreignObjects: Map<Element, CachedForeignObject>;
  rootVars: Map<string, string>;
  lastMarkup: string;
  lastWidth: number;
  lastHeight: number;
  lastBackground: string;
}

const stageCaches = new WeakMap<CanvasRenderingContext2D, StageRasterCache>();

function cacheFor(ctx: CanvasRenderingContext2D): StageRasterCache {
  let cache = stageCaches.get(ctx);
  if (!cache) {
    cache = {
      foreignObjects: new Map(),
      rootVars: new Map(),
      lastMarkup: '',
      lastWidth: 0,
      lastHeight: 0,
      lastBackground: '',
    };
    stageCaches.set(ctx, cache);
  }
  return cache;
}

function findClosingParen(markup: string, openEnd: number): number {
  let depth = 1;
  let cursor = openEnd;
  while (cursor < markup.length && depth > 0) {
    if (markup[cursor] === '(') depth += 1;
    else if (markup[cursor] === ')') depth -= 1;
    cursor += 1;
  }
  return depth === 0 ? cursor : -1;
}

/** Replaces each var(--name[, fallback]) with the looked-up value, else its fallback, else nothing. */
export function resolveCssVars(markup: string, lookup: (name: string) => string | undefined): string {
  let out = '';
  let index = 0;
  while (index < markup.length) {
    const start = markup.indexOf('var(', index);
    if (start === -1) return out + markup.slice(index);
    const end = findClosingParen(markup, start + 4);
    if (end === -1) return out + markup.slice(index);
    out += markup.slice(index, start);
    const inner = markup.slice(start + 4, end - 1);
    const comma = inner.indexOf(',');
    const name = (comma === -1 ? inner : inner.slice(0, comma)).trim();
    const fallback = comma === -1 ? undefined : resolveCssVars(inner.slice(comma + 1).trim(), lookup);
    out += /^--[\w-]+$/.test(name) ? (lookup(name) || fallback || '') : markup.slice(start, end);
    index = end;
  }
  return out;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The stage could not be rendered to an image'));
    image.src = url;
  });
}

// Wraps drawable stage content in a group clipped to the viewBox rect, keeping <defs> and <style> at root level.
function clipToViewBox(clone: SVGSVGElement, viewBox: string): void {
  const [x, y, w, h] = viewBox.trim().split(/\s+/).map(Number);
  // A guessed clip would silently crop the frame wrong, so a missing viewBox stops the export instead.
  if (![x, y, w, h].every(Number.isFinite) || !(w > 0) || !(h > 0)) {
    throw new Error('The lesson stage has no usable viewBox for video export.');
  }
  const clipId = 'stage-viewbox-clip';
  const defs = document.createElementNS(SVG_NAMESPACE, 'defs');
  const clipPath = document.createElementNS(SVG_NAMESPACE, 'clipPath');
  clipPath.setAttribute('id', clipId);
  const clipRect = document.createElementNS(SVG_NAMESPACE, 'rect');
  clipRect.setAttribute('x', String(x));
  clipRect.setAttribute('y', String(y));
  clipRect.setAttribute('width', String(w));
  clipRect.setAttribute('height', String(h));
  clipPath.appendChild(clipRect);
  defs.appendChild(clipPath);

  const nonDrawable: ChildNode[] = [];
  const drawable: ChildNode[] = [];
  for (const child of Array.from(clone.childNodes)) {
    const tag = child.nodeType === 1 ? (child as Element).localName : '';
    if (tag === 'defs' || tag === 'style') nonDrawable.push(child);
    else drawable.push(child);
  }
  const content = document.createElementNS(SVG_NAMESPACE, 'g');
  content.setAttribute('clip-path', `url(#${clipId})`);
  content.append(...drawable);
  clone.replaceChildren(...nonDrawable, defs, content);
}

/**
 * Sizes a copy of the stage to the target canvas and lets the SVG's own preserveAspectRatio letterbox it,
 * so the export matches the on-screen framing without knowing the spec's aspect ratio here.
 */
export function serializeStage(
  svg: SVGSVGElement,
  width: number,
  height: number,
  lookupVar: (name: string) => string,
  foreignObjectCache?: Map<Element, CachedForeignObject>,
): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', SVG_NAMESPACE);
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  if (!clone.style.color) {
    const computedColor = svg.ownerDocument?.defaultView?.getComputedStyle(svg).color || lookupVar('--color-ink');
    if (computedColor) clone.style.color = computedColor;
  }
  const styleEl = document.createElementNS(SVG_NAMESPACE, 'style');
  styleEl.textContent = STAGE_EXPORT_CSS;
  clone.prepend(styleEl);
  // Chrome refuses VideoFrames from a canvas that drew a foreignObject, so those are redrawn as plain SVG.
  flattenForeignObjects(svg, clone, foreignObjectCache);
  clipToViewBox(clone, svg.getAttribute('viewBox') ?? '');
  return resolveCssVars(new XMLSerializer().serializeToString(clone), lookupVar);
}

export async function rasterizeSvgToCanvas(
  svg: SVGSVGElement,
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  background: string,
  timings?: RasterizeTimings,
): Promise<void> {
  const cache = cacheFor(ctx);
  const rootStyles = getComputedStyle(document.documentElement);
  const lookupVar = (name: string) => {
    let value = cache.rootVars.get(name);
    if (value === undefined) {
      value = rootStyles.getPropertyValue(name).trim();
      cache.rootVars.set(name, value);
    }
    return value;
  };
  const flattenStart = performance.now();
  const markup = serializeStage(svg, width, height, lookupVar, cache.foreignObjects);
  if (timings) timings.flattenMs += performance.now() - flattenStart;
  if (markup === cache.lastMarkup && width === cache.lastWidth && height === cache.lastHeight && background === cache.lastBackground) {
    return;
  }
  const decodeStart = performance.now();
  // A blob URL keeps the image untainted, so the canvas can later be read as video frames.
  const url = URL.createObjectURL(new Blob([markup], { type: SVG_MIME }));
  try {
    const image = await loadImage(url);
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
    cache.lastMarkup = markup;
    cache.lastWidth = width;
    cache.lastHeight = height;
    cache.lastBackground = background;
  } finally {
    URL.revokeObjectURL(url);
    if (timings) timings.decodeMs += performance.now() - decodeStart;
  }
}
