import type { ObjectType } from '@canvasStore';
import { MARKER_KINDS, ROUTINGS, DEFAULT_LABEL_PT } from '../connectors/connectorGeometry';

type FieldGroup = 'General' | 'Behavior' | 'Text' | 'Appearance' | 'Transform';

// `label` is an i18n key resolved by the panel via val({ key }), not display text.
interface Base {
  key: string;
  label: string;
  group: FieldGroup;
  core?: boolean;
}

export type FieldSpec =
  | (Base & { kind: 'text'; placeholder?: string })
  | (Base & { kind: 'textarea'; placeholder?: string })
  | (Base & { kind: 'number'; min?: number; max?: number; default?: number; step?: number })
  | (Base & { kind: 'select'; options: string[]; default?: string })
  | (Base & { kind: 'color'; default: string; allowNone?: boolean })
  | (Base & { kind: 'checkbox'; default?: boolean });

const F = 'canvasBlocks.fields.';

const TRANSFORM_SCHEMA: FieldSpec[] = [
  { kind: 'number', key: 'x', label: `${F}xMm`, group: 'Transform', core: true },
  { kind: 'number', key: 'y', label: `${F}yMm`, group: 'Transform', core: true },
  { kind: 'number', key: 'w', label: `${F}wMm`, group: 'Transform', core: true, min: 5 },
  { kind: 'number', key: 'h', label: `${F}hMm`, group: 'Transform', core: true, min: 5 },
  { kind: 'number', key: 'rotation', label: `${F}rotate`, group: 'Transform', core: true },
  { kind: 'number', key: 'zIndex', label: `${F}layer`, group: 'Transform', core: true, min: 1, max: 3 },
];

const NODE_SCHEMA: FieldSpec[] = [
  { kind: 'select', key: 'shape', label: `${F}shape`, group: 'General', options: ['circle', 'rect'], default: 'circle' },
  { kind: 'checkbox', key: 'start', label: `${F}start`, group: 'Behavior' },
  { kind: 'checkbox', key: 'accept', label: `${F}accept`, group: 'Behavior' },
  { kind: 'checkbox', key: 'selfLoop', label: `${F}selfLoop`, group: 'Behavior' },
  { kind: 'text', key: 'label', label: `${F}label`, group: 'Text' },
  { kind: 'number', key: 'fontSize', label: `${F}fontPt`, group: 'Text', min: 6, default: 11 },
  { kind: 'color', key: 'textColor', label: `${F}textColor`, group: 'Text', default: 'var(--text-1)' },
  { kind: 'color', key: 'fill', label: `${F}fill`, group: 'Appearance', default: 'var(--shape-fill)' },
  { kind: 'color', key: 'stroke', label: `${F}stroke`, group: 'Appearance', default: 'var(--text-1)' },
  { kind: 'number', key: 'strokeWidth', label: `${F}strokeMm`, group: 'Appearance', min: 0, default: 0.4, step: 0.1 },
];

const SHAPE_SCHEMA: FieldSpec[] = [
  {
    kind: 'select', key: 'shape', label: `${F}kind`, group: 'General', default: 'rect',
    options: ['rect', 'rounded', 'ellipse', 'diamond', 'triangle', 'pentagon', 'hexagon', 'star', 'callout', 'terminator', 'parallelogram', 'cylinder', 'server', 'router', 'switch', 'firewall', 'pc', 'cloud', 'hub', 'decision', 'interface', 'package', 'actor', 'fork'],
  },
  { kind: 'text', key: 'label', label: `${F}label`, group: 'Text' },
  { kind: 'number', key: 'fontSize', label: `${F}fontPt`, group: 'Text', min: 6, default: 11 },
  { kind: 'color', key: 'labelColor', label: `${F}textColor`, group: 'Text', default: 'var(--text-1)' },
  { kind: 'color', key: 'fill', label: `${F}fill`, group: 'Appearance', default: 'var(--shape-fill)' },
  { kind: 'color', key: 'stroke', label: `${F}stroke`, group: 'Appearance', default: 'var(--text-1)' },
  { kind: 'number', key: 'strokeWidth', label: `${F}strokeMm`, group: 'Appearance', min: 0, default: 0.4, step: 0.1 },
  { kind: 'select', key: 'strokeStyle', label: `${F}lineStyle`, group: 'Appearance', options: ['solid', 'dashed', 'dotted'], default: 'solid' },
  { kind: 'number', key: 'opacity', label: `${F}opacity`, group: 'Appearance', min: 0, max: 1, default: 1, step: 0.1 },
  { kind: 'number', key: 'radius', label: `${F}radiusMm`, group: 'Appearance', min: 0, default: 3 },
  { kind: 'checkbox', key: 'doubleStroke', label: `${F}doubleStroke`, group: 'Appearance' },
  { kind: 'number', key: 'tailX', label: `${F}calloutTail`, group: 'Appearance', min: 0.05, max: 0.95, default: 0.2, step: 0.05 },
];

const LINE_SCHEMA: FieldSpec[] = [
  { kind: 'text', key: 'label', label: `${F}label`, group: 'Text' },
  { kind: 'number', key: 'labelFontSize', label: `${F}labelPt`, group: 'Text', min: 4, default: DEFAULT_LABEL_PT },
  { kind: 'color', key: 'labelColor', label: `${F}labelColor`, group: 'Text', default: 'var(--text-1)' },
  { kind: 'select', key: 'routing', label: `${F}routing`, group: 'Behavior', options: [...ROUTINGS], default: 'straight' },
  { kind: 'select', key: 'markerStart', label: `${F}startTerminal`, group: 'Behavior', options: [...MARKER_KINDS], default: 'none' },
  { kind: 'select', key: 'markerEnd', label: `${F}endTerminal`, group: 'Behavior', options: [...MARKER_KINDS], default: 'filled' },
  { kind: 'number', key: 'curvature', label: `${F}curveMm`, group: 'Behavior', default: 0 },
  { kind: 'color', key: 'stroke', label: `${F}stroke`, group: 'Appearance', default: 'var(--text-1)' },
  { kind: 'number', key: 'strokeWidth', label: `${F}strokeMm`, group: 'Appearance', min: 0.1, default: 0.5, step: 0.1 },
  { kind: 'select', key: 'strokeStyle', label: `${F}lineStyle`, group: 'Appearance', options: ['solid', 'dashed', 'dotted'], default: 'solid' },
];

