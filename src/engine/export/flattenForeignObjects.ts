/**
 * Chrome marks a canvas as tainted when it draws an SVG image that contains a foreignObject, and a tainted
 * canvas cannot become a VideoFrame. Math and bubble elements are foreignObjects, so for export each one is
 * replaced by plain SVG shapes and text that look like it. KaTeX layout is flattened to its visible text.
 */

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
// Average glyph width as a fraction of the font size; only read to decide where lines wrap.
const AVERAGE_GLYPH_WIDTH_EM = 0.55;
const LINE_HEIGHT_EM = 1.25;
const GEOMETRY_ATTRIBUTES = ['x', 'y', 'width', 'height'];
const KATEX_MATHML_SELECTOR = '.katex-mathml';

/** Breaks text into lines of at most `maxChars` characters at word boundaries; one long word stays whole. */
export function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const joined = current ? `${current} ${word}` : word;
    if (current && joined.length > maxChars) {
      lines.push(current);
      current = word;
    } else {
      current = joined;
    }
  }
  if (current) lines.push(current);
  return lines;
}

// KaTeX renders each formula twice (MathML for screen readers, HTML for sight); only the visible half is drawn.
const BLOCK_TAGS = new Set(['div', 'p', 'li', 'pre', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'tr']);

function isBlockBreak(el: Element): boolean {
  return BLOCK_TAGS.has(el.localName) || el.localName === 'br';
}

function collectText(node: Node, preserveWs: boolean): string {
  if (node.nodeType === 3) {
    const raw = node.textContent ?? '';
    return preserveWs ? raw : raw.replace(/\s+/g, ' ');
  }
  if (node.nodeType !== 1) return '';
  const el = node as Element;
  if (el.matches(KATEX_MATHML_SELECTOR)) return '';
  if (el.localName === 'br') return '\n';
  if (el.classList.contains('katex')) return (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const nextPreserve = preserveWs || el.localName === 'pre' || el.localName === 'code';
  const out = Array.from(el.childNodes).map((child) => collectText(child, nextPreserve)).join('');
  return isBlockBreak(el) && out && !out.endsWith('\n') ? `${out}\n` : out;
}

function visibleLines(content: Element): string[] {
  const copy = content.cloneNode(true) as Element;
  const annotation = copy.querySelector('annotation')?.textContent?.trim() ?? '';
  copy.querySelectorAll(KATEX_MATHML_SELECTOR).forEach((node) => node.remove());
  const raw = collectText(copy, false);
  const lines = raw.split(/\r?\n/).map((line) => line.trimEnd()).filter((line) => line.trim().length > 0);
  if (lines.length > 0) return lines.map((line) => (line.trimStart() === line ? line.trim() : line));
  return annotation ? [annotation] : [];
}

const isTransparent = (color: string): boolean =>
  !color ||
  color === 'transparent' ||
  /^rgba\([^,]+,[^,]+,[^,]+,\s*0(?:\.0+)?\s*\)$/.test(color) ||
  /^hsla\([^,]+,[^,]+,[^,]+,\s*0(?:\.0+)?\s*\)$/.test(color) ||
  /^color\([^)]*\/\s*0(?:\.0+)?\s*\)$/.test(color);

