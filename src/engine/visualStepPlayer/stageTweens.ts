import { svg, type AnimationParams, type Timeline } from 'animejs';
import { isRecord } from '@core/shared/valueHelpers';
import { flattenVisualElements } from '@core/validation/visualSpec/allVisualElements';
import type { VisualElementSpec } from './visualSpec';

type Box4 = [number, number, number, number];
const SPLIT_ATTR = 'data-split-source';
const SPLIT_UNIT_ATTR = 'data-split-unit';
const SVG_NS = 'http://www.w3.org/2000/svg';
const stageViewBoxes = new WeakMap<Timeline, WeakMap<Element, Box4>>();

const roundBox = (value: number): number => Math.round(value * 100) / 100;

export function parseViewBoxTuple(value: unknown): Box4 | null {
  if (typeof value !== 'string') return null;
  const nums = value.trim().split(/[\s,]+/).map(Number);
  return nums.length === 4 && nums.every(Number.isFinite) ? [nums[0], nums[1], nums[2], nums[3]] : null;
}

function keyframeViewBox(frames: unknown[], current: Box4): { initial: Box4; terminal: Box4; tracks: Record<string, unknown> } | null {
  const mapped: Array<Record<string, unknown>> = [];
  let initial: Box4 | null = null;
  let terminal: Box4 = current;
  for (const frame of frames) {
    if (!isRecord(frame)) return null;
    const to = parseViewBoxTuple(frame.to);
    if (!to) return null;
    initial ??= parseViewBoxTuple(frame.from) ?? current;
    terminal = to;
    const rest = Object.fromEntries(Object.entries(frame).filter(([key]) => key !== 'to' && key !== 'from'));
    mapped.push({ x: to[0], y: to[1], w: to[2], h: to[3], ...rest });
  }
  return initial && mapped.length ? { initial, terminal, tracks: { keyframes: mapped } } : null;
}

function viewBoxPayload(raw: unknown, current: Box4): { initial: Box4; terminal: Box4; tracks: Record<string, unknown> } | null {
  if (typeof raw === 'string') {
    const to = parseViewBoxTuple(raw);
    if (!to) return null;
    return { initial: current, terminal: to, tracks: { x: [current[0], to[0]], y: [current[1], to[1]], w: [current[2], to[2]], h: [current[3], to[3]] } };
  }
  if (!Array.isArray(raw) || raw.length === 0) return null;
  if (raw.every((item) => typeof item === 'string')) {
    const boxes = raw.map(parseViewBoxTuple).filter((box): box is Box4 => box !== null);
    if (boxes.length !== raw.length) return null;
    const seq = boxes.length === 1 ? [current, boxes[0]] : boxes;
    return { initial: seq[0], terminal: seq[seq.length - 1], tracks: { x: seq.map((b) => b[0]), y: seq.map((b) => b[1]), w: seq.map((b) => b[2]), h: seq.map((b) => b[3]) } };
  }
  return keyframeViewBox(raw, current);
}

function currentCameraBox(timeline: Timeline, el: Element, fallback: string): Box4 {
  let map = stageViewBoxes.get(timeline);
  if (!map) {
    map = new WeakMap<Element, Box4>();
    stageViewBoxes.set(timeline, map);
  }
  return map.get(el) ?? parseViewBoxTuple(el.getAttribute('viewBox') || fallback) ?? [0, 0, 800, 520];
}

export function addStageViewBoxTween(
  timeline: Timeline,
  targets: Element[],
  specViewBox: string,
  params: Record<string, unknown>,
  at: number | string,
): boolean {
  if (params.viewBox === undefined) return false;
  const svgTargets = targets.filter((target) => target.localName === 'svg');
  if (svgTargets.length === 0) return false;
  const baseParams = { ...params };
  const rawViewBox = baseParams.viewBox;
  delete baseParams.viewBox;
  for (const el of svgTargets) {
    const current = currentCameraBox(timeline, el, specViewBox);
    const payload = viewBoxPayload(rawViewBox, current);
    if (!payload) continue;
    stageViewBoxes.get(timeline)?.set(el, payload.terminal);
    const proxy = { x: payload.initial[0], y: payload.initial[1], w: payload.initial[2], h: payload.initial[3] };
    const update = () => {
      el.setAttribute('viewBox', `${roundBox(proxy.x)} ${roundBox(proxy.y)} ${roundBox(proxy.w)} ${roundBox(proxy.h)}`);
    };
    timeline.add(proxy, { ...baseParams, ...payload.tracks, onUpdate: update } as AnimationParams, at);
  }
  return true;
}

