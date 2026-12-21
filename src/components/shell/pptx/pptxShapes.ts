// Turns the shape tree of one slide into drawable items, resolving positions and styles through layout and master.
import type { Box, SlideItem, TableCell } from './pptxTypes';
import { readTextBody, type TextContext } from './pptxText';
import { elementChildren, defaultTextColor, descendant, EMU_PER_PX, fillOf, firstChild, numAttr, relationshipsOf, type Files, type Theme } from './pptxXml';

export interface Scope {
  files: Files;
  slidePath: string;
  theme: Theme;
  /** Layout and master shape trees plus the master's text styles, for inheritance. */
  layoutTree: Element | null;
  masterTree: Element | null;
  masterStyles: Element | null;
  urls: string[];
  /** Layout and master decoration: their placeholders are prompts, not content, so they are skipped. */
  decor?: boolean;
}

interface Transform { offX: number; offY: number; scaleX: number; scaleY: number }
const IDENTITY: Transform = { offX: 0, offY: 0, scaleX: 1, scaleY: 1 };
const IMAGE_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp' };

function phOf(shape: Element): Element | null {
  return descendant(firstChild(firstChild(shape, 'p:nvSpPr') ?? firstChild(shape, 'p:nvPicPr'), 'p:nvPr'), 'p:ph');
}

// The matching placeholder of a layout or master tree: same idx when it has one, else the same type.
function placeholderIn(tree: Element | null, ph: Element | null): Element | null {
  if (!tree || !ph) return null;
  const idx = ph.getAttribute('idx');
  const type = ph.getAttribute('type') ?? 'body';
  const same = (t: string) => (t === 'ctrTitle' ? 'title' : t);
  const candidates = elementChildren(tree, 'p:sp').filter((sp) => phOf(sp));
  return (
    candidates.find((sp) => idx && phOf(sp)?.getAttribute('idx') === idx && (!ph.getAttribute('type') || phOf(sp)?.getAttribute('type') === ph.getAttribute('type'))) ??
    candidates.find((sp) => same(phOf(sp)?.getAttribute('type') ?? 'body') === same(type)) ??
    null
  );
}

function boxOf(xfrm: Element | null, t: Transform): Box | null {
  const off = firstChild(xfrm, 'a:off');
  const ext = firstChild(xfrm, 'a:ext');
  if (!off || !ext) return null;
  return {
    x: t.offX + (numAttr(off, 'x') / EMU_PER_PX) * t.scaleX,
    y: t.offY + (numAttr(off, 'y') / EMU_PER_PX) * t.scaleY,
    w: (numAttr(ext, 'cx') / EMU_PER_PX) * t.scaleX,
    h: (numAttr(ext, 'cy') / EMU_PER_PX) * t.scaleY,
    rotate: numAttr(xfrm, 'rot') / 60000,
    flipH: xfrm?.getAttribute('flipH') === '1',
    flipV: xfrm?.getAttribute('flipV') === '1',
  };
}

function textKindOf(ph: Element | null): 'title' | 'body' | 'other' {
  const type = ph?.getAttribute('type');
  if (type === 'title' || type === 'ctrTitle') return 'title';
  if (ph && (!type || type === 'body' || type === 'obj')) return 'body';
  return 'other';
}

function textContextOf(shape: Element, ph: Element | null, scope: Scope): TextContext {
  const kind = textKindOf(ph);
  const layoutShape = placeholderIn(scope.layoutTree, ph);
  const masterShape = placeholderIn(scope.masterTree, ph);
  const lst = (sp: Element | null) => firstChild(firstChild(sp, 'p:txBody'), 'a:lstStyle');
  const master = firstChild(scope.masterStyles, kind === 'title' ? 'p:titleStyle' : kind === 'body' ? 'p:bodyStyle' : 'p:otherStyle');
  const styles = [lst(shape), lst(layoutShape), lst(masterShape), master].filter((el): el is Element => el !== null);
  return { theme: scope.theme, styles, bullets: kind === 'body' && ph?.getAttribute('type') !== 'subTitle', color: defaultTextColor(scope.theme) };
}

