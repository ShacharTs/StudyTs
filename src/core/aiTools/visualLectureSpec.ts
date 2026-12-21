import { checkVisualSpec } from '@core/validation/visualSpec/visualSpecJson';
import { isStepSpec } from '@core/validation/visualSpec/visualSpecKind';
import { flattenVisualElements } from '@core/validation/visualSpec/allVisualElements';
import { findLectureBoundsIssues, type LectureBoundsIssue } from '@core/validation/visualSpec/lectureBounds';
import { crossedEdges, lectureViewport } from '@core/validation/visualSpec/lectureGeometry';
import { findLayoutIssues, type LayoutIssue } from '@core/validation/visualSpec/visualSpecLayout';
import type { ClipVisualSpec, StepVisualSpec, VisualElementSpec, VisualSpec } from '@core/types/visualSpec';
import { contrastRatio, luminance, parseHexRgb, visualStyleWarnings } from './visualStyleWarnings';

export type VisualLectureSpecResult = { spec: VisualSpec } | { error: string };

export interface VisualSpecAuditSummary {
  steps: number;
  nodes: number;
  edges: number;
  collapsibles: number;
  contrast: 'ok';
  bounds: 'ok' | 'warning' | 'error';
  layoutWarnings?: string[];
  // Non-blocking style hints (step depth, timing, contrast, type size, math hygiene, plain boxes).
  styleWarnings?: string[];
  anchors: 'ok';
}

const EDGE_KINDS = new Set(['line', 'polyline', 'path']);
const NON_NODE_KINDS = new Set(['defs', 'linearGradient', 'radialGradient', 'stop', 'pattern', 'clipPath', 'mask', 'marker', 'tspan']);
const TEXT_KINDS = new Set(['text', 'math', 'bubble', 'tspan']);
const URL_REF_ATTRS = ['fill', 'stroke', 'filter', 'clipPath', 'clip-path', 'mask', 'markerStart', 'markerMid', 'markerEnd', 'marker-start', 'marker-mid', 'marker-end'];