function splitTokens(text: string, by: 'chars' | 'words' | 'lines'): string[] {
  if (by === 'lines') return text.split(/\r?\n/);
  if (by === 'words') return text.split(/(\s+)/);
  return [...text];
}

function populateUnits(container: Element, fullText: string, by: 'chars' | 'words' | 'lines'): Element[] {
  const doc = container.ownerDocument;
  const isSvgText = container.localName === 'text';
  container.textContent = '';
  const units: Element[] = [];
  for (const token of splitTokens(fullText, by)) {
    if (!token) continue;
    if (by !== 'lines' && /^\s+$/.test(token)) {
      container.appendChild(doc.createTextNode(token));
      continue;
    }
    const unit = isSvgText ? doc.createElementNS(SVG_NS, 'tspan') : doc.createElement('span');
    if (!isSvgText) unit.setAttribute('style', by === 'lines' ? 'display:block' : 'display:inline-block');
    unit.setAttribute(SPLIT_UNIT_ATTR, 'true');
    unit.textContent = token;
    container.appendChild(unit);
    if (by === 'lines' && isSvgText) container.appendChild(doc.createTextNode(' '));
    units.push(unit);
  }
  return units;
}

function splitTargetText(
  target: Element,
  flat: readonly VisualElementSpec[],
  by: 'chars' | 'words' | 'lines',
): Element[] {
  const container = target.localName === 'text' ? target : (target.querySelector('text, div') ?? target);
  if (container.querySelector('.katex')) return [target];
  const id = target.getAttribute('data-visual-id');
  const existing = container.getAttribute(SPLIT_ATTR);
  const specText = flat.find((item) => item.id === id)?.content;
  const source = existing ?? specText ?? container.textContent ?? '';
  container.setAttribute(SPLIT_ATTR, source);
  return populateUnits(container, source, by);
}

export function addSplitTextTween(
  timeline: Timeline,
  targets: Element[],
  elements: readonly VisualElementSpec[],
  params: Record<string, unknown>,
  by: 'chars' | 'words' | 'lines' = 'chars',
  at: number | string,
): number {
  const flat = flattenVisualElements(elements);
  const units = targets.flatMap((target) => splitTargetText(target, flat, by));
  if (units.length > 0) timeline.add(units, params as AnimationParams, at);
  return units.length;
}

export function addDrawableTween(
  timeline: Timeline,
  targets: Element[],
  range: [number, number] | undefined,
  params: Record<string, unknown>,
  at: number | string,
): void {
  const drawable = range ? svg.createDrawable(targets, 0, range[0]) : svg.createDrawable(targets);
  if (!drawable.length) throw new Error('drawable tween target is not a drawable SVG geometry element');
  const drawParams = range ? { ...params, draw: `0 ${range[1]}` } : params;
  timeline.add(drawable, drawParams as AnimationParams, at);
}

export function hydrateMorphTarget(
  root: Element,
  targets: Element[],
  morphTo: { to: string; precision?: number },
  params: Record<string, unknown>,
): void {
  const canSample = targets.every((target) => typeof (target as SVGGeometryElement).getTotalLength === 'function');
  const precision = canSample ? morphTo.precision : 0;
  const isPolyTarget = targets.some((target) => target.localName === 'polygon' || target.localName === 'polyline');
  const byId = root.querySelector(`[data-visual-id="${morphTo.to}"]`);
  if (byId) {
    const key = isPolyTarget || byId.localName === 'polygon' || byId.localName === 'polyline' ? 'points' : 'd';
    params[key] = svg.morphTo(byId, precision);
    return;
  }
  if (/^\s*M/i.test(morphTo.to)) {
    const path = root.ownerDocument.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', morphTo.to);
    params.d = svg.morphTo(path, precision);
    return;
  }
  const poly = root.ownerDocument.createElementNS(SVG_NS, 'polygon');
  poly.setAttribute('points', morphTo.to);
  params.points = svg.morphTo(poly, precision);
}