const EDGE_ONLY_HIDDEN_TRANSFORM_KEYS = new Set(['x', 'y', 'w', 'h', 'rotation']);
const BOUND_EDGE_TRANSFORM_SCHEMA: FieldSpec[] = TRANSFORM_SCHEMA.filter(
  (f) => !EDGE_ONLY_HIDDEN_TRANSFORM_KEYS.has(f.key)
);

const FORMULA_SCHEMA: FieldSpec[] = [
  { kind: 'textarea', key: 'latex', label: `${F}latex`, group: 'Text', placeholder: 'x^2 + y^2 = r^2' },
  { kind: 'checkbox', key: 'display', label: `${F}displayMode`, group: 'Text' },
  { kind: 'number', key: 'fontSize', label: `${F}fontPx`, group: 'Text', min: 8, default: 16 },
];

const IMAGE_SCHEMA: FieldSpec[] = [
  { kind: 'select', key: 'fit', label: `${F}fit`, group: 'Appearance', options: ['contain', 'cover', 'fill'], default: 'contain' },
  { kind: 'number', key: 'opacity', label: `${F}opacity`, group: 'Appearance', min: 0, max: 1, default: 1, step: 0.1 },
];

const TEXT_SCHEMA: FieldSpec[] = [
  { kind: 'textarea', key: 'text', label: `${F}textMath`, group: 'Text', placeholder: 'Enter text or $x^2$' },
  { kind: 'number', key: 'fontSize', label: `${F}fontPt`, group: 'Text', min: 6, default: 12 },
  { kind: 'color', key: 'color', label: `${F}textColor`, group: 'Text', default: 'var(--text-1)' },
  { kind: 'select', key: 'align', label: `${F}align`, group: 'Text', options: ['left', 'center', 'right'], default: 'left' },
  { kind: 'color', key: 'fill', label: `${F}background`, group: 'Appearance', default: 'transparent', allowNone: true },
  { kind: 'checkbox', key: 'autoFit', label: `${F}autoFitSize`, group: 'Text', default: true },
];

const UML_CLASS_SCHEMA: FieldSpec[] = [
  { kind: 'text', key: 'className', label: `${F}className`, group: 'Text' },
  { kind: 'textarea', key: 'attributes', label: `${F}attributes`, group: 'Text', placeholder: '- field: Type' },
  { kind: 'textarea', key: 'methods', label: `${F}methods`, group: 'Text', placeholder: '+ method(): Type' },
  { kind: 'color', key: 'fill', label: `${F}fill`, group: 'Appearance', default: 'var(--bg-secondary)' },
  { kind: 'color', key: 'stroke', label: `${F}stroke`, group: 'Appearance', default: 'var(--text-1)' },
  { kind: 'number', key: 'strokeWidth', label: `${F}strokeMm`, group: 'Appearance', min: 0, default: 0.4, step: 0.1 },
];

const TABLE_SCHEMA: FieldSpec[] = [
  { kind: 'number', key: 'rows', label: `${F}rows`, group: 'General', min: 1, max: 30, default: 2 },
  { kind: 'number', key: 'cols', label: `${F}columns`, group: 'General', min: 1, max: 12, default: 3 },
  { kind: 'checkbox', key: 'headerRow', label: `${F}headerRow`, group: 'General', default: true },
  { kind: 'number', key: 'fontSize', label: `${F}fontPt`, group: 'Text', min: 6, default: 11 },
  { kind: 'color', key: 'color', label: `${F}textColor`, group: 'Text', default: 'var(--text-1)' },
  { kind: 'color', key: 'fill', label: `${F}headerFill`, group: 'Appearance', default: 'var(--ac-18)' },
  { kind: 'color', key: 'stroke', label: `${F}stroke`, group: 'Appearance', default: 'var(--text-1)' },
  { kind: 'number', key: 'strokeWidth', label: `${F}strokeMm`, group: 'Appearance', min: 0, default: 0.3, step: 0.1 },
  { kind: 'checkbox', key: 'autoFit', label: `${F}autoFitSize`, group: 'Text', default: true },
];

export const SCHEMAS: Partial<Record<ObjectType, FieldSpec[]>> = {
  node: [...NODE_SCHEMA, ...TRANSFORM_SCHEMA],
  shape: [...SHAPE_SCHEMA, ...TRANSFORM_SCHEMA],
  line: [...LINE_SCHEMA, ...TRANSFORM_SCHEMA],
  edge: [...LINE_SCHEMA, ...TRANSFORM_SCHEMA],
  formula: [...FORMULA_SCHEMA, ...TRANSFORM_SCHEMA],
  image: [...IMAGE_SCHEMA, ...TRANSFORM_SCHEMA],
  text: [...TEXT_SCHEMA, ...TRANSFORM_SCHEMA],
  'uml-class': [...UML_CLASS_SCHEMA, ...TRANSFORM_SCHEMA],
  table: [...TABLE_SCHEMA, ...TRANSFORM_SCHEMA],
};

export const BOUND_EDGE_SCHEMA: FieldSpec[] = [...LINE_SCHEMA, ...BOUND_EDGE_TRANSFORM_SCHEMA];
