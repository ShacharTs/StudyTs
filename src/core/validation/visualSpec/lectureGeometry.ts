import type { VisualElementSpec } from '../../types/visualSpec';
import { pathBounds, type GeometryBox } from '../../visualBuilder/builderGeometry';

export type Bounds = GeometryBox;
type Matrix = [number, number, number, number, number, number];
export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export function multiply([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix {
  return [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
}

const translate = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];
const scale = (x: number, y: number): Matrix => [x, 0, 0, y, 0, 0];
const around = (matrix: Matrix, x: number, y: number): Matrix => multiply(multiply(translate(x, y), matrix), translate(-x, -y));

function rotate(angle: number, x = 0, y = 0): Matrix {
  const rad = angle * Math.PI / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return around([cos, sin, -sin, cos, 0, 0], x, y);
}

export const LECTURE_TRANSFORM_TRACKS = ['translateX', 'translateY', 'rotate', 'rotateZ', 'scale', 'scaleX', 'scaleY', 'skewX', 'skewY'] as const;

const OPERATIONS: Record<string, (...args: number[]) => Matrix> = {
  matrix: (...values) => values.length === 6 ? values as Matrix : IDENTITY,
  translate: (x = 0, y = 0) => translate(x, y),
  translateX: (x = 0) => translate(x, 0),
  translateY: (y = 0) => translate(0, y),
  scale: (x = 1, y = x) => scale(x, y),
  scaleX: (x = 1) => scale(x, 1),
  scaleY: (y = 1) => scale(1, y),
  rotate: (angle = 0, x = 0, y = 0) => rotate(angle, x, y),
  rotateZ: (angle = 0) => rotate(angle),
  skewX: (angle = 0) => [1, 0, Math.tan(angle * Math.PI / 180), 1, 0, 0],
  skewY: (angle = 0) => [1, Math.tan(angle * Math.PI / 180), 0, 1, 0, 0],
};

function transformList(raw: unknown, box: Bounds): Matrix {
  if (typeof raw !== 'string') return IDENTITY;
  let matrix = IDENTITY;
  for (const [, name, args] of raw.matchAll(/([a-zA-Z]\w*)\(([^()]*)\)/g)) {
    const values = args.trim().split(/[\s,]+/).map((value, index) => {
      if (name.startsWith('translate') && value.endsWith('%')) {
        return parseFloat(value) / 100 * (name === 'translateY' || index === 1 ? box.h : box.w);
      }
      return parseFloat(value);
    });
    const op = Object.hasOwn(OPERATIONS, name) ? OPERATIONS[name] : undefined;
    if (op && values.every(Number.isFinite)) matrix = multiply(matrix, op(...values));
  }
  return matrix;
}

export function elementTransform(el: VisualElementSpec, box: Bounds, tracks: ReadonlyMap<string, string | number>): Matrix {
  const css = tracks.get('transform') ?? el.style?.transform;
  const motion = LECTURE_TRANSFORM_TRACKS.flatMap((key) => tracks.has(key) ? [`${key}(${tracks.get(key)})`] : []).join(' ');
  if (css === undefined && !motion) return transformList(el.attrs.transform, box);
  const matrix = multiply(transformList(css, box), transformList(motion, box));
  return around(matrix, box.x + box.w / 2, box.y + box.h / 2);
}

export function transformedBounds(box: Bounds, [a, b, c, d, e, f]: Matrix): Bounds {
  const { x, y, w, h } = box;
  return {
    x: a * x + c * y + e + Math.min(0, a * w) + Math.min(0, c * h),
    y: b * x + d * y + f + Math.min(0, b * w) + Math.min(0, d * h),
    w: Math.abs(a * w) + Math.abs(c * h),
    h: Math.abs(b * w) + Math.abs(d * h),
  };
}

const length = (value: unknown, fallback = 0): number => {
  const number = parseFloat(String(value ?? ''));
  return Number.isFinite(number) ? number : fallback;
};

function textBounds(el: VisualElementSpec): Bounds {
  const { attrs, style } = el;
  const size = length(style?.fontSize ?? attrs.fontSize, 16);
  const content = el.content ?? '';
  // SVG font metrics depend on the browser. Estimate standalone text and check explicitly positioned spans separately.
  const w = length(attrs.textLength, [...content].length * size * 0.56);
  const anchor = style?.textAnchor ?? attrs.textAnchor;
  const centered = /^(central|middle)$/.test(String(style?.dominantBaseline ?? attrs.dominantBaseline));
  return {
    x: length(attrs.x) - w * (anchor === 'middle' ? 0.5 : Number(anchor === 'end')),
    y: length(attrs.y) - size * (centered ? 0.5 : 0.8),
    w,
    h: size,
  };
}

function pointsBounds(values: number[]): Bounds | null {
  if (values.length < 4 || values.length % 2 || values.some((value) => !Number.isFinite(value))) return null;
  const xs = values.filter((_, index) => index % 2 === 0);
  const ys = values.filter((_, index) => index % 2 === 1);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

function ellipseBounds(a: VisualElementSpec['attrs']): Bounds {
  const rx = length(a.r ?? a.rx);
  const ry = length(a.r ?? a.ry);
  return { x: length(a.cx) - rx, y: length(a.cy) - ry, w: rx * 2, h: ry * 2 };
}

function framedBounds({ attrs: a }: VisualElementSpec): Bounds {
  return { x: length(a.x), y: length(a.y), w: length(a.width), h: length(a.height) };
}

function polygonBounds({ attrs }: VisualElementSpec): Bounds | null {
  return pointsBounds(String(attrs.points ?? '').trim().split(/[\s,]+/).map(Number));
}

const shapeBounds: Partial<Record<VisualElementSpec['kind'], (el: VisualElementSpec) => Bounds | null>> = {
  circle: ({ attrs }) => ellipseBounds(attrs),
  ellipse: ({ attrs }) => ellipseBounds(attrs),
  rect: framedBounds,
  math: framedBounds,
  bubble: framedBounds,
  line: ({ attrs: a }) => pointsBounds([a.x1, a.y1, a.x2, a.y2].map((value) => length(value))),
  polygon: polygonBounds,
  polyline: polygonBounds,
  path: ({ attrs }) => attrs.d ? pathBounds(String(attrs.d)) : null,
  text: (el) => el.content ? textBounds(el) : null,
  tspan: (el) => el.content && el.attrs.x !== undefined && el.attrs.y !== undefined ? textBounds(el) : null,
};

function strokeWidth(el: VisualElementSpec, inheritedStroke: number): number {
  const paint = el.style?.stroke ?? el.attrs.stroke;
  const width = el.style?.strokeWidth ?? el.attrs.strokeWidth ?? el.attrs['stroke-width'];
  return paint === 'none' || paint === 'transparent' ? 0 : length(width, paint ? 1 : inheritedStroke);
}

export function elementBounds(el: VisualElementSpec, inheritedStroke: number): { box: Bounds | null; stroke: number; estimatedText: boolean } {
  const box = shapeBounds[el.kind]?.(el) ?? null;
  const estimatedText = box !== null && (el.kind === 'text' || el.kind === 'tspan');
  return { box, stroke: strokeWidth(el, inheritedStroke), estimatedText };
}

export function unionBounds(boxes: Bounds[]): Bounds {
  if (boxes.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return { x, y, w: Math.max(...boxes.map((box) => box.x + box.w)) - x, h: Math.max(...boxes.map((box) => box.y + box.h)) - y };
}

export function crossedEdges(box: Bounds, frame: Bounds, epsilon = 0.001): string[] {
  return [
    box.x < frame.x - epsilon && 'x left',
    box.x + box.w > frame.x + frame.w + epsilon && 'x right',
    box.y < frame.y - epsilon && 'y top',
    box.y + box.h > frame.y + frame.h + epsilon && 'y bottom',
  ].filter((edge): edge is string => Boolean(edge));
}

export function lectureViewport(value: unknown): Bounds | null {
  if (typeof value !== 'string') return null;
  const values = value.trim().split(/[\s,]+/).map(Number);
  const [x, y, w, h] = values;
  return values.length === 4 && values.every(Number.isFinite) && w > 0 && h > 0 ? { x, y, w, h } : null;
}
