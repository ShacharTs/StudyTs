import { stripMarkdown } from './stripMarkdown.js';
import { isNetworkDevice } from './networkDevices.js';
import { toMm, readCommonFields, storedProps, type ConvertedSceneObject } from './convertedSceneObject.js';
import { minFitWidthPx } from '../geometry/tableColumns.js';
import { convertDeviceNode, convertGraphZone, convertShapeBlock } from './networkDeviceObjects.js';

export type { ConvertedSceneObject };

export type BlockRecord = Record<string, unknown>;

interface BlockDimensions {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

function readLocalizedText(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object') {
    const loc = val as { en?: string; he?: string };
    return loc.en || loc.he || '';
  }
  return '';
}

function resolveBlockText(block: BlockRecord): string {
  const body = readLocalizedText(block.body);
  const title = readLocalizedText(block.title);
  const combined = title && body && !body.includes(title) ? `${title}\n\n${body}` : body || title;
  return block.variant === 'code' ? combined : stripMarkdown(combined);
}

function blockFontSize(block: BlockRecord, fallback: number): number {
  const size = block.fontSize;
  return typeof size === 'number' && size >= 6 && size <= 72 ? size : fallback;
}

function validColWidths(raw: unknown, cols: number): raw is number[] {
  return Array.isArray(raw) && raw.length === cols && raw.every((n) => typeof n === 'number' && n > 0);
}

function convertGraphNode(node: Record<string, unknown>, startX: number, startY: number): ConvertedSceneObject {
  if (isNetworkDevice(node.device)) return convertDeviceNode(node, node.device, startX, startY);
  const id = String(node.id || `node-${Math.random().toString(36).slice(2, 7)}`);
  return {
    id,
    type: 'node',
    x: startX + toMm(node.x, 0),
    y: startY + toMm(node.y, 0),
    w: 18,
    h: 18,
    rotation: 0,
    zIndex: 1,
    locked: false,
    hidden: false,
    anchorId: null,
    groupId: null,
    props: {
      label: String(node.label || id),
      shape: 'circle',
      fill: (node.color as string) || 'transparent',
      stroke: 'var(--text-1)',
      strokeWidth: 0.4,
      textColor: 'var(--text-1)',
      fontSize: 11,
      start: Boolean(node.start),
      accept: Boolean(node.accept),
    },
  };
}

function convertGraphEdge(edge: Record<string, unknown>): ConvertedSceneObject {
  const id = String(edge.id || `edge-${Math.random().toString(36).slice(2, 7)}`);
  return {
    id,
    type: 'edge',
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    rotation: 0,
    zIndex: 4,
    locked: false,
    hidden: false,
    anchorId: null,
    groupId: null,
    props: {
      sourceId: String(edge.from || ''),
      targetId: String(edge.to || ''),
      sourcePort: null,
      targetPort: null,
      directed: edge.directed !== false,
      curvature: 0,
      label: (edge.label as string) || '',
      stroke: 'var(--text-1)',
      strokeWidth: 0.5,
      dash: false,
    },
  };
}

function convertGraphBlock(block: BlockRecord, startX: number, startY: number): ConvertedSceneObject[] {
  const state = (block.state as { nodes?: Array<Record<string, unknown>>; edges?: Array<Record<string, unknown>>; zones?: Array<Record<string, unknown>> } | undefined) ?? {};
  const nodes = Array.isArray(state.nodes) ? state.nodes : [];
  const edges = Array.isArray(state.edges) ? state.edges : [];
  const zones = Array.isArray(state.zones) ? state.zones : [];
  return [
    ...zones.map((z) => convertGraphZone(z, String(block.id ?? 'graph'), startX, startY)),
    ...nodes.map((n) => convertGraphNode(n, startX, startY)),
    ...edges.map(convertGraphEdge),
  ];
}

// A UML compartment is one string, one member per line; older saves held an array (always empty in practice).
function compartmentText(value: unknown): string {
  if (typeof value === 'string') return value;
  return Array.isArray(value) ? value.map(String).join('\n') : '';
}

function convertUmlBlock(block: BlockRecord, d: BlockDimensions): ConvertedSceneObject {
  return {
    ...d,
    type: 'uml-class',
    rotation: 0,
    zIndex: 1,
    locked: false,
    hidden: false,
    anchorId: null,
    groupId: null,
    props: {
      ...storedProps(block, ['name', 'fields']),
      className: String(block.className || block.name || 'Class'),
      attributes: compartmentText(block.attributes ?? block.fields),
      methods: compartmentText(block.methods),
    },
  };
}

const asBool = (v: unknown): boolean => v === true;
const stringOr = (v: unknown, fallback: string): string => (typeof v === 'string' ? v : fallback);
const numberOr = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);