function numberAttribute(element: Element, name: string): number {
  return Number.parseFloat(element.getAttribute(name) ?? '') || 0;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

function svgFontFamily(fontFamily: string): string {
  return /KaTeX_/i.test(fontFamily) && !/Times New Roman|serif/i.test(fontFamily)
    ? `${fontFamily}, "Times New Roman", Georgia, serif`
    : fontFamily;
}

function toSvgBox(rect: DOMRect, refRect: DOMRect, box: Box): Box {
  const sx = box.width / refRect.width;
  const sy = box.height / refRect.height;
  return {
    x: box.x + (rect.left - refRect.left) * sx,
    y: box.y + (rect.top - refRect.top) * sy,
    width: rect.width * sx,
    height: rect.height * sy,
  };
}

function makeBackground(box: Box, style: CSSStyleDeclaration, includeStroke = true): SVGElement | null {
  const border = includeStroke ? (Number.parseFloat(style.borderTopWidth) || 0) : 0;
  if (isTransparent(style.backgroundColor) && border === 0) return null;
  const rect = document.createElementNS(SVG_NAMESPACE, 'rect');
  rect.setAttribute('x', String(box.x));
  rect.setAttribute('y', String(box.y));
  rect.setAttribute('width', String(box.width));
  rect.setAttribute('height', String(box.height));
  const rawRadius = Number.parseFloat(style.borderTopLeftRadius) || 0;
  rect.setAttribute('rx', String(Math.min(rawRadius, box.width / 2, box.height / 2)));
  rect.setAttribute('fill', isTransparent(style.backgroundColor) ? 'none' : style.backgroundColor);
  if (border > 0) {
    rect.setAttribute('stroke', style.borderTopColor);
    rect.setAttribute('stroke-width', String(border));
  }
  return rect;
}

function appendEdgeLine(group: Element, x1: number, y1: number, x2: number, y2: number, width: number, color: string): void {
  if (!(width > 0) || isTransparent(color)) return;
  const line = document.createElementNS(SVG_NAMESPACE, 'line');
  line.setAttribute('x1', String(x1));
  line.setAttribute('y1', String(y1));
  line.setAttribute('x2', String(x2));
  line.setAttribute('y2', String(y2));
  line.setAttribute('stroke', color);
  line.setAttribute('stroke-width', String(width));
  group.appendChild(line);
}

function appendBoxPaint(group: Element, elBox: Box, style: CSSStyleDeclaration): void {
  const bg = makeBackground(elBox, style, false);
  if (bg) group.appendChild(bg);
  const top = Number.parseFloat(style.borderTopWidth) || 0;
  const right = Number.parseFloat(style.borderRightWidth) || 0;
  const bottom = Number.parseFloat(style.borderBottomWidth) || 0;
  const left = Number.parseFloat(style.borderLeftWidth) || 0;
  if (top > 0 && top === right && top === bottom && top === left && !isTransparent(style.borderTopColor)) {
    const strokeRect = makeBackground(elBox, { ...style, backgroundColor: 'transparent' } as CSSStyleDeclaration, true);
    if (strokeRect) group.appendChild(strokeRect);
    return;
  }
  appendEdgeLine(group, elBox.x, elBox.y + top / 2, elBox.x + elBox.width, elBox.y + top / 2, top, style.borderTopColor);
  appendEdgeLine(group, elBox.x, elBox.y + elBox.height - bottom / 2, elBox.x + elBox.width, elBox.y + elBox.height - bottom / 2, bottom, style.borderBottomColor);
  appendEdgeLine(group, elBox.x + left / 2, elBox.y, elBox.x + left / 2, elBox.y + elBox.height, left, style.borderLeftColor);
  appendEdgeLine(group, elBox.x + elBox.width - right / 2, elBox.y, elBox.x + elBox.width - right / 2, elBox.y + elBox.height, right, style.borderRightColor);
}

function appendEmbeddedSvg(group: Element, svgEl: SVGElement, elBox: Box, color: string): void {
  const copy = svgEl.cloneNode(true) as SVGElement;
  copy.setAttribute('x', String(elBox.x));
  copy.setAttribute('y', String(elBox.y));
  copy.setAttribute('width', String(elBox.width));
  copy.setAttribute('height', String(elBox.height));
  copy.style.width = '';
  copy.style.height = '';
  if (color) copy.style.color = color;
  group.appendChild(copy);
}

function emitTextSlice(
  group: Element,
  text: string,
  rect: DOMRect,
  refRect: DOMRect,
  box: Box,
  style: CSSStyleDeclaration,
  inKatex: boolean,
): void {
  if (!text) return;
  const svgBox = toSvgBox(rect, refRect, box);
  const textEl = document.createElementNS(SVG_NAMESPACE, 'text');
  const x = inKatex ? svgBox.x + svgBox.width / 2 : svgBox.x;
  textEl.setAttribute('x', String(x));
  textEl.setAttribute('y', String(svgBox.y + svgBox.height / 2));
  textEl.setAttribute('text-anchor', inKatex ? 'middle' : 'start');
  textEl.setAttribute('dominant-baseline', 'central');
  textEl.setAttribute('fill', style.color);
  textEl.setAttribute('font-size', String(Number.parseFloat(style.fontSize) || 16));
  textEl.setAttribute('font-family', svgFontFamily(style.fontFamily));
  textEl.setAttribute('font-weight', style.fontWeight);
  if (style.fontStyle && style.fontStyle !== 'normal') textEl.setAttribute('font-style', style.fontStyle);
  textEl.textContent = text;
  group.appendChild(textEl);
}

function appendWrappedText(
  group: Element,
  node: Text,
  range: Range,
  style: CSSStyleDeclaration,
  refRect: DOMRect,
  box: Box,
  inKatex: boolean,
): void {
  const raw = node.textContent ?? '';
  const tokens = raw.match(/\S+\s*|\s+/g) ?? [raw];
  let lineStart = 0;
  let cursor = 0;
  for (const token of tokens) {
    const nextEnd = cursor + token.length;
    range.setStart(node, lineStart);
    range.setEnd(node, nextEnd);
    const lineRects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
    if (lineRects.length > 1 && cursor > lineStart) {
      range.setStart(node, lineStart);
      range.setEnd(node, cursor);
      const prevRect = range.getBoundingClientRect();
      if (prevRect.width > 0 && prevRect.height > 0) emitTextSlice(group, raw.slice(lineStart, cursor).trimEnd(), prevRect, refRect, box, style, inKatex);
      lineStart = cursor;
    }
    cursor = nextEnd;
  }
  range.setStart(node, lineStart);
  range.setEnd(node, raw.length);
  const tailRect = range.getBoundingClientRect();
  if (tailRect.width > 0 && tailRect.height > 0) emitTextSlice(group, raw.slice(lineStart).trimEnd(), tailRect, refRect, box, style, inKatex);
}

function appendTextNode(group: Element, node: Text, style: CSSStyleDeclaration, refRect: DOMRect, box: Box, inKatex: boolean): void {
  const raw = node.textContent ?? '';
  if (!raw.trim()) return;
  const range = node.ownerDocument.createRange();
  range.selectNodeContents(node);
  const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
  if (rects.length === 0) return;
  if (rects.length === 1) {
    emitTextSlice(group, raw, rects[0], refRect, box, style, inKatex);
    return;
  }
  appendWrappedText(group, node, range, style, refRect, box, inKatex);
}

const isHiddenElement = (style: CSSStyleDeclaration): boolean =>
  style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0';

function flattenElementTree(group: Element, el: Element, refRect: DOMRect, box: Box, insideKatex = false): void {
  if (el.matches(KATEX_MATHML_SELECTOR)) return;
  const style = getComputedStyle(el);
  if (isHiddenElement(style)) return;
  const elRect = el.getBoundingClientRect();
  if (el.localName === 'svg') {
    if (elRect.width > 0 && elRect.height > 0) appendEmbeddedSvg(group, el as SVGElement, toSvgBox(elRect, refRect, box), style.color);
    return;
  }
  if (elRect.width > 0 && elRect.height > 0) appendBoxPaint(group, toSvgBox(elRect, refRect, box), style);
  const inKatex = insideKatex || el.classList.contains('katex');
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === 1) flattenElementTree(group, child as Element, refRect, box, inKatex);
    else if (child.nodeType === 3) appendTextNode(group, child as Text, style, refRect, box, inKatex);
  }
}