// The first value `read` finds on the layout's or the master's placeholder that this shape inherits from.
function fromPlaceholder<T>(shape: Element, scope: Scope, read: (sp: Element | null) => T | null | undefined): T | null {
  const ph = phOf(shape);
  for (const sp of [placeholderIn(scope.layoutTree, ph), placeholderIn(scope.masterTree, ph)]) {
    const found = read(sp);
    if (found) return found;
  }
  return null;
}

function lineOf(spPr: Element | null, scope: Scope): { color: string; width: number } | undefined {
  const line = firstChild(spPr, 'a:ln');
  const color = fillOf(line, scope.theme);
  return color && color !== 'none' ? { color, width: numAttr(line, 'w', 9525) / EMU_PER_PX } : undefined;
}

const geometryOf = (spPr: Element | null): string => firstChild(spPr, 'a:prstGeom')?.getAttribute('prst') ?? 'rect';

// A shape filled with a picture: the picture, then its text on top. Null when the fill is not a picture.
function pictureFillItems(shape: Element, spPr: Element | null, scope: Scope, box: Box, text: Extract<SlideItem, { kind: 'shape' }>['text']): SlideItem[] | null {
  const url = descendant(spPr, 'a:blipFill') ? imageUrlOf(shape, scope) : undefined;
  if (!url) return null;
  return [{ kind: 'image', box, url }, ...(text ? [{ kind: 'shape' as const, box, geometry: geometryOf(spPr), text }] : [])];
}

function shapeItem(shape: Element, scope: Scope, t: Transform): SlideItem[] {
  const spPr = firstChild(shape, 'p:spPr');
  const ph = phOf(shape);
  if (scope.decor && ph) return [];
  const xfrm = firstChild(spPr, 'a:xfrm') ?? fromPlaceholder(shape, scope, (sp) => firstChild(firstChild(sp, 'p:spPr'), 'a:xfrm'));
  const box = boxOf(xfrm, t);
  if (!box) return [];
  const bodyPrFallback = fromPlaceholder(shape, scope, (sp) => firstChild(firstChild(sp, 'p:txBody'), 'a:bodyPr'));
  const text = readTextBody(firstChild(shape, 'p:txBody'), textContextOf(shape, ph, scope), bodyPrFallback);
  const line = lineOf(spPr, scope);
  const fill = fillOf(spPr, scope.theme);
  const picture = pictureFillItems(shape, spPr, scope, box, text);
  if (picture) return picture;
  if (!text && !fill && !line) return [];
  return [{ kind: 'shape', box, geometry: geometryOf(spPr), fill: fill === 'none' ? undefined : fill, text, line }];
}

// The picture's media type and bytes, found through its relationship id; undefined when it is missing or not an image we show.
function imageFileOf(pic: Element, scope: Scope): { type: string; bytes: Uint8Array } | undefined {
  const embed = descendant(pic, 'a:blip')?.getAttribute('r:embed');
  const target = embed ? relationshipsOf(scope.files, scope.slidePath)[embed]?.target : undefined;
  if (!target) return undefined;
  const type = IMAGE_TYPES[target.split('.').pop()?.toLowerCase() ?? ''];
  const bytes = scope.files[target];
  return type && bytes ? { type, bytes } : undefined;
}

function imageUrlOf(pic: Element, scope: Scope): string | undefined {
  const image = imageFileOf(pic, scope);
  if (!image) return undefined;
  const { type, bytes } = image;
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  scope.urls.push(url);
  return url;
}

function pictureItem(pic: Element, scope: Scope, t: Transform): SlideItem[] {
  const box = boxOf(firstChild(firstChild(pic, 'p:spPr'), 'a:xfrm'), t);
  const url = box ? imageUrlOf(pic, scope) : undefined;
  return box && url ? [{ kind: 'image', box, url }] : [];
}

