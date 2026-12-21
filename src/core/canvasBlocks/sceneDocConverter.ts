import { convertSingleBlock, type ConvertedSceneObject, type BlockRecord } from './blockToSceneObject.js';
import { isEmptyPageBody, isPageBodyShape, pageBodyPlainText, type PageBody } from './pageBody.js';
import { COMMON_BLOCK_KEYS, writeCommonFields } from './convertedSceneObject.js';
import { sceneBlocks } from './sceneBlocks.js';


interface ConvertedPage {
  id: string;
  orientation: 'portrait' | 'landscape';
  paperSize: 'A4' | 'Letter' | 'Legal' | 'A3';
  margin: number;
  objects: string[];
  body?: PageBody;
}

export interface ConvertedDocState {
  pages: ConvertedPage[];
  objects: Record<string, ConvertedSceneObject>;
}

interface PageData {
  id?: string;
  name?: string;
  blocks?: BlockRecord[];
  body?: unknown;
  orientation?: unknown;
  margin?: unknown;
}

type PageLayout = Pick<ConvertedPage, 'orientation' | 'margin'>;

const DEFAULT_MARGIN_MM = 20;
const isMargin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

// A page without its own orientation or margin uses the scene's (older files keep them there), else portrait, 20 mm.
function sceneLayout(scene: Record<string, unknown>): PageLayout {
  return {
    orientation: scene.orientation === 'landscape' ? 'landscape' : 'portrait',
    margin: isMargin(scene.margin) ? scene.margin : DEFAULT_MARGIN_MM,
  };
}

function pageLayout(page: PageData, fallback: PageLayout): PageLayout {
  return {
    orientation: page.orientation === 'landscape' || page.orientation === 'portrait' ? page.orientation : fallback.orientation,
    margin: isMargin(page.margin) ? page.margin : fallback.margin,
  };
}

// What a stored page must hold so it reads back the same: only what differs from the scene's layout.
function pageLayoutFields(page: ConvertedPage, fallback: PageLayout): Partial<PageLayout> {
  return {
    ...(page.orientation !== fallback.orientation ? { orientation: page.orientation } : {}),
    ...(page.margin !== fallback.margin ? { margin: page.margin } : {}),
  };
}

const defaultPageId = (index: number): string => `page-${index + 1}`;

function appendPageBlocks(
  blocks: BlockRecord[],
  prefix: string,
  objects: Record<string, ConvertedSceneObject>
): string[] {
  const ids: string[] = [];
  for (let idx = 0; idx < blocks.length; idx++) {
    const list = convertSingleBlock(blocks[idx], `${prefix}-${idx}`);
    for (const obj of list) {
      objects[obj.id] = obj;
      ids.push(obj.id);
    }
  }
  return ids;
}

export function convertSceneToDocState(scene: Record<string, unknown>): ConvertedDocState {
  const paperSize = (scene.pageSize as ConvertedPage['paperSize']) || 'A4';
  const objects: Record<string, ConvertedSceneObject> = {};
  const rawPages = Array.isArray(scene.pages) && scene.pages.length > 0 ? (scene.pages as PageData[]) : null;
  const layout = sceneLayout(scene);

  if (rawPages) {
    const pages = rawPages.map((pageData, pIdx) => {
      const pageId = pageData.id || defaultPageId(pIdx);
      const pageBlocks = Array.isArray(pageData.blocks) ? pageData.blocks : [];
      const objIds = appendPageBlocks(pageBlocks, `blk-${pIdx}`, objects);
      // A page without a body (every file written before bodies existed) loads with none, so no migration is needed.
      const body = isPageBodyShape(pageData.body) ? pageData.body : undefined;
      return { id: pageId, ...pageLayout(pageData, layout), paperSize, objects: objIds, ...(body ? { body } : {}) };
    });
    return { pages, objects };
  }

  const rawBlocks = Array.isArray(scene.blocks) ? (scene.blocks as BlockRecord[]) : [];
  const objIds = appendPageBlocks(rawBlocks, 'blk', objects);
  return {
    pages: [{ id: defaultPageId(0), ...layout, paperSize, objects: objIds }],
    objects,
  };
}

const MM_TO_PX = 96 / 25.4;