function textAnchorOf(textAlign: string): 'start' | 'middle' | 'end' {
  if (textAlign === 'left' || textAlign === 'start') return 'start';
  if (textAlign === 'right' || textAlign === 'end') return 'end';
  return 'middle';
}

function makeText(box: Box, rawLines: string[], style: CSSStyleDeclaration): SVGElement {
  const fontSize = Number.parseFloat(style.fontSize) || 16;
  const maxChars = Math.max(1, Math.floor(box.width / (fontSize * AVERAGE_GLYPH_WIDTH_EM)));
  const lines = rawLines.flatMap((line) => (line.length > maxChars ? wrapText(line, maxChars) : [line]));
  const lineHeight = fontSize * LINE_HEIGHT_EM;
  const anchor = textAnchorOf(style.textAlign);
  const padX = Math.min(10, box.width * 0.05);
  const anchorX = anchor === 'start' ? box.x + padX : anchor === 'end' ? box.x + box.width - padX : box.x + box.width / 2;
  const textEl = document.createElementNS(SVG_NAMESPACE, 'text');
  textEl.setAttribute('x', String(anchorX));
  textEl.setAttribute('text-anchor', anchor);
  textEl.setAttribute('fill', style.color);
  textEl.setAttribute('font-size', String(fontSize));
  textEl.setAttribute('font-family', svgFontFamily(style.fontFamily));
  textEl.setAttribute('font-weight', style.fontWeight);
  // The block of lines is centred vertically in the box.
  const firstBaseline = box.y + box.height / 2 - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, index) => {
    const tspan = document.createElementNS(SVG_NAMESPACE, 'tspan');
    tspan.setAttribute('x', String(anchorX));
    tspan.setAttribute('y', String(firstBaseline + index * lineHeight));
    tspan.setAttribute('dominant-baseline', 'central');
    tspan.textContent = line;
    textEl.appendChild(tspan);
  });
  return textEl;
}

