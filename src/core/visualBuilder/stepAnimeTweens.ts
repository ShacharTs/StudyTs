import type { ClipVisualSpec, VisualElementSpec, VisualMotionSpec, VisualTweenSpec } from '../types/visualSpec';
import { isRecord } from '../shared/valueHelpers';
import { easingFunction } from '../visualTimeline/easing';
import { expandAnimeTweens } from '../visualTimeline/animeTweens';
import { morphPath } from '../visualTimeline/pathMorph';
import { motionPathPoints, offsetOnPath } from '../visualTimeline/motionPath';
import { COLOUR_PROPERTIES } from '../visualTimeline/animatableProperties';
import { STAGE_TARGET_IDS, flattenVisualElements } from '../validation/visualSpec/allVisualElements';
import { tweenDurationMs, tweenWindowEndMs } from '../visualTimeline/stepTweenTiming';

type Values = Record<string, string | number>;
const MS = 1000;
const AXES: Record<string, string> = { x: 'translateX', y: 'translateY', z: 'translateZ' };
const COMPOSITE_PROP = /^(translate[XYZ]|scale[XYZ]?|rotate[XYZ]?|skew[XY]|perspective|opacity)$/;

function dashOf(values: Record<string, number>): Values {
  const { dashOn, dashOff } = values;
  if (dashOn === undefined && dashOff === undefined) return {};
  return { strokeDasharray: [dashOn ?? dashOff, dashOff ?? dashOn].join(' ') };
}

function properties(values: Record<string, number>, source: string, morph?: { to: string }): Values {
  const attrs: Values = {};
  for (const [key, value] of Object.entries(values)) {
    if (/^(fill|stroke|color)[RGB]$|^dash(On|Off)$|^morph$/.test(key)) continue;
    attrs[AXES[key] ?? key] = value;
  }
  for (const key of COLOUR_PROPERTIES) {
    if (key + 'R' in values) attrs[key] = 'rgb(' + ['R', 'G', 'B'].map((suffix) => values[key + suffix]).join(',') + ')';
  }
  Object.assign(attrs, dashOf(values));
  if (morph) attrs.d = morphPath(source, morph.to, values.morph);
  return attrs;
}

function ride(spec: ClipVisualSpec, motion: VisualMotionSpec, target: string): VisualTweenSpec[] {
  const points = motionPathPoints(spec, motion);
  const node = spec.elements.find((item) => item.id === target);
  if (!points || !node) return [];
  const ease = easingFunction(motion.easing);
  const count = 24;
  const duration = motion.timing.duration * MS / count;
  const position = (i: number): Values => {
    const t = motion.from.travel + (motion.to.travel - motion.from.travel) * ease(i / count);
    const { x, y } = offsetOnPath(node, points, t);
    if (!motion.path?.orient) return { translateX: x, translateY: y };
    const before = offsetOnPath(node, points, Math.max(0, t - 0.001));
    const after = offsetOnPath(node, points, Math.min(1, t + 0.001));
    return { translateX: x, translateY: y, rotate: Math.atan2(after.y - before.y, after.x - before.x) * 180 / Math.PI };
  };
  const targets = [target, ...spec.elements.filter((el) => el.builder?.parent === target).map((el) => el.id)];
  return Array.from({ length: count }, (_, i) => ({
    targets, at: motion.timing.startTime * MS + i * duration, from: position(i),
    params: { ...position(i + 1), duration, ease: 'linear' },
  }));
}

export function motionTweens(spec: ClipVisualSpec, motion: VisualMotionSpec): VisualTweenSpec[] {
  return motion.targets.flatMap((target): VisualTweenSpec[] => {
    if (motion.path) return ride(spec, motion, target);
    const path = String(spec.elements.find((el) => el.id === target)?.attrs.d ?? '');
    return [{
      targets: target, at: motion.timing.startTime * MS, from: properties(motion.from, path, motion.morph),
      params: { ...properties(motion.to, path, motion.morph), duration: motion.timing.duration * MS, ease: motion.easing },
    }];
  });
}