function toPx(mm: number): number {
  return Math.round(mm * MM_TO_PX);
}

interface ObjectBounds {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  props: Record<string, unknown>;
}

type ObjectToBlockFn = (b: ObjectBounds) => Record<string, unknown>;

const OBJECT_TO_BLOCK_MAP: Record<string, ObjectToBlockFn> = {
  text: (b) => ({
    id: b.id,
    kind: 'richText',
    x: b.x, y: b.y, width: b.width, height: b.height,
    body: String(b.props.text || ''),
    variant: String(b.props.variant || 'text'),
    style: 'card',
    ...(typeof b.props.fontSize === 'number' ? { fontSize: b.props.fontSize } : {}),
    ...(typeof b.props.fill === 'string' ? { fill: b.props.fill } : {}),
    ...(b.props.autoFit === false ? { autoFit: false } : {}),
    ...(typeof b.props.maxWidth === 'number' ? { maxWidth: toPx(b.props.maxWidth) } : {}),
    ...nonDefault(b.props, TEXT_STYLE_DEFAULTS),
  }),
  formula: (b) => ({
    id: b.id,
    kind: 'richText',
    x: b.x, y: b.y, width: b.width, height: b.height,
    body: String(b.props.latex || ''),
    variant: 'formula',
    display: b.props.display === true,
    ...(typeof b.props.fontSize === 'number' ? { fontSize: b.props.fontSize } : {}),
  }),
  // The line's own props are stored as written; the frame keys come last so a prop can never move the line.
  line: (b) => ({ ...b.props, id: b.id, kind: 'line', x: b.x, y: b.y, width: b.width, height: b.height }),
  image: (b) => ({
    id: b.id,
    kind: 'image',
    x: b.x, y: b.y, width: b.width, height: b.height,
    src: String(b.props.src || ''),
    ...nonDefault(b.props, IMAGE_STYLE_DEFAULTS),
  }),
  table: (b) => {
    const cells = Array.isArray(b.props.cells) ? (b.props.cells as string[][]) : [];
    const hasHeader = b.props.headerRow !== false && cells.length > 0;
    return {
      id: b.id,
      kind: 'data',
      x: b.x, y: b.y, width: b.width, height: b.height,
      format: 'table',
      columns: hasHeader ? cells[0] : [],
      rows: hasHeader ? cells.slice(1) : cells,
      ...(typeof b.props.fontSize === 'number' ? { fontSize: b.props.fontSize } : {}),
      ...(Array.isArray(b.props.colWidths) ? { colWidths: b.props.colWidths } : {}),
      ...(b.props.autoFit === false ? { autoFit: false } : {}),
      ...(typeof b.props.maxWidth === 'number' ? { maxWidth: toPx(b.props.maxWidth) } : {}),
      ...nonDefault(b.props, TABLE_STYLE_DEFAULTS),
    };
  },
  // Like a line, a UML class stores its props as written (compartments are newline-separated strings).
  'uml-class': (b) => ({ ...b.props, id: b.id, kind: 'umlClass', x: b.x, y: b.y, width: b.width, height: b.height }),
};

// Style props the editor can set on kinds the AI also writes. A block stores one only when it is not the default,
// so lectures that never changed them keep their files byte for byte.
const TEXT_STYLE_DEFAULTS: Record<string, unknown> = { color: 'var(--text-1)', align: 'left' };
const IMAGE_STYLE_DEFAULTS: Record<string, unknown> = { fit: 'contain', opacity: 1 };
const TABLE_STYLE_DEFAULTS: Record<string, unknown> = { color: 'var(--text-1)', fill: 'var(--ac-18)', stroke: 'var(--text-1)', strokeWidth: 0.3 };

function nonDefault(props: Record<string, unknown>, defaults: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.keys(defaults).filter((k) => props[k] !== undefined && props[k] !== defaults[k]).map((k) => [k, props[k]]));
}

// Optional keys each written kind owns: one the fresh block leaves out was set back to its default (or removed), so
// it is dropped from the earlier save instead of kept. `fields` is the old UML array, replaced by `attributes`.
const OPTIONAL_BLOCK_KEYS: Record<string, readonly string[]> = {
  richText: ['fill', 'autoFit', 'maxWidth', 'display', ...Object.keys(TEXT_STYLE_DEFAULTS)],
  image: Object.keys(IMAGE_STYLE_DEFAULTS),
  data: ['colWidths', 'autoFit', 'maxWidth', ...Object.keys(TABLE_STYLE_DEFAULTS)],
  umlClass: ['fields'],
};