// The group keeps the foreignObject's own attributes (transform, opacity, data-visual-id) so animation still applies.
function groupFor(cloneObject: Element): SVGElement {
  const group = document.createElementNS(SVG_NAMESPACE, 'g');
  for (const { name, value } of Array.from(cloneObject.attributes)) {
    if (!GEOMETRY_ATTRIBUTES.includes(name)) group.setAttribute(name, value);
  }
  return group;
}

export interface CachedForeignObject {
  key: string;
  children: SVGElement[];
}

function foreignObjectCacheKey(liveObject: Element, content: Element, box: Box): string {
  const style = getComputedStyle(content);
  return [
    box.x,
    box.y,
    box.width,
    box.height,
    style.fontSize,
    style.fontFamily,
    style.fontWeight,
    style.color,
    style.backgroundColor,
    style.textAlign,
    liveObject.innerHTML,
  ].join('\0');
}

function flattenVisibleContent(
  group: SVGElement,
  liveObject: Element,
  content: Element,
  box: Box,
  refRect: DOMRect,
  cache?: Map<Element, CachedForeignObject>,
): void {
  const key = cache ? foreignObjectCacheKey(liveObject, content, box) : '';
  const hit = cache?.get(liveObject);
  if (hit && hit.key === key) {
    for (const child of hit.children) group.appendChild(child.cloneNode(true));
    return;
  }
  flattenElementTree(group, content, refRect, box);
  if (cache) {
    cache.set(liveObject, {
      key,
      children: Array.from(group.childNodes).map((node) => node.cloneNode(true) as SVGElement),
    });
  }
}

function flattenOneObject(
  liveObject: Element | undefined,
  cloneObject: Element,
  cache?: Map<Element, CachedForeignObject>,
): void {
  const content = liveObject?.firstElementChild;
  const group = groupFor(cloneObject);
  if (!content || !liveObject || getComputedStyle(liveObject).display === 'none') {
    cloneObject.replaceWith(group);
    return;
  }
  const rect = content.getBoundingClientRect();
  const foRect = liveObject.getBoundingClientRect();
  const attrW = numberAttribute(cloneObject, 'width');
  const attrH = numberAttribute(cloneObject, 'height');
  const box: Box = {
    x: numberAttribute(cloneObject, 'x'),
    y: numberAttribute(cloneObject, 'y'),
    width: attrW > 0 ? attrW : rect.width,
    height: attrH > 0 ? attrH : rect.height,
  };
  const refRect = foRect.width > 0 && foRect.height > 0 && attrW > 0 && attrH > 0 ? foRect : rect;
  if (refRect.width > 0 && refRect.height > 0) {
    flattenVisibleContent(group, liveObject, content, box, refRect, cache);
  } else {
    const style = getComputedStyle(content);
    const background = makeBackground(box, style);
    if (background) group.appendChild(background);
    const lines = visibleLines(content);
    if (lines.length > 0) group.appendChild(makeText(box, lines, style));
  }
  cloneObject.replaceWith(group);
}

/** Replaces every foreignObject in `clone` with SVG shapes, reading colours and fonts from the live stage. */
export function flattenForeignObjects(
  live: SVGSVGElement,
  clone: SVGSVGElement,
  cache?: Map<Element, CachedForeignObject>,
): void {
  const liveObjects = Array.from(live.querySelectorAll('foreignObject'));
  const cloneObjects = Array.from(clone.querySelectorAll('foreignObject'));
  cloneObjects.forEach((cloneObject, index) => flattenOneObject(liveObjects[index], cloneObject, cache));
}
