import type { EffectTone, ObjectKind } from '../objectKinds';
import type { BuilderShape } from '../../types/visualSpec';

// The only copy of the pack contract. The validator reads these tables; a later loader or import UI reuses them.

export const PACK_FORMAT_VERSION = 1;

export const PACK_COLORS = ['blue', 'purple', 'orange', 'green', 'pink'] as const;
export type PackColor = (typeof PACK_COLORS)[number];

// A pack names a colour role; the svg never carries a colour value of its own.
export const PACK_COLOR_TOKENS: Record<PackColor, string> = {
  blue: 'var(--viz-blue)',
  purple: 'var(--viz-purple)',
  orange: 'var(--viz-orange)',
  green: 'var(--accent-green)',
  pink: 'var(--viz-pink)',
};

export const PACK_LABEL_SLOTS = ['center', 'below', 'top', 'left', 'right', 'none'] as const;
export const PACK_SECOND_LABEL_SLOTS = ['below', 'left'] as const;

export const PACK_EFFECT_TONES: readonly EffectTone[] = ['fill', 'flow', 'zig', 'look'];

export const PACK_EASINGS = ['linear', 'easeInQuad', 'easeOutQuad', 'easeInOutQuad', 'easeInOutSine'] as const;
type PackEasing = (typeof PACK_EASINGS)[number];

// Property ranges an effect may tween; anything outside these is rejected at validation.
export const PACK_ANIME_RANGES = {
  translateX: [-400, 400],
  translateY: [-400, 400],
  rotate: [-360, 360],
  scale: [0, 4],
  opacity: [0, 1],
} as const;
export const PACK_LIMITS = {
  idChars: { min: 2, max: 40 },
  labelChars: 40,
  // Descriptions are full sentences.
  sentenceChars: 200,
  iconChars: 40,
  objects: { min: 1, max: 64 },
  effects: { min: 0, max: 16 },
  objectSize: [0.02, 0.95] as const,
  lines: [1, 4] as const,
  strokeWidth: [0, 8] as const,
  labelPrefixChars: 8,
  listItems: 8,
  keywordChars: 40,
  duration: [100, 5000] as const,
  animeValues: { min: 2, max: 5 },
  outlinePoints: { min: 3, max: 32 },
  anchors: { min: 0, max: 8 },
  viewUnits: [1, 1000] as const,
  svgChars: 2000,
  svgPrimitives: 12,
  svgDepth: 2,
  pathChars: 600,
} as const;

export const PACK_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const PACK_ISSUE_CODES = [
  'bad-id',
  'duplicate-id',
  'unknown-field',
  'too-many',
  'bad-label',
  'bad-size',
  'bad-enum',
  'bad-shape',
  'bad-value',
  'bad-effect',
  'svg-syntax',
  'svg-too-big',
  'svg-tag',
  'svg-attr',
  'svg-forbidden',
  'svg-path',
  'svg-token',
  'svg-colour',
] as const;
export type PackIssueCode = (typeof PACK_ISSUE_CODES)[number];

export interface StylePackIssue {
  path: string;
  code: PackIssueCode;
  message: string;
}

// An issue found while loading one source file (a pack or a category).
export interface PackLoadIssue extends StylePackIssue {
  file: string;
}

// The error text for a failed registry load: a heading (singular or plural noun) and one line per issue.
export function formatLoadIssues(issues: readonly PackLoadIssue[], noun: { one: string; many: string }): string {
  const lines = issues.map((issue) => `  ${issue.file} ${issue.path}: ${issue.message}`);
  return [`Invalid ${issues.length === 1 ? noun.one : noun.many} (${issues.length}):`, ...lines].join('\n');
}

export type LocalizedLabel = { en: string } & Record<string, string | undefined>;

interface PackObjectSize {
  w: number;
  h: number;
}

export const PACK_STROKE_SCALINGS = ['fixed', 'scaled'] as const;
type PackStrokeScaling = (typeof PACK_STROKE_SCALINGS)[number];

// Natural drawing size in the svg's own units; the host scales it to the placed box.
interface PackView {
  w: number;
  h: number;
}

// Hit and boundary geometry in 0..1 of the placed box. A polygon's points are in the same space.
type PackOutline = 'rect' | 'ellipse' | { polygon: [number, number][] };

// A connector port on the box: (x, y) in 0..1 of the box, (nx, ny) the outward normal.
interface PackAnchor {
  id: string;
  x: number;
  y: number;
  nx: number;
  ny: number;
}

export const PACK_DASHES = ['none', 'dashed', 'dotted'] as const;
// Colour roles plus none; a token name, never a colour value.
export const PACK_STYLE_PAINTS = [...PACK_COLORS, 'none'] as const;

export interface PackObjectStyle {
  fill?: PackColor | 'none';
  stroke?: PackColor | 'none';
  strokeWidth?: number;
  dash?: (typeof PACK_DASHES)[number];
}

export interface PackObjectDef {
  id: string;
  label: LocalizedLabel;
  category?: string;
  size: PackObjectSize;
  kind: ObjectKind;
  color?: PackColor;
  // Template drawn around (0,0). Tokens: {w} {h} {hw} {hh} {y3a} {y3b} {x4b} {inner}.
  svg?: string;
  // Alias of an existing TS preset; a preset object is never redrawn from svg.
  preset?: BuilderShape;
  // Natural drawing size in svg units; the placed box is used when absent.
  view?: PackView;
  // 'fixed' keeps the stroke width at its set value however the box is scaled.
  strokeScaling?: PackStrokeScaling;
  outline?: PackOutline;
  anchors?: PackAnchor[];
  labelAt?: (typeof PACK_LABEL_SLOTS)[number];
  label2At?: (typeof PACK_SECOND_LABEL_SLOTS)[number];
  // Number of label slots (1 to 4), 20l.
  lines?: number;
  // Prefix drawn in the label, not in the svg (for example the guillemets of an interface), 20l.
  labelPrefix?: string;
  // Canvas ids and MCP names that resolve to this object, 20l.
  aliases?: string[];
  // Look this object starts with; it replaces the pack's base style, an svg attribute still wins.
  defaultStyle?: PackObjectStyle;
  // Arrow objects take a start and an end label, 20l F7.
  endLabels?: boolean;
  keywords?: string[];
}

interface PackAnime {
  translateX?: number[];
  translateY?: number[];
  rotate?: number[];
  scale?: number[];
  opacity?: number[];
  easing?: PackEasing;
}

export interface PackEffectDef {
  id: string;
  label: LocalizedLabel;
  description: LocalizedLabel;
  kinds: ObjectKind[];
  duration: number;
  icon: string;
  tone: EffectTone;
  anime: PackAnime;
}

export interface StylePackFile {
  format: typeof PACK_FORMAT_VERSION;
  id: string;
  name: LocalizedLabel;
  // Id of a shipped category file; resolved by the category registry, not here.
  category: string;
  color: PackColor;
  objects: PackObjectDef[];
  effects?: PackEffectDef[];
  // Style variant id applied when an object does not name one, 20l.
  defaultStyle?: string;
}