// The compact form follows Anime.js (ms). The original entry schema uses seconds.
function entryOf(value: unknown, index: number): unknown {
  if (!isRecord(value)) return value;
  const { id = 'anime-' + index, targets, startTime = 0, after, stagger, ...rest } = value;
  if ('tweens' in rest) return { id, startTime, ...value };
  const { duration = 500, ease, delay = 0, repeat, alternate, loop, path, ...tracks } = rest;
  const tweens = Object.entries(tracks).map(([property, values]) => ({
    property, values, duration: Number(duration) / MS, delay: Number(delay) / MS, ease, repeat, alternate, loop, path,
  }));
  return { id, targets, startTime, after, stagger, tweens };
}

function milliseconds(value: unknown, fallback: number): number {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return fallback;
  const match = /^(\d+(?:\.\d+)?)(ms|s)$/.exec(value.trim());
  return match ? Number(match[1]) * (match[2] === 's' ? MS : 1) : NaN;
}

function colorTrack(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  if ((value.length === 3 || value.length === 4) && value.every((channel) => typeof channel === 'number')) {
    return `${value.length === 3 ? 'rgb' : 'rgba'}(${value.join(',')})`;
  }
  return value.map(colorTrack);
}

function normalizeTrackMap(tracks: Record<string, unknown>): void {
  for (const key of COLOUR_PROPERTIES) {
    if (key in tracks) tracks[key] = colorTrack(tracks[key]);
  }
  const { dashOn, dashOff } = tracks;
  if (dashOn === undefined && dashOff === undefined) return;
  const on = Array.isArray(dashOn) ? dashOn : [dashOn];
  const off = Array.isArray(dashOff) ? dashOff : [dashOff];
  const at = (values: unknown[], index: number) => values[Math.min(index, values.length - 1)];
  const frames = Array.from({ length: Math.max(on.length, off.length) }, (_, i) =>
    `${at(on, i) ?? at(off, i)} ${at(off, i) ?? at(on, i)}`);
  tracks.strokeDasharray ??= frames.length === 1 ? frames[0] : frames;
  delete tracks.dashOn;
  delete tracks.dashOff;
}

function normalizeKeyframe(frame: unknown): unknown {
  if (!isRecord(frame)) return frame;
  const mapped = Object.fromEntries(Object.entries(frame).map(([key, part]) => [AXES[key] ?? key, part]));
  for (const timeKey of ['duration', 'delay'] as const) {
    if (typeof mapped[timeKey] === 'string') mapped[timeKey] = milliseconds(mapped[timeKey], NaN);
  }
  normalizeTrackMap(mapped);
  return mapped;
}

function normalizeTracks(tracks: Record<string, unknown>): void {
  normalizeTrackMap(tracks);
  if (Array.isArray(tracks.keyframes)) tracks.keyframes = tracks.keyframes.map(normalizeKeyframe);
}

const COMPACT_FIELDS = new Set(['id', 'targets', 'at', 'startTime', 'after', 'label', 'stagger', 'duration', 'delay', 'loopDelay', 'ease', 'repeat', 'loop', 'alternate', 'reversed', 'motionPath', 'morphTo', 'drawable', 'countTo', 'scrambleText', 'splitText']);

function compactDuration(value: Record<string, unknown>, durations: number[] | undefined): number | undefined {
  if (durations) return durations.reduce((sum, part) => sum + part, 0);
  if (Array.isArray(value.keyframes) && value.duration === undefined) return undefined;
  return milliseconds(value.duration, 500);
}

function compactAt(value: Record<string, unknown>): number | string {
  const numeric = milliseconds(value.at ?? value.startTime, 0);
  return typeof value.at === 'string' && Number.isNaN(numeric) ? value.at : numeric;
}

const isValidTime = (time: number): boolean => Number.isFinite(time) && time >= 0;