function convertNodeBlock(block: BlockRecord, d: BlockDimensions): ConvertedSceneObject {
  return {
    ...d,
    type: 'node',
    rotation: 0,
    zIndex: 1,
    locked: false,
    hidden: false,
    anchorId: null,
    groupId: null,
    props: {
      ...storedProps(block),
      label: String(block.label ?? d.id),
      shape: block.shape === 'rect' ? 'rect' : 'circle',
      fill: stringOr(block.fill, 'transparent'),
      stroke: stringOr(block.stroke, 'var(--text-1)'),
      strokeWidth: numberOr(block.strokeWidth, 0.4),
      textColor: stringOr(block.textColor, 'var(--text-1)'),
      fontSize: blockFontSize(block, 11),
      start: asBool(block.start),
      accept: asBool(block.accept),
    },
  };
}

// An editor edge keeps every prop it stored (weight, routing, markers, label style…); an AI connector has none.
function convertEdgeBlock(block: BlockRecord, d: BlockDimensions, stored = storedProps(block, ['from', 'to'])): ConvertedSceneObject {
  return {
    ...d,
    type: 'edge',
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    rotation: 0,
    zIndex: 4,
    locked: false,
    hidden: false,
    anchorId: null,
    groupId: null,
    props: {
      ...stored,
      sourceId: String(block.sourceId ?? block.from ?? ''),
      targetId: String(block.targetId ?? block.to ?? ''),
      sourcePort: block.sourcePort ?? null,
      targetPort: block.targetPort ?? null,
      directed: block.directed !== false,
      curvature: numberOr(block.curvature, 0),
      label: String(block.label ?? ''),
      stroke: stringOr(block.stroke, 'var(--text-1)'),
      strokeWidth: numberOr(block.strokeWidth, 0.5),
      dash: asBool(block.dash),
    },
  };
}

function convertConnectorBlock(block: BlockRecord, d: BlockDimensions): ConvertedSceneObject {
  return convertEdgeBlock(
    { ...block, sourceId: block.fromBlockId, targetId: block.toBlockId, directed: block.style !== 'line' },
    d,
    {}
  );
}

const IMAGE_FITS: readonly string[] = ['contain', 'cover', 'fill'];
const TEXT_ALIGNS: readonly string[] = ['left', 'center', 'right'];
const isOpacity = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1;

function convertMediaBlock(block: BlockRecord, d: BlockDimensions): ConvertedSceneObject {
  return {
    ...d,
    type: 'image',
    rotation: 0,
    zIndex: 1,
    locked: false,
    hidden: false,
    anchorId: null,
    groupId: null,
    props: {
      src: String(block.src || ''),
      fit: IMAGE_FITS.includes(block.fit as string) ? block.fit : 'contain',
      opacity: isOpacity(block.opacity) ? block.opacity : 1,
    },
  };
}

// Formulas are stored as richText with variant "formula" (the AI reads and edits the LaTeX as text); old files may use
// kind "formula". Sizes are the measured math, often under the 10 mm floor other blocks get.
function convertFormulaBlock(block: BlockRecord, d: BlockDimensions): ConvertedSceneObject {
  return {
    ...d,
    w: toMm(block.width, 24),
    h: toMm(block.height, 8),
    type: 'formula',
    rotation: 0,
    zIndex: 1,
    locked: false,
    hidden: false,
    anchorId: null,
    groupId: null,
    props: {
      latex: String(block.latex || block.body || ''),
      display: typeof block.display === 'boolean' ? block.display : block.kind === 'formula',
      fontSize: blockFontSize(block, 16),
    },
  };
}

// A stored line holds the editor's line props as its own keys (stroke, arrows, label, flips…); they are read back as
// written. A straight line has zero height, so no size floor.

function convertLineBlock(block: BlockRecord, d: BlockDimensions): ConvertedSceneObject {
  return {
    ...d,
    w: toMm(block.width, 50),
    h: toMm(block.height, 0),
    type: 'line',
    rotation: 0,
    zIndex: 4,
    locked: false,
    hidden: false,
    anchorId: null,
    groupId: null,
    props: storedProps(block),
  };
}

function convertTextBlock(block: BlockRecord, d: BlockDimensions): ConvertedSceneObject {
  return {
    ...d,
    type: 'text',
    rotation: 0,
    zIndex: 1,
    locked: false,
    hidden: false,
    anchorId: null,
    groupId: null,
    props: {
      text: resolveBlockText(block),
      fontSize: blockFontSize(block, 12),
      color: stringOr(block.color, 'var(--text-1)'),
      align: TEXT_ALIGNS.includes(block.align as string) ? block.align : 'left',
      ...(block.variant === 'sticky' ? { variant: 'sticky' } : {}),
      ...(typeof block.fill === 'string' && block.fill ? { fill: block.fill } : {}),
      ...(block.autoFit === false ? { autoFit: false } : {}),
      ...(typeof block.maxWidth === 'number' ? { maxWidth: toMm(block.maxWidth, 0) } : {}),
    },
  };
}