function elementUrlAnchorProblems(el: VisualElementSpec, ids: Set<string>): string[] {
  const problems: string[] = [];
  for (const key of URL_REF_ATTRS) {
    const val = el.attrs[key] ?? el.style?.[key];
    if (typeof val !== 'string') continue;
    const match = /^url\(#([^)]+)\)$/.exec(val.trim());
    if (match && !ids.has(match[1])) {
      problems.push(`element "${el.id}" (${key}): missing anchor/def reference "#${match[1]}"`);
    }
  }
  return problems;
}

function elementBuilderAnchorProblems(el: VisualElementSpec, ids: Set<string>): string[] {
  const problems: string[] = [];
  if (el.builder?.parent && !ids.has(el.builder.parent)) {
    problems.push(`element "${el.id}" (builder.parent): missing parent anchor "${el.builder.parent}"`);
  }
  const link = el.builder?.link;
  if (link && !ids.has(link.from)) {
    problems.push(`element "${el.id}" (builder.link.from): missing link anchor "${link.from}"`);
  }
  if (link && !ids.has(link.to)) {
    problems.push(`element "${el.id}" (builder.link.to): missing link anchor "${link.to}"`);
  }
  return problems;
}

function singleStepLabelProblems(step: StepVisualSpec['steps'][number]): string[] {
  const labels = new Set(Object.keys(step.labels ?? {}));
  const problems: string[] = [];
  for (const tween of step.tweens) {
    if (typeof tween.at !== 'string') continue;
    const match = /^([A-Za-z][\w-]*)(?:[+-]=\d+(?:\.\d+)?)?$/.exec(tween.at);
    if (match && !labels.has(match[1])) {
      problems.push(`step "${step.id}" (tween.at): missing step label anchor "${match[1]}"`);
    }
  }
  return problems;
}

function anchorProblems(spec: VisualSpec, elements: VisualElementSpec[]): string[] {
  const ids = new Set<string>();
  for (const el of elements) {
    ids.add(el.id);
    if (typeof el.attrs.id === 'string' && el.attrs.id) ids.add(el.attrs.id);
  }
  const problems = elements.flatMap((el) => [...elementUrlAnchorProblems(el, ids), ...elementBuilderAnchorProblems(el, ids)]);
  if (!isStepSpec(spec)) return problems;
  return [...problems, ...spec.steps.flatMap(singleStepLabelProblems)];
}

function firstDefined(...values: unknown[]): unknown {
  return values.find((v) => v !== undefined && v !== null);
}

function isNonePaint(value: unknown): boolean {
  const normalized = String(value ?? 'none').trim().toLowerCase();
  return normalized === 'none' || normalized === 'transparent';
}

function bgContrastProblem(id: string, fgRaw: string, fgRgb: [number, number, number], bgRaw: unknown): string | null {
  if (typeof bgRaw !== 'string') {
    if (luminance(fgRgb) < 0.04) {
      return `element "${id}" (contrast): dark text "${fgRaw}" on dark stage "#090b10" lacks readable contrast`;
    }
    return null;
  }
  const bgRgb = parseHexRgb(bgRaw);
  if (!bgRgb || contrastRatio(fgRgb, bgRgb) >= 3) return null;
  const ratio = contrastRatio(fgRgb, bgRgb).toFixed(1);
  return `element "${id}" (contrast): unreadable contrast (${ratio}:1 < 3:1) for "${fgRaw}" on "${bgRaw}"`;
}

function elementContrastProblem(el: VisualElementSpec): string | null {
  if (!TEXT_KINDS.has(el.kind)) return null;
  const style: Partial<NonNullable<VisualElementSpec['style']>> = el.style ?? {};
  const fgRaw = firstDefined(style.color, style.fill, el.attrs.fill, el.attrs.color);
  if (typeof fgRaw !== 'string') return null;
  if (isNonePaint(fgRaw) && isNonePaint(firstDefined(style.stroke, el.attrs.stroke))) {
    return `element "${el.id}" (fill/stroke): text has transparent/none fill and no visible stroke`;
  }
  const fgRgb = parseHexRgb(fgRaw);
  if (!fgRgb) return null;
  const bgRaw = firstDefined(style.background, style.backgroundColor, el.attrs.background);
  return bgContrastProblem(el.id, fgRaw, fgRgb, bgRaw);
}

function contrastProblems(elements: VisualElementSpec[]): string[] {
  return elements.map(elementContrastProblem).filter((msg): msg is string => msg !== null);
}

function clipDiagnostic(spec: ClipVisualSpec, issue: LayoutIssue): LectureBoundsIssue['diagnostic'] {
  if (!issue.measurement) return undefined;
  const { box, viewport, seconds } = issue.measurement;
  const [elementId] = issue.ids;
  const motionIds = spec.motions.filter((motion) => motion.timing.startTime <= seconds && motion.targets.includes(elementId)).map((motion) => motion.id);
  return { elementId, box, viewport, estimatedText: false, edges: crossedEdges(box, viewport, 0), pose: `t=${seconds} s`, tweens: [], motionIds };
}

function boundsIssues(spec: VisualSpec): LectureBoundsIssue[] {
  const viewport = lectureViewport(spec.viewBox);
  if (!viewport) {
    return [{ kind: 'camera', message: `spec.viewBox "${spec.viewBox}" needs four finite numbers with positive width and height.` }];
  }
  if (isStepSpec(spec)) return findLectureBoundsIssues(spec, viewport);
  return findLayoutIssues(spec, true).flatMap((issue) => issue.kind === 'outside' || issue.kind === 'partlyOutside'
    ? [{ kind: 'clip', message: `${issue.message} (${spec.viewBox})`, diagnostic: clipDiagnostic(spec, issue) }]
    : []);
}

function animationProblems(spec: VisualSpec): string[] {
  if (!isStepSpec(spec)) return [];
  const hasAnimations = spec.steps.some((step) => step.tweens.length > 0) || (spec.lessonTweens ?? []).length > 0;
  return hasAnimations ? [] : ['spec.steps[*].tweens is empty (include at least one animation tween)'];
}

const LATEX_MARKER_PATTERN = /(?:\$[^$]+\$|\\\[[\s\S]+\\\]|\\\([\s\S]+\\\)|\\[A-Za-z]+)/;

function elementLatexProblem(el: VisualElementSpec): string | null {
  if ((el.kind === 'text' || el.kind === 'tspan') && typeof el.content === 'string' && LATEX_MARKER_PATTERN.test(el.content)) {
    return `element "${el.id}" (kind): SVG <text> does not render LaTeX; use kind "math" with attrs {x, y, width, height} and "$...$" content`;
  }
  if ((el.kind === 'math' || el.kind === 'bubble') && !(Number(el.attrs.width) > 0 && Number(el.attrs.height) > 0)) {
    return `element "${el.id}" (attrs.width/height): kind "${el.kind}" requires positive finite width and height`;
  }
  return null;
}

// KaTeX prints \" inside \text{...} literally, so a quoted label shows stray backslashes.
const ESCAPED_QUOTE_IN_TEXT = /\\text\{[^}]*\\"/;

function escapedQuoteProblem(el: VisualElementSpec): string | null {
  return typeof el.content === 'string' && ESCAPED_QUOTE_IN_TEXT.test(el.content)
    ? `element "${el.id}" (content): \\" inside \\text{...} renders literally; use \\texttt{...} or \\textbf{...} without escaped quotes`
    : null;
}

function latexProblems(elements: VisualElementSpec[]): string[] {
  return elements.flatMap((el) => [elementLatexProblem(el), escapedQuoteProblem(el)]).filter((msg): msg is string => msg !== null);
}

function isManagedText(el: VisualElementSpec, managedIds: Set<string>): boolean {
  const opacity = el.style?.opacity ?? el.attrs.opacity;
  return opacity === 0 || opacity === '0' || managedIds.has(el.id);
}

function managedStepIds(spec: VisualSpec): Set<string> {
  const managed = new Set<string>();
  if (!isStepSpec(spec)) return managed;
  for (const step of spec.steps) {
    for (const id of [...(step.enter ?? []), ...(step.exit ?? [])]) managed.add(id);
  }
  return managed;
}

function textCoordKey(el: VisualElementSpec, managed: Set<string>): string | null {
  if ((el.kind !== 'text' && el.kind !== 'bubble' && el.kind !== 'math') || isManagedText(el, managed)) return null;
  const x = Number(el.attrs.x);
  const y = Number(el.attrs.y);
  return Number.isFinite(x) && Number.isFinite(y) ? `${Math.round(x)}:${Math.round(y)}` : null;
}

function stackedTextProblems(spec: VisualSpec, elements: VisualElementSpec[]): string[] {
  const managed = managedStepIds(spec);
  const byCoord = new Map<string, string>();
  const problems: string[] = [];
  for (const el of elements) {
    const key = textCoordKey(el, managed);
    if (!key) continue;
    const first = byCoord.get(key);
    if (first) problems.push(`elements "${first}" and "${el.id}" (attrs.x/y): stacked ${el.kind} layers at (${el.attrs.x}, ${el.attrs.y})`);
    else byCoord.set(key, el.id);
  }
  return problems;
}

function guardrailProblems(spec: VisualSpec, bounds: LectureBoundsIssue[]): string[] {
  const elements = isStepSpec(spec) ? flattenVisualElements(spec.elements) : spec.elements;
  if (elements.length === 0) return ['spec.elements is empty (include at least one element)'];
  return [
    ...animationProblems(spec),
    ...anchorProblems(spec, elements),
    ...contrastProblems(elements),
    ...latexProblems(elements),
    ...stackedTextProblems(spec, elements),
    ...bounds.map((issue) => issue.message),
  ];
}

export function auditVisualSpec(spec: VisualSpec): VisualSpecAuditSummary {
  const elements = isStepSpec(spec) ? flattenVisualElements(spec.elements) : spec.elements;
  const edges = elements.filter((el) => EDGE_KINDS.has(el.kind) || Boolean(el.builder?.link)).length;
  const collapsibles = elements.filter((el) => el.kind === 'g' || Boolean(el.children?.length)).length;
  const nodes = elements.filter((el) => !EDGE_KINDS.has(el.kind) && !NON_NODE_KINDS.has(el.kind) && el.kind !== 'g').length;
  const steps = isStepSpec(spec) ? spec.steps.length : spec.motions.length;
  const issues = boundsIssues(spec);
  const warnings = issues.filter((issue) => issue.kind === 'margin').slice(0, 3).map((issue) => issue.message);
  const bounds = issues.some((issue) => issue.kind !== 'margin') ? 'error' : warnings.length ? 'warning' : 'ok';
  const styleWarnings = visualStyleWarnings(spec);
  return {
    steps, nodes, edges, collapsibles, contrast: 'ok', bounds, anchors: 'ok',
    ...(warnings.length ? { layoutWarnings: warnings } : {}),
    ...(styleWarnings.length ? { styleWarnings } : {}),
  };
}

export function buildVisualLectureSpec(args: Record<string, unknown>): VisualLectureSpecResult {
  if (args.spec === undefined) return { error: 'spec is required. Provide a native VisualSpec.' };
  const checked = checkVisualSpec(args.spec);
  if (checked.spec && isStepSpec(checked.spec)) {
    if (checked.spec.steps.length === 0) {
      return { error: 'Invalid visual lecture: spec.steps is empty (provide at least one step)' };
    }
    if (flattenVisualElements(checked.spec.elements).length === 0) {
      return { error: 'Invalid visual lecture: spec.elements is empty (include at least one element)' };
    }
  }
  if (!checked.spec || checked.problems.length > 0) {
    return { error: `Invalid visual lecture: ${checked.problems.join('; ')}` };
  }
  const bounds = boundsIssues(checked.spec).filter((issue) => issue.kind !== 'margin').slice(0, 6);
  const guardrails = guardrailProblems(checked.spec, bounds);
  if (guardrails.length > 0) {
    const diagnostics = bounds.flatMap((issue) => issue.diagnostic ?? []);
    const details = diagnostics.length ? `\nBounds diagnostics: ${JSON.stringify(diagnostics)}` : '';
    return { error: `Invalid visual lecture: ${guardrails.join('; ')}${details}` };
  }
  return { spec: checked.spec };
}
