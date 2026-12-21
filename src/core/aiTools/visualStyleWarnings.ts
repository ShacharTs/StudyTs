import { flattenVisualElements } from '@core/validation/visualSpec/allVisualElements';
import { lectureViewport } from '@core/validation/visualSpec/lectureGeometry';
import { isStepSpec } from '@core/validation/visualSpec/visualSpecKind';
import { measureStepTweensMs } from '@core/visualTimeline/stepTweenTiming';
import type { StepVisualSpec, VisualElementSpec, VisualSpec } from '@core/types/visualSpec';

/**
 * Non-blocking style checks for authored lectures. They never reject a spec; they only return short hints that the
 * save result reports next to the audit, so clean reference scenes keep saving unchanged.
 */

type Rgb = [number, number, number];

const MIN_STEPS = 5;
const RICH_SCENE_ELEMENTS = 12;
// Readable floor in a 800-unit-wide viewBox; scaled by the actual viewBox width.
const MIN_FONT_UNITS = 16;
const REFERENCE_WIDTH = 800;
const DEAD_PAUSE_RATIO = 0.5;
const MIN_TEXT_CONTRAST = 4.5;
const STAGE_RGB: Rgb = [0, 0, 0];
const MAX_PER_RULE = 2;
const MAX_WARNINGS = 6;
const TEXT_KINDS = new Set(['text', 'tspan', 'math', 'bubble']);
const SHAPE_KINDS = new Set(['rect', 'circle', 'ellipse', 'path', 'polygon', 'polyline', 'line']);
// A lone variable (X, q0, x_1) or a set/relation symbol written as plain SVG text instead of kind "math".
const MATH_SYMBOL_TEXT = /^[A-Za-z](?:_?\{?\w{1,3}\}?)?$|[∈∉⊆⊂⊇⊃∪∩≤≥≠∀∃∅∑Σ]/u;

export function parseHexRgb(raw: string): Rgb | null {
  const hex = raw.trim().toLowerCase();
  const short = /^#([0-9a-f]{3})$/.exec(hex);
  if (short) {
    const [r, g, b] = short[1].split('').map((c) => parseInt(c + c, 16));
    return [r, g, b];
  }
  const full = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/.exec(hex);
  if (full) {
    const n = parseInt(full[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+\s*)?\)$/.exec(hex);
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null;
}

export function luminance([r, g, b]: Rgb): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function stepDepthWarnings(spec: StepVisualSpec, elementCount: number): string[] {
  if (spec.steps.length >= MIN_STEPS || elementCount < RICH_SCENE_ELEMENTS) return [];
  return [`scene (steps): ${spec.steps.length} steps for ${elementCount} elements; break the process into 5–8 clear steps`];
}

function stepTimingWarning(step: StepVisualSpec['steps'][number], elements: readonly VisualElementSpec[]): string | null {
  if (!step.durationMs || step.tweens.length === 0) return null;
  const end = measureStepTweensMs(step.tweens, step.labels, 1, elements);
  if (end > step.durationMs + 1) {
    return `step "${step.id}" (timing): tweens end at ${Math.round(end)} ms, past durationMs ${step.durationMs}`;
  }
  const looping = step.tweens.some((tween) => tween.params.loop === true);
  if (!looping && end < step.durationMs * DEAD_PAUSE_RATIO) {
    return `step "${step.id}" (timing): motion ends at ${Math.round(end)} of ${step.durationMs} ms; spread tweens to avoid a dead pause`;
  }
  return null;
}

function timingWarnings(spec: StepVisualSpec): string[] {
  return spec.steps.map((step) => stepTimingWarning(step, spec.elements)).filter((msg): msg is string => msg !== null);
}

function fontUnits(el: VisualElementSpec): number | null {
  const raw = el.style?.fontSize ?? el.attrs.fontSize ?? el.attrs['font-size'];
  if (typeof raw === 'number') return raw;
  if (typeof raw !== 'string' || !/^\d+(?:\.\d+)?(?:px)?$/.test(raw.trim())) return null;
  return Number.parseFloat(raw);
}

function fontWarnings(spec: VisualSpec, elements: VisualElementSpec[]): string[] {
  const width = lectureViewport(spec.viewBox)?.w ?? REFERENCE_WIDTH;
  const floor = MIN_FONT_UNITS * (width / REFERENCE_WIDTH);
  return elements.flatMap((el) => {
    const size = TEXT_KINDS.has(el.kind) ? fontUnits(el) : null;
    return size !== null && size < floor
      ? [`element "${el.id}" (fontSize): ${size} is small for this viewBox; use 22–28 for titles/explanations, 18–22 for code/captions`]
      : [];
  });
}

function textColour(el: VisualElementSpec): string | null {
  const hasBackground = [el.style?.background, el.style?.backgroundColor, el.attrs.background].some((v) => v !== undefined);
  if (hasBackground) return null;
  const raw = [el.style?.color, el.style?.fill, el.attrs.fill, el.attrs.color].find((v) => typeof v === 'string');
  return typeof raw === 'string' ? raw : null;
}

function contrastWarnings(elements: VisualElementSpec[]): string[] {
  return elements.flatMap((el) => {
    const raw = TEXT_KINDS.has(el.kind) ? textColour(el) : null;
    const rgb = raw ? parseHexRgb(raw) : null;
    if (!rgb) return [];
    const ratio = contrastRatio(rgb, STAGE_RGB);
    return ratio < MIN_TEXT_CONTRAST
      ? [`element "${el.id}" (contrast): "${raw}" is ${ratio.toFixed(1)}:1 on the black stage; use #ffffff or var(--color-ink)`]
      : [];
  });
}

function plainBoxWarnings(elements: VisualElementSpec[]): string[] {
  const shapes = elements.filter((el) => SHAPE_KINDS.has(el.kind) && !el.builder?.link);
  const rects = shapes.filter((el) => el.kind === 'rect').length;
  return rects >= 4 && rects * 2 > shapes.length
    ? [`scene (shapes): ${rects} of ${shapes.length} shapes are rect; prefer purpose-built geometry (paths, rings, lenses, markers, icons)`]
    : [];
}

function mathTextWarnings(elements: VisualElementSpec[]): string[] {
  return elements.flatMap((el) => {
    const text = (el.kind === 'text' || el.kind === 'tspan') && typeof el.content === 'string' ? el.content.trim() : '';
    return text && MATH_SYMBOL_TEXT.test(text)
      ? [`element "${el.id}" (kind): symbol "${text}" reads better as kind "math"`]
      : [];
  });
}

/** Short, capped style hints; an empty list means nothing worth reporting. */
export function visualStyleWarnings(spec: VisualSpec): string[] {
  const elements = isStepSpec(spec) ? flattenVisualElements(spec.elements) : spec.elements;
  const rules = [
    isStepSpec(spec) ? stepDepthWarnings(spec, elements.length) : [],
    isStepSpec(spec) ? timingWarnings(spec) : [],
    contrastWarnings(elements),
    fontWarnings(spec, elements),
    mathTextWarnings(elements),
    plainBoxWarnings(elements),
  ];
  return rules.flatMap((list) => list.slice(0, MAX_PER_RULE)).slice(0, MAX_WARNINGS);
}