function compactTiming(value: Record<string, unknown>) {
  const durations = Array.isArray(value.duration) ? value.duration.map((part) => milliseconds(part, NaN)) : undefined;
  const duration = compactDuration(value, durations);
  const delay = milliseconds(value.delay, 0);
  const loopDelay = milliseconds(value.loopDelay, 0);
  const at = compactAt(value);
  const timesOk = (duration === undefined || isValidTime(duration)) && [delay, loopDelay, ...(durations ?? [])].every(isValidTime);
  return { at, delay, loopDelay, duration, durations, valid: timesOk && (typeof at === 'string' || isValidTime(at)) };
}

function compactTracks(properties: Record<string, unknown>, timing: ReturnType<typeof compactTiming>) {
  const { duration, delay, durations } = timing;
  const params: Record<string, unknown> = { ...properties, delay, ...(duration !== undefined ? { duration } : {}) };
  const from: Record<string, number | string> = {};
  if (durations) {
    for (const [key, track] of Object.entries(properties)) {
      if (!Array.isArray(track) || track.length !== durations.length + 1) continue;
      params[key] = track.slice(1).map((to, i) => ({ to, duration: durations[i] }));
      if (typeof track[0] === 'number' || typeof track[0] === 'string') from[key] = track[0];
    }
  }
  return { params, from };
}

function compactLoop(
  value: Record<string, unknown>,
  timing: ReturnType<typeof compactTiming>,
  params: Record<string, unknown>,
  endMs: number,
) {
  const { at, delay, loopDelay } = timing;
  const duration = timing.duration ?? tweenDurationMs({ targets: '', params });
  const firstStart = typeof at === 'number' ? at + delay : delay;
  const loop = value.loop === true
    ? Math.max(0, Math.floor((endMs - firstStart + loopDelay) / Math.max(1, duration + loopDelay)) - 1)
    : value.loop;
  return { loop: value.repeat ?? loop, valid: value.loop !== true || Number.isFinite(endMs) && endMs > firstStart };
}

function resolveMotionAlong(elements: readonly VisualElementSpec[], value: unknown): unknown {
  if (!isRecord(value) || typeof value.along !== 'string' || !value.along.includes('->')) return value;
  const [from, to] = value.along.split('->');
  const match = elements.find((el) => el.builder?.link?.from === from && el.builder?.link?.to === to);
  return match ? { ...value, along: match.id } : value;
}

function copyCompactOptions(tween: VisualTweenSpec, value: Record<string, unknown>, elements: readonly VisualElementSpec[]) {
  for (const key of ['ease', 'alternate', 'reversed']) {
    if (value[key] !== undefined) tween.params[key] = value[key];
  }
  if (value.stagger !== undefined) tween.stagger = value.stagger as VisualTweenSpec['stagger'];
  for (const key of ['morphTo', 'drawable', 'countTo', 'scrambleText', 'splitText'] as const) {
    if (value[key] !== undefined) Object.assign(tween, { [key]: value[key] });
  }
  if (value.motionPath !== undefined) tween.motionPath = resolveMotionAlong(elements, value.motionPath) as VisualTweenSpec['motionPath'];
}

function hasCompositeTrack(properties: Record<string, unknown>): boolean {
  if (Object.keys(properties).some((key) => COMPOSITE_PROP.test(key))) return true;
  if (!Array.isArray(properties.keyframes)) return false;
  return properties.keyframes.some((frame) => isRecord(frame) && Object.keys(frame).some((key) => COMPOSITE_PROP.test(key)));
}

function compactTargets(elements: readonly VisualElementSpec[], value: unknown, properties: Record<string, unknown>): string[] | null {
  const ids = typeof value === 'string' ? [value] : value;
  if (!Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== 'string')) return null;
  if (elements.length && ids.some((id) => !STAGE_TARGET_IDS.has(id) && !elements.some((el) => el.id === id))) return null;
  if (!hasCompositeTrack(properties)) return ids;
  return [...new Set(ids.flatMap((id) => [id, ...elements.filter((el) => el.builder?.parent === id && !el.builder?.overlay).map((el) => el.id)]))];
}