const MAX_TABLE_ROWS = 30;
const MAX_TABLE_COLS = 12;

const PT_TO_PX = 96 / 72;
const MIN_TABLE_W_MM = 8;

const MM_PER_PX = 25.4 / 96;

// Same rule as the editor's TableView auto-fit (natural width rounded up to half a mm, within the cap), so a table
// the editor fitted reads back at exactly its saved width and the scene needs no editor copy beside it.
function tableFit(block: BlockRecord, cells: string[][], cols: number, givenW: number): Record<string, unknown> & { w: number } {
  const fits = block.autoFit !== false && !validColWidths(block.colWidths, cols);
  if (!fits) return { w: givenW };
  const cap = typeof block.maxWidth === 'number' ? toMm(block.maxWidth, 0) : givenW;
  const naturalPx = minFitWidthPx(cells, cols, blockFontSize(block, 11) * PT_TO_PX);
  if (naturalPx <= 0) return { w: givenW, maxWidth: cap };
  const w = Math.min(Math.max(MIN_TABLE_W_MM, cap), Math.max(MIN_TABLE_W_MM, Math.ceil(naturalPx * MM_PER_PX * 2) / 2));
  return { w, maxWidth: cap };
}

function convertTableBlock(block: BlockRecord, d: BlockDimensions): ConvertedSceneObject {
  const header = Array.isArray(block.columns) ? block.columns.map(readLocalizedText) : [];
  const body = Array.isArray(block.rows)
    ? (block.rows as unknown[]).map((row) => (Array.isArray(row) ? row.map(readLocalizedText) : []))
    : [];
  const grid = (header.length > 0 ? [header, ...body] : body).slice(0, MAX_TABLE_ROWS);
  const cols = Math.min(MAX_TABLE_COLS, Math.max(1, ...grid.map((row) => row.length)));
  const cells = grid.map((row) => Array.from({ length: cols }, (_, c) => row[c] ?? ''));
  const { w, ...fit } = tableFit(block, cells, cols, d.w);
  return {
    ...d,
    w,
    type: 'table',
    rotation: 0,
    zIndex: 1,
    locked: false,
    hidden: false,
    anchorId: null,
    groupId: null,
    props: {
      rows: Math.max(1, cells.length),
      cols,
      cells,
      headerRow: header.length > 0,
      ...(validColWidths(block.colWidths, cols) ? { colWidths: block.colWidths } : {}),
      ...fit,
      ...(block.autoFit === false ? { autoFit: false } : {}),
      fontSize: blockFontSize(block, 12),
      color: stringOr(block.color, 'var(--text-1)'),
      fill: stringOr(block.fill, 'var(--ac-18)'),
      stroke: stringOr(block.stroke, 'var(--text-1)'),
      strokeWidth: numberOr(block.strokeWidth, 0.3),
    },
  };
}

type BlockConverter = (block: BlockRecord, d: BlockDimensions) => ConvertedSceneObject;

const BLOCK_CONVERTERS: Record<string, BlockConverter> = {
  umlClass: convertUmlBlock,
  'uml-class': convertUmlBlock,
  image: convertMediaBlock,
  pdf: convertMediaBlock,
  video: convertMediaBlock,
  formula: convertFormulaBlock,
  line: convertLineBlock,
  node: convertNodeBlock,
  shape: convertShapeBlock,
  edge: convertEdgeBlock,
  connector: convertConnectorBlock,
  data: (block, d) => (block.format === 'json' ? convertTextBlock(block, d) : convertTableBlock(block, d)),
};

export function convertSingleBlock(block: BlockRecord, fallbackId: string): ConvertedSceneObject[] {
  const kind = String(block.kind || 'richText');
  const d: BlockDimensions = {
    id: String(block.id || fallbackId),
    x: toMm(block.x, 20),
    y: toMm(block.y, 20),
    w: Math.max(10, toMm(block.width, 100)),
    h: Math.max(10, toMm(block.height, 50)),
  };

  if (kind === 'graph') return convertGraphBlock(block, d.x, d.y);
  const convert = kind === 'richText' && block.variant === 'formula' ? convertFormulaBlock : (BLOCK_CONVERTERS[kind] ?? convertTextBlock);
  return [{ ...convert(block, d), ...readCommonFields(block) }];
}
