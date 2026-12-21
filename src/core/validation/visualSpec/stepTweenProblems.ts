import type { VisualTweenSpec } from '../../types/visualSpec';
import { isRecord } from '../../shared/valueHelpers';
import { isValidStepEase } from '../../visualTimeline/easing';
import { STAGE_TARGET_IDS } from './allVisualElements';
import { lectureViewport } from './lectureGeometry';

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const text = (value: unknown) => value === undefined || typeof value === 'string';
const flag = (value: unknown) => value === undefined || typeof value === 'boolean';
const pair = (value: unknown) => Array.isArray(value) && value.length === 2 && value.every(finite);
const ms = (value: unknown) => finite(value) && value >= 0;
const optional = (value: unknown, valid: (value: unknown) => boolean) => value === undefined || valid(value);
const originValid = (value: unknown) => finite(value) || pair(value) || ['first', 'center', 'last', 'random'].some((name) => value === name);
const gridValid = (value: unknown) => pair(value) && (value as number[]).every((n) => Number.isInteger(n) && n > 0);
const amountValid = (value: unknown) => finite(value) || pair(value) || typeof value === 'string';

function staggerValid(value: unknown, timing: boolean): boolean {
  if (!isRecord(value)) return false;
  const { each, from, grid, axis, start, ease, reversed } = value;
  return [(timing ? ms(each) : amountValid(value.value)),
    optional(from, originValid), optional(grid, gridValid), optional(axis, (part) => part === 'x' || part === 'y'),
    optional(start, finite), flag(reversed), optional(ease, isValidStepEase)].every(Boolean);
}

function trackProblems(value: unknown, depth = 0): string[] {
  if (depth > 6) return [];
  if (Array.isArray(value)) return value.flatMap((part) => trackProblems(part, depth + 1));
  if (!isRecord(value)) return [];
  return Object.entries(value).flatMap(([key, part]) => {
    if (key === 'ease') return isValidStepEase(part) ? [] : ['invalid ease'];
    if (key === 'stagger') return staggerValid(part, false) ? [] : ['invalid value stagger'];
    if (['duration', 'delay', 'loopDelay'].includes(key)) return ms(part) ? [] : [`invalid ${key}`];
    if (key === 'loop' || key === 'repeat') return ['put loop and repeat on the tween'];
    return trackProblems(part, depth + 1);
  });
}

const pathData = (value: unknown) => typeof value === 'string' && /^\s*M/i.test(value);
const pointsData = (value: unknown) => typeof value === 'string' && /^\s*-?\d+(?:\.\d+)?(?:[\s,]+-?\d+(?:\.\d+)?){2,}\s*$/.test(value);
const pathValid = (value: unknown, ids: Set<string>) => isRecord(value)
  && (typeof value.along === 'string' ? ids.has(value.along) : pathData(value.d)) && flag(value.orient) && flag(value.reverse);
const morphTarget = (value: unknown, ids: Set<string>) => pathData(value) || pointsData(value) || (typeof value === 'string' && ids.has(value));
const morphValid = (value: unknown, ids: Set<string>) => isRecord(value) && morphTarget(value.to, ids)
  && optional(value.precision, (n) => finite(n) && n >= 0 && n <= 1);
const drawValid = (value: unknown) => pair(value) && (value as number[]).every((n) => n >= 0 && n <= 1);
const countValid = (value: unknown) => isRecord(value) && finite(value.to) && optional(value.from, finite)
  && optional(value.decimals, (n) => finite(n) && Number.isInteger(n) && n >= 0 && n <= 20)
  && text(value.prefix) && text(value.suffix);
const scrambleValid = (value: unknown) => isRecord(value) && text(value.text) && text(value.chars);
const splitValid = (value: unknown) => isRecord(value) && optional(value.by, (by) => by === 'chars' || by === 'words' || by === 'lines');

const viewportValid = (value: unknown): boolean => lectureViewport(value) !== null;