function compactEntry(spec: ClipVisualSpec, value: Record<string, unknown>, index: number, endMs: number): { tween?: VisualTweenSpec; problems: string[] } {
  const elements = flattenVisualElements(spec.elements);
  const properties = Object.fromEntries(Object.entries(value).filter(([key]) => !COMPACT_FIELDS.has(key)).map(([key, track]) => [AXES[key] ?? key, track]));
  normalizeTracks(properties);
  const targets = compactTargets(elements, value.targets, properties);
  if (!targets) return { problems: [`anime[${index}].targets must name existing elements`] };
  const timing = compactTiming(value);
  const { params, from } = compactTracks(properties, timing);
  const loops = compactLoop(value, timing, params, endMs);
  const problems: string[] = [];
  if (!timing.valid) problems.push(`anime[${index}] has invalid millisecond timing`);
  if (!loops.valid) problems.push(`anime[${index}] needs a finite loop window`);
  if (timing.loopDelay) params.loopDelay = timing.loopDelay;
  if (loops.loop !== undefined) params.loop = loops.loop;
  const tween: VisualTweenSpec = { targets, at: timing.at, params, ...(Object.keys(from).length ? { from } : {}) };
  copyCompactOptions(tween, value, elements);
  return { tween, problems };
}

function rememberEnd(ends: Map<string, number>, id: unknown, tween?: VisualTweenSpec): void {
  if (typeof id !== 'string' || !tween) return;
  const start = typeof tween.at === 'number' ? tween.at : 0;
  ends.set(id, tweenWindowEndMs(tween, start));
}

export function stepAnimeTweens(spec: ClipVisualSpec, anime: unknown, endMs: number) {
  if (!Array.isArray(anime)) return { tweens: [], problems: ['anime must be an array'] };
  const ends = new Map<string, number>();
  const direct: ReturnType<typeof compactEntry>[] = [];
  const verbose: unknown[] = [];
  anime.forEach((item, index) => {
    if (!isRecord(item)) { verbose.push(item); return; }
    const after = typeof item.after === 'string' ? ends.get(item.after) : undefined;
    if (Array.isArray(item.tweens)) {
      verbose.push(after === undefined ? item : { ...item, after: undefined, startTime: after / MS });
      return;
    }
    const result = compactEntry(spec, after === undefined ? item : { ...item, startTime: after }, index, endMs);
    direct.push(result);
    rememberEnd(ends, item.id, result.tween);
  });
  const entries = verbose.map(entryOf);
  const result = expandAnimeTweens({ anime: entries, elements: [{ timing: { startTime: 0, duration: endMs / MS } }] });
  const value = result.value as { motions?: VisualMotionSpec[] };
  const loops = new Set(Array.isArray(entries) ? entries.flatMap((item) =>
    isRecord(item) && Array.isArray(item.tweens) ? item.tweens.flatMap((track, index) =>
      isRecord(track) && track.loop === true ? [String(item.id) + ':' + index] : []) : []) : []);
  const tweens: VisualTweenSpec[] = (value.motions ?? []).flatMap((motion) => {
    const track = motion.id.split(':').at(-3);
    const limit = loops.has(motion.group + ':' + track) && endMs > 0 ? endMs : Infinity;
    return motionTweens(spec, motion).filter((item) => Number(item.at ?? 0) < limit).map((item) => ({
      ...item, params: { ...item.params, duration: Math.min(Number(item.params.duration), limit - Number(item.at ?? 0)) },
    }));
  });
  return { tweens: [...tweens, ...direct.flatMap((item) => item.tween ? [item.tween] : [])], problems: [...result.problems, ...direct.flatMap((item) => item.problems)] };
}