function objectToCanvasBlock(obj: ConvertedSceneObject, original?: Record<string, unknown>): Record<string, unknown> {
  const b: ObjectBounds = {
    id: obj.id,
    x: toPx(obj.x),
    y: toPx(obj.y),
    width: toPx(obj.w),
    height: toPx(obj.h),
    props: obj.props || {},
  };
  const convert = OBJECT_TO_BLOCK_MAP[obj.type];
  const shape = convert ? convert(b) : { id: b.id, kind: obj.type, x: b.x, y: b.y, width: b.width, height: b.height, ...b.props };
  const fresh: Record<string, unknown> = { ...shape, ...writeCommonFields(obj) };
  return original && original.kind === fresh.kind ? mergeWithOriginal(original, fresh) : fresh;
}

// The earlier save's extra fields survive, except fields the editor set back to their default.
function mergeWithOriginal(original: Record<string, unknown>, fresh: Record<string, unknown>): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...original, ...fresh, variant: original.variant ?? fresh.variant, style: original.style ?? fresh.style };
  for (const key of [...COMMON_BLOCK_KEYS, ...(OPTIONAL_BLOCK_KEYS[fresh.kind as string] ?? [])]) if (!(key in fresh)) delete merged[key];
  return merged;
}

function blocksById(scene: Record<string, unknown>): Map<string, Record<string, unknown>> {
  return new Map(sceneBlocks(scene).map((block) => [String(block.id), block]));
}

// The plain-text copy is derived on every save, so AI and MCP readers never see a stale body. An empty body writes nothing.
function pageBodyFields(page: ConvertedPage): Record<string, unknown> {
  return isEmptyPageBody(page.body) ? {} : { body: page.body, plainText: pageBodyPlainText(page.body) };
}

// A single page is still written as a pages array when it has what a flat scene cannot hold: a body, its own id,
// or its own orientation or margin.
function needsPagesArray(doc: ConvertedDocState, existing: Record<string, unknown>, pageCount: number): boolean {
  if (pageCount > 1 || Array.isArray(existing.pages)) return true;
  const layout = sceneLayout(existing);
  return (doc.pages || []).some((page, i) =>
    !isEmptyPageBody(page.body) || page.id !== defaultPageId(i) || Object.keys(pageLayoutFields(page, layout)).length > 0);
}

// Blocks are stored once: in the pages when there are pages (the flat list is then empty), else flat (see sceneBlocks.ts).
function storedBlocks<P extends { blocks: Record<string, unknown>[] }>(pagesData: P[], paged: boolean): { blocks: Record<string, unknown>[]; pages?: P[] } {
  return paged ? { blocks: [], pages: pagesData } : { blocks: pagesData.flatMap((p) => p.blocks) };
}

export function convertDocStateToCanvasScene(
  doc: ConvertedDocState,
  existingScene?: Record<string, unknown>
): Record<string, unknown> {
  const existing = existingScene ?? {};
  const originals = blocksById(existing);
  const layout = sceneLayout(existing);
  const pagesData = (doc.pages || []).map((page, pIdx) => {
    const pageBlocks = (page.objects || [])
      .map((id) => doc.objects[id])
      .filter(Boolean)
      .map((obj) => objectToCanvasBlock(obj, originals.get(obj.id)));
    return {
      id: page.id || defaultPageId(pIdx),
      name: `Page ${pIdx + 1}`,
      ...pageLayoutFields(page, layout),
      blocks: pageBlocks,
      ...pageBodyFields(page),
    };
  });

  return {
    ...existing,
    pageSize: doc.pages?.[0]?.paperSize || existing.pageSize || 'A4',
    canvasSize: existing.canvasSize || { width: 794, height: 1123 },
    ...storedBlocks(pagesData, needsPagesArray(doc, existing, pagesData.length)),
    version: (typeof existing.version === 'number' ? existing.version : 0) + 1,
    updatedAt: new Date().toISOString(),
  };
}