function cameraTrackValid(value: unknown): boolean {
  if (!Array.isArray(value)) return viewportValid(value);
  if (value.length === 0) return false;
  if (value.every(viewportValid)) return true;
  return value.every((frame) => isRecord(frame) && viewportValid(frame.to) && optional(frame.from, viewportValid));
}

function cameraProblems(tween: VisualTweenSpec, ids: Set<string>): string[] {
  const targets = Array.isArray(tween.targets) ? tween.targets : [tween.targets];
  const target = targets.find((id) => STAGE_TARGET_IDS.has(id) && !ids.has(id));
  if (!target || tween.params.viewBox === undefined && tween.from?.viewBox === undefined) return [];
  const valid = cameraTrackValid(tween.params.viewBox) && optional(tween.from?.viewBox, viewportValid);
  return valid ? [] : [`target "${target}" (params.viewBox): use four finite numbers with positive width and height in every camera pose`];
}

const ALLOWED_TWEEN_KEYS = new Set([
  'targets', 'params', 'from', 'at', 'stagger', 'motionPath', 'morphTo', 'drawable', 'countTo', 'scrambleText', 'splitText',
]);
const GEOMETRY_KINDS = new Set(['path', 'line', 'polyline', 'polygon', 'rect', 'circle', 'ellipse']);

function alongGeometryProblem(tween: VisualTweenSpec, kindsById: Map<string, string>): string[] {
  const alongId = isRecord(tween.motionPath) && typeof tween.motionPath.along === 'string' ? tween.motionPath.along : null;
  const alongKind = alongId ? kindsById.get(alongId) : undefined;
  return alongId && alongKind && !GEOMETRY_KINDS.has(alongKind)
    ? [`motionPath.along target "${alongId}" (${alongKind}) must be a geometry shape`]
    : [];
}

function drawGeometryProblems(tween: VisualTweenSpec, kindsById: Map<string, string>): string[] {
  if (tween.drawable === undefined && tween.params.draw === undefined) return [];
  const targets = Array.isArray(tween.targets) ? tween.targets : [tween.targets];
  return targets.flatMap((id) => {
    const kind = kindsById.get(id);
    return kind !== undefined && !GEOMETRY_KINDS.has(kind)
      ? [`drawable target "${id}" (${kind}) must be a geometry shape`]
      : [];
  });
}

function geometryTargetProblems(tween: VisualTweenSpec, kindsById?: Map<string, string>): string[] {
  return kindsById ? [...alongGeometryProblem(tween, kindsById), ...drawGeometryProblems(tween, kindsById)] : [];
}

export function stepTweenProblems(tween: VisualTweenSpec, ids: Set<string>, kindsById?: Map<string, string>): string[] {
  const unsupported = Object.keys(tween)
    .filter((key) => !ALLOWED_TWEEN_KEYS.has(key))
    .map((key) => `unsupported tween field "${key}"`);

  const checks: Array<[unknown, (value: unknown) => boolean, string]> = [
    [tween.stagger, (value) => staggerValid(value, true), 'timing stagger'],
    [tween.motionPath, (value) => pathValid(value, ids), 'motion path'],
    [tween.morphTo, (value) => morphValid(value, ids), 'morph path'],
    [tween.drawable, drawValid, 'draw range'],
    [tween.countTo, countValid, 'counter'],
    [tween.scrambleText, scrambleValid, 'scramble text'],
    [tween.splitText, splitValid, 'split text'],
    [tween.params.ease, isValidStepEase, 'ease'],
  ];
  return [
    ...unsupported,
    ...geometryTargetProblems(tween, kindsById),
    ...checks.filter(([value, valid]) => !optional(value, valid)).map(([, , label]) => `invalid ${label}`),
    ...cameraProblems(tween, ids),
    ...Object.values(tween.params).flatMap((value) => trackProblems(value)),
  ];
}