function connectorItem(cxn: Element, scope: Scope, t: Transform): SlideItem[] {
  const spPr = firstChild(cxn, 'p:spPr');
  const box = boxOf(firstChild(spPr, 'a:xfrm'), t);
  const line = firstChild(spPr, 'a:ln');
  const color = fillOf(line, scope.theme);
  return box && color && color !== 'none' ? [{ kind: 'line', box, color, width: numAttr(line, 'w', 9525) / EMU_PER_PX }] : [];
}

function tableItem(frame: Element, scope: Scope, t: Transform): SlideItem[] {
  const tbl = descendant(frame, 'a:tbl');
  const box = boxOf(firstChild(frame, 'p:xfrm'), t);
  if (!tbl || !box) return [];
  const ctx: TextContext = { theme: scope.theme, styles: [], bullets: false };
  const columns = elementChildren(firstChild(tbl, 'a:tblGrid'), 'a:gridCol').map((col) => (numAttr(col, 'w') / EMU_PER_PX) * t.scaleX);
  const rows = elementChildren(tbl, 'a:tr').map((tr) => ({
    height: (numAttr(tr, 'h') / EMU_PER_PX) * t.scaleY,
    cells: elementChildren(tr, 'a:tc').map((tc): TableCell => ({
      text: readTextBody(firstChild(tc, 'a:txBody'), ctx) ?? { paragraphs: [], anchor: 'top', inset: [6, 3, 6, 3], scale: 1 },
      fill: fillOf(firstChild(tc, 'a:tcPr'), scope.theme),
      span: numAttr(tc, 'gridSpan', 1),
    })),
  }));
  return [{ kind: 'table', box, columns, rows }];
}

function groupTransform(grp: Element, t: Transform): Transform {
  const xfrm = firstChild(firstChild(grp, 'p:grpSpPr'), 'a:xfrm');
  const off = firstChild(xfrm, 'a:off');
  const ext = firstChild(xfrm, 'a:ext');
  const chOff = firstChild(xfrm, 'a:chOff');
  const chExt = firstChild(xfrm, 'a:chExt');
  const sx = numAttr(chExt, 'cx') ? numAttr(ext, 'cx') / numAttr(chExt, 'cx') : 1;
  const sy = numAttr(chExt, 'cy') ? numAttr(ext, 'cy') / numAttr(chExt, 'cy') : 1;
  return {
    offX: t.offX + ((numAttr(off, 'x') - numAttr(chOff, 'x') * sx) / EMU_PER_PX) * t.scaleX,
    offY: t.offY + ((numAttr(off, 'y') - numAttr(chOff, 'y') * sy) / EMU_PER_PX) * t.scaleY,
    scaleX: t.scaleX * sx,
    scaleY: t.scaleY * sy,
  };
}

const READERS: Record<string, (node: Element, scope: Scope, t: Transform) => SlideItem[]> = {
  'p:sp': shapeItem,
  'p:pic': pictureItem,
  'p:cxnSp': connectorItem,
  'p:graphicFrame': tableItem,
};

// Newer PowerPoint wraps many shapes in mc:AlternateContent: a Choice with the full version and a Fallback for old readers.
function alternateChildren(node: Element): Element[] {
  const chosen = Array.from(node.children).find((child) => child.tagName === 'mc:Choice') ?? Array.from(node.children).find((child) => child.tagName === 'mc:Fallback');
  return Array.from(chosen?.children ?? []);
}

function nodeItems(node: Element, scope: Scope, t: Transform): SlideItem[] {
  if (node.tagName === 'p:grpSp') return treeItems(node, scope, groupTransform(node, t));
  if (node.tagName === 'mc:AlternateContent') return alternateChildren(node).flatMap((inner) => nodeItems(inner, scope, t));
  return READERS[node.tagName]?.(node, scope, t) ?? [];
}

export function treeItems(tree: Element | null, scope: Scope, t: Transform = IDENTITY): SlideItem[] {
  return Array.from(tree?.children ?? []).flatMap((node) => nodeItems(node, scope, t));
}
